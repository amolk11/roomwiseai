import { getCatalogItem, getEffectiveDimensions } from '../catalog/furnitureCatalog';
import { getCatalogFootprint, validateAndResolvePlacement } from '../geometry/bounds';
import type { FurnitureInstance, ProjectDocument } from '../types/room';
import { analyzeRoomCirculation, type CirculationAnalysisOptions } from './circulationGrid';
import {
  evaluateDoorwayZones,
  evaluateFurnitureClearanceZones,
  evaluateWindowZones,
} from './clearances';
import {
  detectAllFurnitureCollisions,
  evaluateCollisionPair,
  makePairKey,
} from './collisionPolicy';
import { DEFAULT_SPATIAL_CONFIG } from './config';
import { buildViolationsAndScorecard } from './ergonomics';
import { getFurnitureOBB, getOpeningAccessOBB } from './obb';
import { testOBBSAT } from './sat';
import type {
  DragPreviewSpatialResult,
  OBB2D,
  SpatialAnalysisConfig,
  SpatialAnalysisReport,
} from './types';

const REPORT_CACHE_LIMIT = 24;
const reportCache = new Map<string, SpatialAnalysisReport>();

/** Builds a deterministic structural cache key across project geometry, furniture, openings, and config. */
export function buildSpatialRevisionKey(
  project: ProjectDocument,
  config: SpatialAnalysisConfig = DEFAULT_SPATIAL_CONFIG,
): string {
  const { width, length, height, wallThickness } = project.dimensions;
  const opPart = project.openings
    .map(
      (o) =>
        `${o.id}:${o.kind}:${o.wall}:${o.normalizedPosition.toFixed(6)}:${o.width.toFixed(4)}:${o.height.toFixed(4)}:${o.sillHeight.toFixed(4)}`,
    )
    .join('|');
  const furnPart = project.furniture
    .map(
      (f) =>
        `${f.id}:${f.catalogId}:${f.position[0].toFixed(5)},${f.position[1].toFixed(5)},${f.position[2].toFixed(5)}:${f.rotationY.toFixed(5)}:${f.scale[0].toFixed(3)},${f.scale[1].toFixed(3)},${f.scale[2].toFixed(3)}:${f.supportId ?? ''}`,
    )
    .join('|');
  const cfgPart = JSON.stringify(config);
  return `${width.toFixed(4)}x${length.toFixed(4)}x${height.toFixed(4)}:${wallThickness.toFixed(3)}#${opPart}#${furnPart}#${cfgPart}`;
}

/**
 * Full deterministic room spatial analysis with revision memoization.
 * Strictly consumes immutable project snapshot + config; never holds mutable scene state.
 */
export function analyzeRoomSpatial(
  project: ProjectDocument,
  config: SpatialAnalysisConfig = DEFAULT_SPATIAL_CONFIG,
  options?: CirculationAnalysisOptions,
): SpatialAnalysisReport {
  const computePaths = options?.computePaths ?? true;
  const revisionKey = `${buildSpatialRevisionKey(project, config)}|paths:${computePaths ? 1 : 0}`;
  const cached = reportCache.get(revisionKey);
  if (cached) return cached;

  const { collisions, obbMap } = detectAllFurnitureCollisions(project.furniture, config);
  const furnitureZones = evaluateFurnitureClearanceZones(project, obbMap, config);
  const { doorwayZones, details: doorwayDetails } = evaluateDoorwayZones(
    project,
    obbMap,
    config,
  );
  const { windowZones, details: windowDetails } = evaluateWindowZones(
    project,
    obbMap,
    config,
  );

  const circulation = analyzeRoomCirculation(project, obbMap, furnitureZones, config, {
    computePaths,
  });

  const { violations, ergonomics } = buildViolationsAndScorecard({
    project,
    obbMap,
    collisions,
    furnitureZones,
    doorwayZones,
    doorwayDetails,
    windowZones,
    windowDetails,
    circulation,
    config,
  });

  const legacyOverlapPairKeys = collisions
    .filter((c) => c.blocking)
    .map((c) => c.pairKey)
    .sort();

  const report: SpatialAnalysisReport = {
    revisionKey,
    boundingBoxMode: 'simplified-obb-2d-plus-y',
    physicallyFeasible: ergonomics.physicallyFeasible,
    collisions,
    clearanceZones: [...furnitureZones, ...doorwayZones, ...windowZones],
    doorways: doorwayDetails,
    windows: windowDetails,
    circulation,
    violations,
    ergonomics,
    summary: {
      hardErrorCount: violations.filter((v) => v.severity === 'error').length,
      warningCount: violations.filter((v) => v.severity === 'warning').length,
      infoCount: violations.filter((v) => v.severity === 'info').length,
      blockingCollisionCount: legacyOverlapPairKeys.length,
      blockedDoorCount: circulation.blockedDoorIds.length,
      legacyOverlapPairKeys,
    },
  };

  if (reportCache.size >= REPORT_CACHE_LIMIT) {
    const oldestKey = reportCache.keys().next().value;
    if (oldestKey !== undefined) reportCache.delete(oldestKey);
  }
  reportCache.set(revisionKey, report);
  return report;
}

/**
 * Legacy repair-friendly transaction evaluator comparing before vs after states.
 * - Rejects newly introduced hard-conflict pairs.
 * - Rejects materially worsened penetration depths (+0.002 m guard) on pre-existing conflicts.
 * - Permits improvements (`afterDepth < beforeDepth`) or unchanged existing conflicts so
 *   legacy projects can always be repaired cleanly without trapping objects!
 */
export function validateProposedStateAgainstLegacyConflicts(params: {
  beforeProject: ProjectDocument;
  afterProject: ProjectDocument;
  config?: SpatialAnalysisConfig;
}): { ok: boolean; error?: string; improvingExisting: boolean } {
  const { beforeProject, afterProject, config = DEFAULT_SPATIAL_CONFIG } = params;

  const beforeCols = detectAllFurnitureCollisions(beforeProject.furniture, config).collisions.filter(
    (c) => c.blocking,
  );
  const beforeDepthByPair = new Map<string, number>();
  for (const c of beforeCols) {
    beforeDepthByPair.set(c.pairKey, c.penetrationDepth);
  }

  const afterCols = detectAllFurnitureCollisions(afterProject.furniture, config).collisions.filter(
    (c) => c.blocking,
  );

  let improvedCount = 0;
  for (const col of afterCols) {
    const prevDepth = beforeDepthByPair.get(col.pairKey);
    if (prevDepth === undefined) {
      return {
        ok: false,
        improvingExisting: false,
        error: col.detail,
      };
    }
    if (col.penetrationDepth > prevDepth + 0.002) {
      return {
        ok: false,
        improvingExisting: false,
        error: `Increases overlap between items (${prevDepth.toFixed(2)} m → ${col.penetrationDepth.toFixed(2)} m).`,
      };
    }
    if (col.penetrationDepth < prevDepth - 0.002) {
      improvedCount++;
    }
  }

  // Also check if any pre-existing collision resolved completely
  const afterPairKeys = new Set(afterCols.map((c) => c.pairKey));
  for (const prevKey of beforeDepthByPair.keys()) {
    if (!afterPairKeys.has(prevKey)) improvedCount++;
  }

  // Check boundary & vertical height against room bounds on floor items
  for (const item of afterProject.furniture) {
    const cat = getCatalogItem(item.catalogId);
    if (!cat || cat.placementType !== 'floor') continue;
    const beforeItem = beforeProject.furniture.find((b) => b.id === item.id);
    const eff = getEffectiveDimensions(cat, item.scale);
    if (item.position[1] + eff.height > afterProject.dimensions.height - 0.02) {
      if (!beforeItem) {
        return {
          ok: false,
          improvingExisting: false,
          error: `${item.label} exceeds ceiling height (${afterProject.dimensions.height.toFixed(2)} m).`,
        };
      }
    }
    const check = validateAndResolvePlacement({
      dimensions: afterProject.dimensions,
      footprint: getCatalogFootprint(cat, item.scale),
      proposedX: item.position[0],
      proposedZ: item.position[2],
      proposedRotationY: item.rotationY,
      snapEnabled: false,
      policy: 'reject',
    });
    if (!check.valid) {
      return {
        ok: false,
        improvingExisting: false,
        error: check.reason ?? `${item.label} exceeds room bounds.`,
      };
    }
  }

  return { ok: true, improvingExisting: improvedCount > 0 };
}

/**
 * Fast real-time collision + local doorway/clearance check executed during active pointer drag
 * (O(N), zero BFS grid work, ~0.1–0.4 ms).
 */
export function analyzeQuickDragPreview(params: {
  project: ProjectDocument;
  itemId: string;
  candidatePos: [number, number, number];
  candidateRotY: number;
  config?: SpatialAnalysisConfig;
}): DragPreviewSpatialResult | null {
  const { project, itemId, candidatePos, candidateRotY, config = DEFAULT_SPATIAL_CONFIG } = params;
  const target = project.furniture.find((f) => f.id === itemId);
  const cat = target ? getCatalogItem(target.catalogId) : undefined;
  if (!target || !cat) return null;

  const candidateItem: FurnitureInstance = {
    ...target,
    position: candidatePos,
    rotationY: candidateRotY,
  };
  const candidateOBB = getFurnitureOBB(candidateItem, cat);
  if (!candidateOBB) return null;

  // Include rigidly attached surface children in the moved candidate group
  const dYaw = candidateRotY - target.rotationY;
  const cos = Math.cos(dYaw);
  const sin = Math.sin(dYaw);
  const movedGroup = new Map<string, { item: FurnitureInstance; obb: OBB2D }>();
  movedGroup.set(target.id, { item: candidateItem, obb: candidateOBB });

  for (const child of project.furniture) {
    if (child.supportId !== target.id) continue;
    const rx = child.position[0] - target.position[0];
    const rz = child.position[2] - target.position[2];
    const movedChild: FurnitureInstance = {
      ...child,
      position: [
        candidatePos[0] + rx * cos + rz * sin,
        child.position[1],
        candidatePos[2] - rx * sin + rz * cos,
      ],
      rotationY: child.rotationY + dYaw,
    };
    const cOBB = getFurnitureOBB(movedChild);
    if (cOBB) movedGroup.set(child.id, { item: movedChild, obb: cOBB });
  }

  // Compute baseline existing blocking depths involving the moved group so repairs show live positive feedback
  const baselineDepths = new Map<string, number>();
  for (const mItem of movedGroup.keys()) {
    const baseItem = project.furniture.find((f) => f.id === mItem);
    if (!baseItem) continue;
    for (const other of project.furniture) {
      if (movedGroup.has(other.id)) continue;
      const col = evaluateCollisionPair(baseItem, other, config);
      if (col?.blocking) baselineDepths.set(col.pairKey, col.penetrationDepth);
    }
  }

  const collidingIds: string[] = [];
  const blockingMsgs: string[] = [];
  let improvingLegacy = false;

  for (const [mId, { item: mItem, obb: mOBB }] of movedGroup) {
    const tempMap = new Map<string, OBB2D>([[mId, mOBB]]);
    for (const other of project.furniture) {
      if (movedGroup.has(other.id)) continue;
      const otherOBB = getFurnitureOBB(other);
      if (otherOBB) tempMap.set(other.id, otherOBB);

      const col = evaluateCollisionPair(mItem, other, config, tempMap);
      if (!col || !col.blocking) continue;

      const prevDepth = baselineDepths.get(makePairKey(mId, other.id));
      if (prevDepth === undefined || col.penetrationDepth > prevDepth + 0.002) {
        collidingIds.push(other.id);
        blockingMsgs.push(col.detail);
      } else if (col.penetrationDepth < prevDepth - 0.002) {
        improvingLegacy = true;
      }
    }
  }

  // Check doorway approach intrusion as fast local advisory
  const doorConflictIds: string[] = [];
  if (!cat.isFloorCover) {
    for (const op of project.openings) {
      if (op.kind !== 'door') continue;
      const doorOBB = getOpeningAccessOBB(op, project.dimensions, config.clearances.doorApproach);
      if (testOBBSAT(candidateOBB, doorOBB, config.horizontalTolerance).intersects) {
        doorConflictIds.push(op.id);
      }
    }
  }

  const blocking = collidingIds.length > 0;
  let message: string | null = null;
  if (blocking) {
    message = blockingMsgs[0] ?? 'Collides with existing furniture.';
  } else if (doorConflictIds.length > 0) {
    const firstDoor = project.openings.find((o) => o.id === doorConflictIds[0]);
    message = `Enters ${firstDoor?.label ?? 'doorway'} approach zone (${config.clearances.doorApproach.toFixed(2)} m).`;
  } else if (improvingLegacy) {
    message = 'Reduces existing overlap cleanly.';
  }

  return {
    valid: !blocking,
    blocking,
    improvingLegacyOverlap: improvingLegacy,
    message,
    collidingIds: Array.from(new Set(collidingIds)),
    doorConflictIds,
    warningZoneIds: doorConflictIds,
    itemOBB: candidateOBB,
  };
}
