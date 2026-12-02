import { getCatalogItem } from '../catalog/furnitureCatalog';
import { getOpeningInwardNormal, getOpeningWorldCenter } from '../geometry/wallFrame';
import type { ProjectDocument } from '../types/room';
import { analyzeRoomSpatial } from './analyzeRoom';
import { DEFAULT_SPATIAL_CONFIG } from './config';
import { getFurnitureOBB } from './obb';
import type { OBB2D } from './types';

export const WALKTHROUGH_EYE_HEIGHT_M = 1.65;
const SUBSTEP_MAX_M = 0.08;

export interface WalkthroughObstacle {
  id: string;
  obb: OBB2D;
}

export interface WalkthroughSpawnResult {
  ok: boolean;
  position?: [number, number, number];
  yawRad?: number;
  reason?: string;
}

/**
 * Extracts floor-level solid OBB obstacles relevant to human walkthrough movement.
 * Respects vertical intervals (ignores floor rugs and high ceiling/wall items above head envelope).
 */
export function extractWalkthroughObstacles(
  project: ProjectDocument,
  humanHeightEnvelope: number = DEFAULT_SPATIAL_CONFIG.humanHeightEnvelope,
): WalkthroughObstacle[] {
  const obstacles: WalkthroughObstacle[] = [];
  for (const item of project.furniture) {
    const cat = getCatalogItem(item.catalogId);
    if (cat?.isFloorCover) continue;
    const obb = getFurnitureOBB(item, cat);
    if (!obb) continue;
    const [yMin, yMax] = obb.yRange;
    if (yMax <= 0.05 || yMin >= humanHeightEnvelope) continue;
    obstacles.push({ id: item.id, obb });
  }
  return obstacles;
}

/**
 * Tests whether a human cylinder of `humanRadius` centered at `(x, z)` is clear of
 * room walls and solid OBB furniture obstacles using local OBB closest-point distance.
 */
export function isWalkthroughPointValid(params: {
  x: number;
  z: number;
  project: ProjectDocument;
  obstacles: readonly WalkthroughObstacle[];
  humanRadius?: number;
}): boolean {
  const {
    x,
    z,
    project,
    obstacles,
    humanRadius = DEFAULT_SPATIAL_CONFIG.humanRadius,
  } = params;
  const { width, length } = project.dimensions;
  if (x < humanRadius || x > width - humanRadius || z < humanRadius || z > length - humanRadius) {
    return false;
  }

  for (const obs of obstacles) {
    if (distanceSqPointToOBB(x, z, obs.obb) < humanRadius * humanRadius - 1e-6) {
      return false;
    }
  }
  return true;
}

function distanceSqPointToOBB(px: number, pz: number, obb: OBB2D): number {
  const dx = px - obb.center[0];
  const dz = pz - obb.center[1];
  const u0 = obb.axes[0];
  const u1 = obb.axes[1];
  const proj0 = dx * u0[0] + dz * u0[1];
  const proj1 = dx * u1[0] + dz * u1[1];
  const c0 = Math.max(-obb.halfExtents[0], Math.min(obb.halfExtents[0], proj0));
  const c1 = Math.max(-obb.halfExtents[1], Math.min(obb.halfExtents[1], proj1));
  const diff0 = proj0 - c0;
  const diff1 = proj1 - c1;
  return diff0 * diff0 + diff1 * diff1;
}

function pushOutOfOBB(
  x: number,
  z: number,
  obb: OBB2D,
  radius: number,
): [number, number] {
  const dx = x - obb.center[0];
  const dz = z - obb.center[1];
  const u0 = obb.axes[0];
  const u1 = obb.axes[1];
  const p0 = dx * u0[0] + dz * u0[1];
  const p1 = dx * u1[0] + dz * u1[1];

  const h0 = obb.halfExtents[0];
  const h1 = obb.halfExtents[1];
  const c0 = Math.max(-h0, Math.min(h0, p0));
  const c1 = Math.max(-h1, Math.min(h1, p1));

  const rem0 = p0 - c0;
  const rem1 = p1 - c1;
  const distSq = rem0 * rem0 + rem1 * rem1;
  if (distSq >= radius * radius) return [x, z];

  let nxLocal = 0;
  let nzLocal = 0;
  let push: number;

  if (distSq > 1e-8) {
    const dist = Math.sqrt(distSq);
    nxLocal = rem0 / dist;
    nzLocal = rem1 / dist;
    push = radius - dist;
  } else {
    // Center is inside OBB: push out nearest face
    const pen0 = h0 - Math.abs(p0);
    const pen1 = h1 - Math.abs(p1);
    if (pen0 <= pen1) {
      nxLocal = p0 >= 0 ? 1 : -1;
      push = pen0 + radius;
    } else {
      nzLocal = p1 >= 0 ? 1 : -1;
      push = pen1 + radius;
    }
  }

  const worldPushX = u0[0] * nxLocal * push + u1[0] * nzLocal * push;
  const worldPushZ = u0[1] * nxLocal * push + u1[1] * nzLocal * push;
  return [x + worldPushX, z + worldPushZ];
}

/**
 * Resolves a human-scale 2D walkthrough displacement with anti-tunneling substepping
 * and smooth obstacle / wall sliding without penetrating solid furniture.
 */
export function resolveWalkthroughStep(params: {
  fromX: number;
  fromZ: number;
  deltaX: number;
  deltaZ: number;
  project: ProjectDocument;
  obstacles: readonly WalkthroughObstacle[];
  humanRadius?: number;
}): [number, number] {
  const {
    fromX,
    fromZ,
    deltaX,
    deltaZ,
    project,
    obstacles,
    humanRadius = DEFAULT_SPATIAL_CONFIG.humanRadius,
  } = params;

  const totalDist = Math.hypot(deltaX, deltaZ);
  if (totalDist < 1e-7) return [fromX, fromZ];

  const steps = Math.max(1, Math.ceil(totalDist / SUBSTEP_MAX_M));
  const stepX = deltaX / steps;
  const stepZ = deltaZ / steps;
  const { width, length } = project.dimensions;

  let curX = fromX;
  let curZ = fromZ;
  let lastValidX = fromX;
  let lastValidZ = fromZ;

  for (let i = 0; i < steps; i++) {
    curX += stepX;
    curZ += stepZ;

    curX = Math.max(humanRadius, Math.min(width - humanRadius, curX));
    curZ = Math.max(humanRadius, Math.min(length - humanRadius, curZ));

    // Resolve OBB collisions iteratively (2 passes for corners)
    for (let pass = 0; pass < 2; pass++) {
      for (const obs of obstacles) {
        [curX, curZ] = pushOutOfOBB(curX, curZ, obs.obb, humanRadius);
      }
      curX = Math.max(humanRadius, Math.min(width - humanRadius, curX));
      curZ = Math.max(humanRadius, Math.min(length - humanRadius, curZ));
    }

    if (!isWalkthroughPointValid({ x: curX, z: curZ, project, obstacles, humanRadius })) {
      // Revert single jammed substep safely
      curX = lastValidX;
      curZ = lastValidZ;
      break;
    }
    lastValidX = curX;
    lastValidZ = curZ;
  }

  return [curX, curZ];
}

/**
 * Selects a validated walkable spawn pose near an accessible doorway or walkable room cell.
 * Returns `{ ok: false }` if the room has zero valid walkable space.
 */
export function findWalkthroughSpawnPose(project: ProjectDocument): WalkthroughSpawnResult {
  const obstacles = extractWalkthroughObstacles(project);
  const { width, length } = project.dimensions;
  const radius = DEFAULT_SPATIAL_CONFIG.humanRadius;
  const cx = width * 0.5;
  const cz = length * 0.5;

  // 1. Prefer clear doorway approach facing into room center
  for (const opening of project.openings) {
    if (opening.kind !== 'door') continue;
    const center = getOpeningWorldCenter(opening, project.dimensions);
    const inward = getOpeningInwardNormal(opening);
    for (const dist of [0.85, 0.65, 1.15, 0.5]) {
      const sx = center[0] + inward[0] * dist;
      const sz = center[2] + inward[2] * dist;
      if (isWalkthroughPointValid({ x: sx, z: sz, project, obstacles, humanRadius: radius })) {
        const yawRad = Math.atan2(sx - cx, sz - cz);
        return {
          ok: true,
          position: [sx, WALKTHROUGH_EYE_HEIGHT_M, sz],
          yawRad,
        };
      }
    }
  }

  // 2. Try occupancy-grid reachable / walkable cells
  const report = analyzeRoomSpatial(project);
  const { cellStates, cellCentersX, cellCentersZ } = report.circulation;
  let bestCell: { x: number; z: number; distToCenter: number } | null = null;
  for (let i = 0; i < cellStates.length; i++) {
    const st = cellStates[i]!;
    if (st < 1) continue; // blocked
    const x = cellCentersX[i]!;
    const z = cellCentersZ[i]!;
    if (!isWalkthroughPointValid({ x, z, project, obstacles, humanRadius: radius })) continue;
    const d = Math.hypot(x - cx, z - cz);
    if (st >= 2) {
      // Door-reachable cell found immediately; prefer reasonably near doorway/center
      if (!bestCell || d < bestCell.distToCenter) {
        bestCell = { x, z, distToCenter: d };
      }
    } else if (!bestCell) {
      bestCell = { x, z, distToCenter: d };
    }
  }

  if (bestCell) {
    return {
      ok: true,
      position: [bestCell.x, WALKTHROUGH_EYE_HEIGHT_M, bestCell.z],
      yawRad: Math.atan2(bestCell.x - cx, bestCell.z - cz),
    };
  }

  // 3. Fallback fine scan
  for (let x = radius + 0.1; x <= width - radius - 0.1; x += 0.2) {
    for (let z = radius + 0.1; z <= length - radius - 0.1; z += 0.2) {
      if (isWalkthroughPointValid({ x, z, project, obstacles, humanRadius: radius })) {
        return {
          ok: true,
          position: [x, WALKTHROUGH_EYE_HEIGHT_M, z],
          yawRad: Math.atan2(x - cx, z - cz),
        };
      }
    }
  }

  return {
    ok: false,
    reason:
      'No valid walkable floor location was found inside the room for first-person Walkthrough (clear furniture conflicts first).',
  };
}
