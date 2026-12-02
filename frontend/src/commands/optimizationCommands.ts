import { cloneProjectDocument } from '../domain/projectSchema';
import {
  applyTransformsToProject,
  expandEffectiveLockedIds,
  validateCandidateAuthoritative,
  validateCandidateTransformPayload,
} from '../optimization/constraints';
import type { OptimizationCandidate } from '../optimization/types';
import { buildSpatialRevisionKey } from '../spatial/analyzeRoom';
import { DEFAULT_SPATIAL_CONFIG } from '../spatial/config';
import type { SpatialAnalysisConfig } from '../spatial/types';
import type { FurnitureInstance, ProjectDocument } from '../types/room';
import type { CommandResult, EditorCommand } from './types';

let optCmdCounter = 1;

/**
 * Atomic, single-Undo command committing a validated OptimizationCandidate onto the
 * authoritative ProjectDocument with independent pre-commit spatial revalidation.
 */
export class ApplyOptimizedLayoutCommand implements EditorCommand {
  readonly id = `opt-apply-${Date.now()}-${optCmdCounter++}`;
  readonly label: string;
  readonly timestamp = Date.now();
  private readonly candidate: OptimizationCandidate;
  private readonly expectedRevisionKey: string;
  private readonly lockedFurnitureIds: string[];
  private readonly spatialConfig: SpatialAnalysisConfig;
  private readonly requireAllDoorsAccessible: boolean;
  private beforeFurnitureSnapshot: FurnitureInstance[] | null = null;
  private afterFurnitureSnapshot: FurnitureInstance[] | null = null;

  constructor(params: {
    candidate: OptimizationCandidate;
    expectedRevisionKey: string;
    lockedFurnitureIds: string[];
    spatialConfig?: SpatialAnalysisConfig;
    requireAllDoorsAccessible?: boolean;
  }) {
    this.candidate = params.candidate;
    this.expectedRevisionKey = params.expectedRevisionKey;
    this.lockedFurnitureIds = [...params.lockedFurnitureIds];
    this.spatialConfig = params.spatialConfig ?? DEFAULT_SPATIAL_CONFIG;
    this.requireAllDoorsAccessible = params.requireAllDoorsAccessible ?? true;
    this.label = `Apply Optimization #${params.candidate.rank}`;
  }

  execute(project: ProjectDocument): CommandResult {
    // Redo fast-path using verified exact snapshot
    if (this.afterFurnitureSnapshot) {
      const next = cloneProjectDocument(project);
      next.furniture = this.afterFurnitureSnapshot.map((f) => ({
        ...f,
        position: [...f.position],
        scale: [...f.scale],
      }));
      return { ok: true, nextProject: next, nextSelectionId: null };
    }

    // 1. Verify revision match (reject stale candidate generated from outdated project)
    const currentRevision = buildSpatialRevisionKey(project, this.spatialConfig);
    if (
      currentRevision !== this.expectedRevisionKey ||
      this.candidate.baseRevisionKey !== currentRevision
    ) {
      return {
        ok: false,
        error: 'Optimization result is stale because the room changed. Re-run optimization.',
        nextProject: project,
      };
    }

    // 2. Validate transform payload integrity (reject unknown IDs, locked/non-floor tampering, NaN/Inf, Y elevation change)
    const effectiveLocks = expandEffectiveLockedIds(project, this.lockedFurnitureIds);
    const payloadCheck = validateCandidateTransformPayload(
      project,
      this.candidate.transforms,
      effectiveLocks,
    );
    if (!payloadCheck.ok) {
      return {
        ok: false,
        error: payloadCheck.error ?? 'Candidate transforms failed payload integrity checks.',
        nextProject: project,
      };
    }

    const nextProject = applyTransformsToProject(
      project,
      this.candidate.transforms,
      effectiveLocks,
    );

    // Check no-op (all furniture positions & rotations identical)
    let anyChanged = false;
    for (let i = 0; i < project.furniture.length; i++) {
      const a = project.furniture[i]!;
      const b = nextProject.furniture[i]!;
      if (
        Math.abs(a.position[0] - b.position[0]) > 1e-4 ||
        Math.abs(a.position[2] - b.position[2]) > 1e-4 ||
        Math.abs(a.rotationY - b.rotationY) > 1e-4
      ) {
        anyChanged = true;
        break;
      }
    }
    if (!anyChanged) {
      return { ok: true, noOp: true, nextProject: project };
    }

    // 3. Independent authoritative validation gate before committing
    const auth = validateCandidateAuthoritative({
      candidate: nextProject,
      spatialConfig: this.spatialConfig,
      requireAllDoorsAccessible: this.requireAllDoorsAccessible,
    });
    if (!auth.feasible) {
      return {
        ok: false,
        error: 'Candidate failed final spatial feasibility verification and was rejected.',
        nextProject: project,
      };
    }

    this.beforeFurnitureSnapshot = project.furniture.map((f) => ({
      ...f,
      position: [...f.position],
      scale: [...f.scale],
    }));
    this.afterFurnitureSnapshot = nextProject.furniture.map((f) => ({
      ...f,
      position: [...f.position],
      scale: [...f.scale],
    }));

    return { ok: true, nextProject, nextSelectionId: null };
  }

  undo(project: ProjectDocument): CommandResult {
    if (!this.beforeFurnitureSnapshot) {
      return { ok: false, error: 'Missing optimization undo snapshot.', nextProject: project };
    }
    const next = cloneProjectDocument(project);
    next.furniture = this.beforeFurnitureSnapshot.map((f) => ({
      ...f,
      position: [...f.position],
      scale: [...f.scale],
    }));
    return { ok: true, nextProject: next, nextSelectionId: null };
  }
}
