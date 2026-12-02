import { getCatalogItem, getEffectiveDimensions } from '../catalog/furnitureCatalog';
import { cloneProjectDocument } from '../domain/projectSchema';
import {
  getCatalogFootprint,
  normalizeAngleRad,
  validateAndResolvePlacement,
} from '../geometry/bounds';
import { analyzeRoomSpatial } from '../spatial/analyzeRoom';
import { evaluateDoorwayZones } from '../spatial/clearances';
import { detectAllFurnitureCollisions } from '../spatial/collisionPolicy';
import type {
  CollisionPairResult,
  OBB2D,
  SpatialAnalysisConfig,
  SpatialAnalysisReport,
} from '../spatial/types';
import type { FurnitureInstance, ProjectDocument } from '../types/room';
import type { TransformSnapshot } from './types';

/**
 * Expands user-selected lock IDs so locking an attached surface child also locks
 * its supporting parent furniture, preventing silent lock violations via indirect movement.
 */
export function expandEffectiveLockedIds(
  project: ProjectDocument,
  userLockedIds: readonly string[],
): Set<string> {
  const effective = new Set<string>(userLockedIds);
  const byId = new Map<string, FurnitureInstance>();
  for (const item of project.furniture) {
    byId.set(item.id, item);
  }

  let changed = true;
  while (changed) {
    changed = false;
    for (const id of Array.from(effective)) {
      const item = byId.get(id);
      if (item?.supportId && !effective.has(item.supportId)) {
        effective.add(item.supportId);
        changed = true;
      }
    }
  }
  return effective;
}

/** Identifies movable floor root furniture IDs eligible for optimization. */
export function getMovableRootFurniture(
  project: ProjectDocument,
  effectiveLockedIds: Set<string>,
): FurnitureInstance[] {
  return project.furniture.filter((item) => {
    if (effectiveLockedIds.has(item.id)) return false;
    if (item.supportId) return false;
    const cat = getCatalogItem(item.catalogId);
    if (!cat || cat.placementType !== 'floor') return false;
    return cat.allowedTransformations.translateXZ || cat.allowedTransformations.rotateY;
  });
}

/**
 * Builds an immutable ProjectDocument snapshot from movable root transforms while rigidly
 * transforming attached `supportId` children and preserving locked & architectural items.
 */
export function applyTransformsToProject(
  baseProject: ProjectDocument,
  transforms: Record<string, TransformSnapshot>,
  effectiveLockedIds: Set<string>,
): ProjectDocument {
  const next = cloneProjectDocument(baseProject);
  const baseById = new Map<string, FurnitureInstance>();
  for (const f of baseProject.furniture) baseById.set(f.id, f);

  // Move unlocked root items
  for (const item of next.furniture) {
    if (effectiveLockedIds.has(item.id) || item.supportId) continue;
    const t = transforms[item.id];
    if (!t) continue;
    item.position = [t.position[0], item.position[1], t.position[2]];
    item.rotationY = normalizeAngleRad(t.rotationY);
  }

  // Rigidly update surface-mounted children from parent delta
  for (const item of next.furniture) {
    if (!item.supportId) continue;
    if (effectiveLockedIds.has(item.id)) continue;
    const baseParent = baseById.get(item.supportId);
    const nextParent = next.furniture.find((f) => f.id === item.supportId);
    if (!baseParent || !nextParent) continue;

    const dYaw = nextParent.rotationY - baseParent.rotationY;
    const cos = Math.cos(dYaw);
    const sin = Math.sin(dYaw);
    const rx = item.position[0] - baseParent.position[0];
    const rz = item.position[2] - baseParent.position[2];

    item.position = [
      Math.round((nextParent.position[0] + rx * cos + rz * sin) * 1e6) / 1e6,
      item.position[1],
      Math.round((nextParent.position[2] - rx * sin + rz * cos) * 1e6) / 1e6,
    ];
    item.rotationY = normalizeAngleRad(item.rotationY + dYaw);
  }

  return next;
}

/** Extracts root transform map from a ProjectDocument. */
export function extractRootTransforms(
  project: ProjectDocument,
): Record<string, TransformSnapshot> {
  const out: Record<string, TransformSnapshot> = {};
  for (const item of project.furniture) {
    const cat = getCatalogItem(item.catalogId);
    if (cat?.placementType !== 'floor' || item.supportId) continue;
    out[item.id] = {
      position: [item.position[0], item.position[1], item.position[2]],
      rotationY: item.rotationY,
    };
  }
  return out;
}

/**
 * Checks whether immutable architecture or locked objects already establish a proven
 * contradiction that heuristic movement of unlocked items cannot resolve.
 */
export function preflightConstraintCheck(params: {
  project: ProjectDocument;
  effectiveLockedIds: Set<string>;
  spatialConfig: SpatialAnalysisConfig;
  requireAllDoorsAccessible: boolean;
}): { provenConflict: boolean; reasons: string[] } {
  const { project, effectiveLockedIds, spatialConfig, requireAllDoorsAccessible } = params;
  const reasons: string[] = [];

  // 1. Check narrow doorways against human diameter when doorway access is required
  if (requireAllDoorsAccessible) {
    const minWidth = spatialConfig.humanRadius * 2 - spatialConfig.horizontalTolerance;
    for (const op of project.openings) {
      if (op.kind !== 'door') continue;
      if (op.width < minWidth) {
        reasons.push(
          `Immutable doorway "${op.label}" (${op.width.toFixed(2)} m) is narrower than the ${(spatialConfig.humanRadius * 2).toFixed(2)} m passage envelope.`,
        );
      }
    }
  }

  // 2. Check collisions strictly among locked/immutable items (including curtains/art/pendants)
  const immutableItems = project.furniture.filter((f) => {
    const cat = getCatalogItem(f.catalogId);
    return effectiveLockedIds.has(f.id) || (cat && cat.placementType !== 'floor');
  });

  const { collisions } = detectAllFurnitureCollisions(immutableItems, spatialConfig);
  for (const c of collisions) {
    if (c.blocking) {
      reasons.push(`Locked or fixed items already conflict: ${c.detail}`);
    }
  }

  // 3. Check locked floor items exceeding room boundaries or height
  for (const item of project.furniture) {
    if (!effectiveLockedIds.has(item.id)) continue;
    const cat = getCatalogItem(item.catalogId);
    if (!cat || cat.placementType !== 'floor') continue;
    const b = validateAndResolvePlacement({
      dimensions: project.dimensions,
      footprint: getCatalogFootprint(cat, item.scale),
      proposedX: item.position[0],
      proposedZ: item.position[2],
      proposedRotationY: item.rotationY,
      snapEnabled: false,
      policy: 'reject',
    });
    const eff = getEffectiveDimensions(cat, item.scale);
    if (!b.valid || item.position[1] + eff.height > project.dimensions.height + spatialConfig.verticalOverlapTolerance) {
      reasons.push(`Locked item "${item.label}" violates room boundaries.`);
    }
  }

  return {
    provenConflict: reasons.length > 0,
    reasons,
  };
}

/**
 * Fast Stages 1–3 hard gate (no BFS): checks finite bounds, hard collisions, and hard doorway blockage.
 */
export function validateCandidateFastStages(params: {
  candidate: ProjectDocument;
  spatialConfig: SpatialAnalysisConfig;
  requireAllDoorsAccessible: boolean;
}): {
  ok: boolean;
  failedStage: 1 | 2 | 3 | null;
  obbMap?: Map<string, OBB2D>;
  collisions?: CollisionPairResult[];
} {
  const { candidate, spatialConfig, requireAllDoorsAccessible } = params;

  // Stage 1: Bounds & finite transforms
  for (const item of candidate.furniture) {
    const cat = getCatalogItem(item.catalogId);
    if (!cat) return { ok: false, failedStage: 1 };
    if (
      !item.position.every(Number.isFinite) ||
      !item.scale.every((s) => Number.isFinite(s) && s > 0) ||
      !Number.isFinite(item.rotationY)
    ) {
      return { ok: false, failedStage: 1 };
    }
    if (cat.placementType === 'floor') {
      const boundRes = validateAndResolvePlacement({
        dimensions: candidate.dimensions,
        footprint: getCatalogFootprint(cat, item.scale),
        proposedX: item.position[0],
        proposedZ: item.position[2],
        proposedRotationY: item.rotationY,
        snapEnabled: false,
        policy: 'reject',
      });
      const eff = getEffectiveDimensions(cat, item.scale);
      if (
        !boundRes.valid ||
        item.position[1] + eff.height >
          candidate.dimensions.height + spatialConfig.verticalOverlapTolerance
      ) {
        return { ok: false, failedStage: 1 };
      }
    }
  }

  // Stage 2: Authoritative SAT & policy matrix collision gate
  const { collisions, obbMap } = detectAllFurnitureCollisions(candidate.furniture, spatialConfig);
  for (const col of collisions) {
    if (col.blocking) {
      return { ok: false, failedStage: 2 };
    }
  }

  // Stage 3: Doorway complete throat blockage gate (soft partial approach stays valid)
  if (requireAllDoorsAccessible) {
    const { details } = evaluateDoorwayZones(candidate, obbMap, spatialConfig);
    for (const det of details) {
      if (!det.passesHumanEnvelopeWidth || det.status === 'blocked') {
        return { ok: false, failedStage: 3 };
      }
    }
  }

  return { ok: true, failedStage: null, obbMap, collisions };
}

/**
 * Stage 6 Authoritative Full Spatial Gate using the exact v0.4.0 spatial engine.
 */
export function validateCandidateAuthoritative(params: {
  candidate: ProjectDocument;
  spatialConfig: SpatialAnalysisConfig;
  requireAllDoorsAccessible: boolean;
}): { feasible: boolean; report: SpatialAnalysisReport } {
  const { candidate, spatialConfig, requireAllDoorsAccessible } = params;
  const report = analyzeRoomSpatial(candidate, spatialConfig, { computePaths: true });
  const doorsOk = !requireAllDoorsAccessible || report.circulation.blockedDoorIds.length === 0;
  return {
    feasible: report.physicallyFeasible && doorsOk,
    report,
  };
}
