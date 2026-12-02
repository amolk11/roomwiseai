import { getCatalogItem } from '../catalog/furnitureCatalog';
import { cloneProjectDocument } from '../domain/projectSchema';
import {
  DEFAULT_ROTATION_SNAP_DEG,
  getCatalogFootprint,
  snapValue,
  validateAndResolvePlacement,
} from '../geometry/bounds';
import { validateAllOpenings, validateOpeningAgainstRoom } from '../geometry/openings';
import {
  recomputeFixturesForOpeningChange,
  validateAndProjectAttachments,
  validateRoomResizeTransaction,
} from '../geometry/roomResize';
import { expandEffectiveLockedIds } from '../optimization/constraints';
import type { OptimizationExecutionMode, OptimizationPreferences } from '../optimization/types';
import { analyzeRoomSpatial, validateProposedStateAgainstLegacyConflicts } from '../spatial/analyzeRoom';
import { findSpatialInitialPlacementPosition } from '../spatial/placementSearch';
import type { SpatialAnalysisReport } from '../spatial/types';
import type { FurnitureInstance, ProjectDocument, RoomDimensions, RoomOpening } from '../types/room';
import { validateProposalIdentity } from './proposalValidator';
import { resolveSemanticMoveTarget, resolveSemanticRotationTarget } from './targetResolver';
import type { AssistantProposal, ProposedAction } from './types';

export interface OptimizationIntent {
  preferencesPatch: Partial<OptimizationPreferences>;
  requestLockIds: string[];
  sessionLockIdsToAdd: string[];
  sessionLockIdsToRemove: string[];
  runOptimization: boolean;
  mode: OptimizationExecutionMode;
}

export interface SimulatedProposalResult {
  valid: boolean;
  stale: boolean;
  error?: string;
  warnings: string[];
  hasProjectMutations: boolean;
  candidateProject: ProjectDocument;
  beforeReport: SpatialAnalysisReport;
  afterReport: SpatialAnalysisReport;
  affectedLabels: string[];
  cascadeRemovedLabels: string[];
  optimizationIntent: OptimizationIntent | null;
}

export function simulateAssistantProposal(params: {
  proposal: AssistantProposal;
  project: ProjectDocument;
  beforeReport: SpatialAnalysisReport;
  preferences: OptimizationPreferences;
  lockedFurnitureIds: readonly string[];
  appliedProposalIds: ReadonlySet<string>;
}): SimulatedProposalResult {
  const { proposal, project, beforeReport, preferences, lockedFurnitureIds, appliedProposalIds } =
    params;

  const identity = validateProposalIdentity({
    proposal,
    project,
    preferences,
    lockedFurnitureIds,
    appliedProposalIds,
  });

  if (!identity.valid) {
    return {
      valid: false,
      stale: identity.stale,
      error: identity.reason,
      warnings: [],
      hasProjectMutations: false,
      candidateProject: project,
      beforeReport,
      afterReport: beforeReport,
      affectedLabels: [],
      cascadeRemovedLabels: [],
      optimizationIntent: null,
    };
  }

  let draft = cloneProjectDocument(project);
  const warnings: string[] = [];
  const affectedLabels = new Set<string>();
  const cascadeRemovedLabels = new Set<string>();
  let hasProjectMutations = false;

  const effectiveLocked = expandEffectiveLockedIds(draft, lockedFurnitureIds);
  let optimizationIntent: OptimizationIntent | null = null;

  const ensureOptIntent = (): OptimizationIntent => {
    if (!optimizationIntent) {
      optimizationIntent = {
        preferencesPatch: {},
        requestLockIds: [],
        sessionLockIdsToAdd: [],
        sessionLockIdsToRemove: [],
        runOptimization: false,
        mode: 'interactive-time-budget',
      };
    }
    return optimizationIntent;
  };

  for (const action of proposal.actions) {
    const step = applySingleActionToDraft({
      action,
      draft,
      effectiveLocked,
      affectedLabels,
      cascadeRemovedLabels,
      warnings,
      ensureOptIntent,
    });
    if (!step.ok) {
      return {
        valid: false,
        stale: false,
        error: step.error,
        warnings,
        hasProjectMutations: false,
        candidateProject: project,
        beforeReport,
        afterReport: beforeReport,
        affectedLabels: Array.from(affectedLabels),
        cascadeRemovedLabels: Array.from(cascadeRemovedLabels),
        optimizationIntent: null,
      };
    }
    draft = step.nextDraft;
    if (step.mutatedProject) hasProjectMutations = true;
  }

  // Recompute attachments & validate full composite project
  if (hasProjectMutations) {
    const attachCheck = validateAndProjectAttachments(
      draft.furniture,
      draft.openings,
      draft.dimensions,
    );
    if (!attachCheck.valid) {
      return {
        valid: false,
        stale: false,
        error: attachCheck.errors.join(' ') || 'Composite attachments failed validation.',
        warnings,
        hasProjectMutations: false,
        candidateProject: project,
        beforeReport,
        afterReport: beforeReport,
        affectedLabels: Array.from(affectedLabels),
        cascadeRemovedLabels: Array.from(cascadeRemovedLabels),
        optimizationIntent: null,
      };
    }
    draft.furniture = attachCheck.projectedFurniture;

    const afterReport = analyzeRoomSpatial(draft);
    const legacyGate = validateProposedStateAgainstLegacyConflicts({
      beforeProject: project,
      afterProject: draft,
    });
    if (!legacyGate.ok) {
      return {
        valid: false,
        stale: false,
        error: legacyGate.error ?? 'Proposed layout violates spatial feasibility rules.',
        warnings,
        hasProjectMutations: false,
        candidateProject: project,
        beforeReport,
        afterReport,
        affectedLabels: Array.from(affectedLabels),
        cascadeRemovedLabels: Array.from(cascadeRemovedLabels),
        optimizationIntent: null,
      };
    }

    if (afterReport.summary.blockingCollisionCount > beforeReport.summary.blockingCollisionCount) {
      return {
        valid: false,
        stale: false,
        error: `Proposed change would introduce ${afterReport.summary.blockingCollisionCount - beforeReport.summary.blockingCollisionCount} new blocking collision(s).`,
        warnings,
        hasProjectMutations: false,
        candidateProject: project,
        beforeReport,
        afterReport,
        affectedLabels: Array.from(affectedLabels),
        cascadeRemovedLabels: Array.from(cascadeRemovedLabels),
        optimizationIntent: null,
      };
    }

    if (!afterReport.physicallyFeasible && beforeReport.physicallyFeasible) {
      return {
        valid: false,
        stale: false,
        error: 'Proposed change makes a physically feasible room infeasible.',
        warnings,
        hasProjectMutations: false,
        candidateProject: project,
        beforeReport,
        afterReport,
        affectedLabels: Array.from(affectedLabels),
        cascadeRemovedLabels: Array.from(cascadeRemovedLabels),
        optimizationIntent: null,
      };
    }

    return {
      valid: true,
      stale: false,
      warnings,
      hasProjectMutations: true,
      candidateProject: draft,
      beforeReport,
      afterReport,
      affectedLabels: Array.from(affectedLabels),
      cascadeRemovedLabels: Array.from(cascadeRemovedLabels),
      optimizationIntent,
    };
  }

  return {
    valid: true,
    stale: false,
    warnings,
    hasProjectMutations: false,
    candidateProject: draft,
    beforeReport,
    afterReport: beforeReport,
    affectedLabels: Array.from(affectedLabels),
    cascadeRemovedLabels: Array.from(cascadeRemovedLabels),
    optimizationIntent,
  };
}

function applySingleActionToDraft(params: {
  action: ProposedAction;
  draft: ProjectDocument;
  effectiveLocked: Set<string>;
  affectedLabels: Set<string>;
  cascadeRemovedLabels: Set<string>;
  warnings: string[];
  ensureOptIntent: () => OptimizationIntent;
}): { ok: boolean; mutatedProject: boolean; nextDraft: ProjectDocument; error?: string } {
  const {
    action,
    draft,
    effectiveLocked,
    affectedLabels,
    cascadeRemovedLabels,
    warnings,
    ensureOptIntent,
  } = params;

  switch (action.type) {
    case 'move_furniture': {
      const targetItem = draft.furniture.find((f) => f.id === action.furnitureId);
      if (!targetItem) {
        return { ok: false, mutatedProject: false, nextDraft: draft, error: `Furniture "${action.furnitureId}" not found.` };
      }
      if (effectiveLocked.has(targetItem.id)) {
        return {
          ok: false,
          mutatedProject: false,
          nextDraft: draft,
          error: `"${targetItem.label}" is locked and cannot be moved by the assistant.`,
        };
      }
      const res = resolveSemanticMoveTarget({
        project: draft,
        instance: targetItem,
        target: action.target,
      });
      if (!res.ok || !res.position || res.rotationY === undefined) {
        return { ok: false, mutatedProject: false, nextDraft: draft, error: res.reason ?? 'Could not resolve move target.' };
      }

      const dx = res.position[0] - targetItem.position[0];
      const dz = res.position[2] - targetItem.position[2];
      const dRot = res.rotationY - targetItem.rotationY;

      const updatedFurniture = draft.furniture.map((f) => {
        if (f.id === targetItem.id) {
          return { ...f, position: res.position!, rotationY: res.rotationY! };
        }
        if (f.supportId === targetItem.id) {
          const relX = f.position[0] - targetItem.position[0];
          const relZ = f.position[2] - targetItem.position[2];
          const cos = Math.cos(dRot);
          const sin = Math.sin(dRot);
          return {
            ...f,
            position: [
              targetItem.position[0] + dx + relX * cos + relZ * sin,
              f.position[1],
              targetItem.position[2] + dz - relX * sin + relZ * cos,
            ] as [number, number, number],
            rotationY: f.rotationY + dRot,
          };
        }
        return f;
      });
      affectedLabels.add(targetItem.label);
      return { ok: true, mutatedProject: true, nextDraft: { ...draft, furniture: updatedFurniture } };
    }

    case 'rotate_furniture': {
      const targetItem = draft.furniture.find((f) => f.id === action.furnitureId);
      if (!targetItem) {
        return { ok: false, mutatedProject: false, nextDraft: draft, error: `Furniture "${action.furnitureId}" not found.` };
      }
      if (effectiveLocked.has(targetItem.id)) {
        return {
          ok: false,
          mutatedProject: false,
          nextDraft: draft,
          error: `"${targetItem.label}" is locked and cannot be rotated by the assistant.`,
        };
      }
      const cat = getCatalogItem(targetItem.catalogId);
      if (!cat || cat.placementType !== 'floor') {
        return { ok: false, mutatedProject: false, nextDraft: draft, error: `"${targetItem.label}" cannot be rotated.` };
      }
      const nextRotDeg = snapValue(
        ((resolveSemanticRotationTarget(targetItem.rotationY, action.target) * 180) / Math.PI),
        DEFAULT_ROTATION_SNAP_DEG,
      );
      const nextRot = (nextRotDeg * Math.PI) / 180;
      const resolved = validateAndResolvePlacement({
        dimensions: draft.dimensions,
        footprint: getCatalogFootprint(cat, targetItem.scale),
        proposedX: targetItem.position[0],
        proposedZ: targetItem.position[2],
        proposedRotationY: nextRot,
        snapEnabled: false,
        policy: 'clamp',
      });
      if (!resolved.valid) {
        return { ok: false, mutatedProject: false, nextDraft: draft, error: resolved.reason ?? 'Rotation violates room bounds.' };
      }
      const updatedFurniture = draft.furniture.map((f) =>
        f.id === targetItem.id
          ? { ...f, position: [resolved.x, targetItem.position[1], resolved.z] as [number, number, number], rotationY: nextRot }
          : f,
      );
      affectedLabels.add(targetItem.label);
      return { ok: true, mutatedProject: true, nextDraft: { ...draft, furniture: updatedFurniture } };
    }

    case 'add_furniture': {
      const cat = getCatalogItem(action.catalogId);
      if (!cat) {
        return { ok: false, mutatedProject: false, nextDraft: draft, error: `Unknown catalog item "${action.catalogId}".` };
      }
      if (cat.placementType !== 'floor') {
        return {
          ok: false,
          mutatedProject: false,
          nextDraft: draft,
          error: `Catalog item "${cat.name}" is ${cat.placementType}-mounted and requires manual placement.`,
        };
      }
      const tempInstance: FurnitureInstance = {
        id: `ai-${cat.id}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        catalogId: cat.id,
        label: action.label ?? cat.name,
        position: [draft.dimensions.width * 0.5, 0, draft.dimensions.length * 0.5],
        rotationY: action.rotationYDeg !== undefined ? (action.rotationYDeg * Math.PI) / 180 : 0,
        scale: [1, 1, 1],
      };

      if (action.target) {
        const res = resolveSemanticMoveTarget({
          project: draft,
          instance: tempInstance,
          target: action.target,
        });
        if (!res.ok || !res.position || res.rotationY === undefined) {
          return { ok: false, mutatedProject: false, nextDraft: draft, error: res.reason ?? 'No valid placement found.' };
        }
        tempInstance.position = res.position;
        tempInstance.rotationY = action.rotationYDeg !== undefined ? tempInstance.rotationY : res.rotationY;
      } else {
        const autoPos = findSpatialInitialPlacementPosition(draft, cat);
        if (!autoPos.valid) {
          return {
            ok: false,
            mutatedProject: false,
            nextDraft: draft,
            error: autoPos.reason ?? `No collision-free space available to add "${cat.name}".`,
          };
        }
        tempInstance.position = [autoPos.x, 0, autoPos.z];
      }

      affectedLabels.add(tempInstance.label);
      return {
        ok: true,
        mutatedProject: true,
        nextDraft: { ...draft, furniture: [...draft.furniture, tempInstance] },
      };
    }

    case 'remove_furniture': {
      const targetItem = draft.furniture.find((f) => f.id === action.furnitureId);
      if (!targetItem) {
        return { ok: false, mutatedProject: false, nextDraft: draft, error: `Furniture "${action.furnitureId}" not found.` };
      }
      if (effectiveLocked.has(targetItem.id)) {
        return {
          ok: false,
          mutatedProject: false,
          nextDraft: draft,
          error: `"${targetItem.label}" is locked and cannot be removed.`,
        };
      }
      const children = draft.furniture.filter((f) => f.supportId === targetItem.id);
      for (const child of children) {
        cascadeRemovedLabels.add(child.label);
      }
      if (children.length > 0) {
        warnings.push(
          `Removing "${targetItem.label}" also removes supported item(s): ${children.map((c) => c.label).join(', ')}.`,
        );
      }
      const removeIds = new Set([targetItem.id, ...children.map((c) => c.id)]);
      affectedLabels.add(targetItem.label);
      return {
        ok: true,
        mutatedProject: true,
        nextDraft: {
          ...draft,
          furniture: draft.furniture.filter((f) => !removeIds.has(f.id)),
        },
      };
    }

    case 'resize_room': {
      const targetDims: RoomDimensions = {
        width: action.width ?? draft.dimensions.width,
        length: action.length ?? draft.dimensions.length,
        height: action.height ?? draft.dimensions.height,
        wallThickness: action.wallThickness ?? draft.dimensions.wallThickness,
        floorThickness: draft.dimensions.floorThickness,
      };
      const check = validateRoomResizeTransaction(draft, targetDims);
      if (!check.valid) {
        return { ok: false, mutatedProject: false, nextDraft: draft, error: check.errors.join(' ') };
      }
      affectedLabels.add(`Room (${targetDims.width.toFixed(2)}×${targetDims.length.toFixed(2)} m)`);
      return {
        ok: true,
        mutatedProject: true,
        nextDraft: {
          ...draft,
          dimensions: targetDims,
          furniture: check.projectedFurniture,
        },
      };
    }

    case 'add_opening': {
      const wallLabel = `${action.wall[0]!.toUpperCase()}${action.wall.slice(1)}`;
      const newOpening: RoomOpening = {
        id: `${action.kind}-${action.wall}-${Date.now().toString(36)}`,
        kind: action.kind,
        wall: action.wall,
        normalizedPosition: action.normalizedPosition,
        width: action.width,
        height: action.height,
        sillHeight: action.kind === 'door' ? 0 : action.sillHeight,
        label: action.label ?? `${wallLabel} ${action.kind === 'door' ? 'Door' : 'Window'}`,
      };
      const single = validateOpeningAgainstRoom(
        newOpening,
        draft.dimensions,
        draft.openings,
      );
      if (!single.valid) {
        return { ok: false, mutatedProject: false, nextDraft: draft, error: single.errors.join(' ') };
      }
      const nextOpenings = [...draft.openings, newOpening];
      const allCheck = validateAllOpenings(nextOpenings, draft.dimensions);
      if (!allCheck.valid) {
        return { ok: false, mutatedProject: false, nextDraft: draft, error: allCheck.errors.join(' ') };
      }
      affectedLabels.add(newOpening.label);
      return { ok: true, mutatedProject: true, nextDraft: { ...draft, openings: nextOpenings } };
    }

    case 'update_opening': {
      const existing = draft.openings.find((o) => o.id === action.openingId);
      if (!existing) {
        return { ok: false, mutatedProject: false, nextDraft: draft, error: `Opening "${action.openingId}" not found.` };
      }
      const updated: RoomOpening = {
        ...existing,
        wall: action.wall ?? existing.wall,
        normalizedPosition: action.normalizedPosition ?? existing.normalizedPosition,
        width: action.width ?? existing.width,
        height: action.height ?? existing.height,
        sillHeight: existing.kind === 'door' ? 0 : (action.sillHeight ?? existing.sillHeight),
        label: action.label ?? existing.label,
      };
      const single = validateOpeningAgainstRoom(
        updated,
        draft.dimensions,
        draft.openings.filter((o) => o.id !== existing.id),
      );
      if (!single.valid) {
        return { ok: false, mutatedProject: false, nextDraft: draft, error: single.errors.join(' ') };
      }
      const nextOpenings = draft.openings.map((o) => (o.id === existing.id ? updated : o));
      const allCheck = validateAllOpenings(nextOpenings, draft.dimensions);
      if (!allCheck.valid) {
        return { ok: false, mutatedProject: false, nextDraft: draft, error: allCheck.errors.join(' ') };
      }
      const fixtureCheck = recomputeFixturesForOpeningChange(
        draft.furniture,
        existing,
        updated,
        nextOpenings,
        draft.dimensions,
      );
      if (!fixtureCheck.valid) {
        return { ok: false, mutatedProject: false, nextDraft: draft, error: fixtureCheck.errors.join(' ') };
      }
      affectedLabels.add(updated.label);
      return {
        ok: true,
        mutatedProject: true,
        nextDraft: { ...draft, openings: nextOpenings, furniture: fixtureCheck.projectedFurniture },
      };
    }

    case 'set_optimization_preferences': {
      const intent = ensureOptIntent();
      if (action.presetId) intent.preferencesPatch.presetId = action.presetId;
      if (action.prioritizeWindowWorkspace !== undefined) {
        intent.preferencesPatch.prioritizeWindowWorkspace = action.prioritizeWindowWorkspace;
      }
      if (action.requireAllDoorsAccessible !== undefined) {
        intent.preferencesPatch.requireAllDoorsAccessible = action.requireAllDoorsAccessible;
      }
      affectedLabels.add('Optimization Preferences');
      return { ok: true, mutatedProject: false, nextDraft: draft };
    }

    case 'set_furniture_locks': {
      const intent = ensureOptIntent();
      for (const id of action.lockIds ?? []) {
        const f = draft.furniture.find((item) => item.id === id);
        if (!f) {
          return { ok: false, mutatedProject: false, nextDraft: draft, error: `Cannot lock unknown furniture "${id}".` };
        }
        if (action.scope === 'session') {
          intent.sessionLockIdsToAdd.push(id);
        } else {
          intent.requestLockIds.push(id);
        }
        affectedLabels.add(`Lock: ${f.label}`);
      }
      for (const id of action.unlockIds ?? []) {
        const f = draft.furniture.find((item) => item.id === id);
        if (!f) {
          return { ok: false, mutatedProject: false, nextDraft: draft, error: `Cannot unlock unknown furniture "${id}".` };
        }
        intent.sessionLockIdsToRemove.push(id);
        affectedLabels.add(`Unlock: ${f.label}`);
      }
      return { ok: true, mutatedProject: false, nextDraft: draft };
    }

    case 'run_optimization': {
      const intent = ensureOptIntent();
      intent.runOptimization = true;
      if (action.presetId) intent.preferencesPatch.presetId = action.presetId;
      if (action.prioritizeWindowWorkspace !== undefined) {
        intent.preferencesPatch.prioritizeWindowWorkspace = action.prioritizeWindowWorkspace;
      }
      if (action.requireAllDoorsAccessible !== undefined) {
        intent.preferencesPatch.requireAllDoorsAccessible = action.requireAllDoorsAccessible;
      }
      if (action.mode) intent.mode = action.mode;
      for (const id of action.requestLockIds ?? []) {
        const f = draft.furniture.find((item) => item.id === id);
        if (!f) {
          return { ok: false, mutatedProject: false, nextDraft: draft, error: `Unknown lock ID "${id}" in optimization request.` };
        }
        intent.requestLockIds.push(id);
        affectedLabels.add(`Lock: ${f.label}`);
      }
      affectedLabels.add('Web Worker Layout Optimizer');
      return { ok: true, mutatedProject: false, nextDraft: draft };
    }
  }
}
