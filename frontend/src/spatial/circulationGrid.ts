import { getCatalogItem } from '../catalog/furnitureCatalog';
import {
  getOpeningHorizontalInterval,
  getWallFrame,
  wallLocalToWorld,
} from '../geometry/wallFrame';
import type { ProjectDocument, RoomOpening } from '../types/room';
import { DEFAULT_SPATIAL_CONFIG } from './config';
import { computeVerticalOverlap, pointToOBBDistance } from './obb';
import type {
  CirculationGridMetrics,
  ClearanceZoneSpec,
  OBB2D,
  SpatialAnalysisConfig,
} from './types';

// Strictly 4-connected orthogonal grid traversal steps (no diagonal corner cutting possible)
const ORTHO_OFFSETS: readonly [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

export interface CirculationAnalysisOptions {
  /** Whether to run multi-source shortest-path BFS reconstruction for clearance target zones (default true). */
  computePaths?: boolean;
}

/**
 * Deterministic 2D occupancy grid & 4-connected orthogonal BFS circulation analyzer.
 *
 * Explicit grid invariants & documented limitations:
 * - Grid resolution defaults to `cellSize = 0.10 m`; perimeter cells clamp strictly to
 *   `[0, width] x [0, length]` with exact clipped cell areas so estimated areas NEVER
 *   exceed true floor area (`width * length`).
 * - Obstacle rasterization is restricted strictly to each obstacle's padded world AABB window.
 * - Solid floor occupancy uses a union bitmask across non-rug obstacles (overlapping items count once).
 * - Walkable clearance uses cell-center distance to obstacle OBBs (`>= humanRadius = 0.22 m`,
 *   or `0.44 m` body envelope), subject to `±0.5 * cellSize` (`±0.05 m`) grid quantization.
 * - Connectivity & per-doorway reachability derive from a single 4-connected component labeling pass.
 * - Reconstructed routes (`metricType: 'grid-minimum-step-path'`) are unweighted shortest grid paths
 *   under four-connected orthogonal traversal, NOT exact continuous-space shortest paths.
 */
export function analyzeRoomCirculation(
  project: ProjectDocument,
  obbMap: Map<string, OBB2D>,
  furnitureClearanceZones: ClearanceZoneSpec[],
  config: SpatialAnalysisConfig = DEFAULT_SPATIAL_CONFIG,
  options: CirculationAnalysisOptions = {},
): CirculationGridMetrics {
  const computePaths = options.computePaths ?? true;
  const { width, length, height } = project.dimensions;
  const s = config.gridCellSize;
  const cols = Math.max(1, Math.ceil(width / s - 1e-9));
  const rows = Math.max(1, Math.ceil(length / s - 1e-9));
  const count = rows * cols;
  const rHuman = config.humanRadius;
  const dHuman = rHuman * 2;
  const totalFloorAreaM2 = Math.round(width * length * 10000) / 10000;

  const cellStates = new Uint8Array(count); // 0=blocked, 1=walkable-unreachable, 2=reachable, 3=seed
  const cellCentersX = new Float32Array(count);
  const cellCentersZ = new Float32Array(count);
  const cellAreas = new Float32Array(count);

  const occupiedMask = new Uint8Array(count);
  const walkableMask = new Uint8Array(count);

  // Precompute geometry per cell once and initialize perimeter-cleared walkable bounds
  const rowWidths = new Float32Array(cols);
  for (let c = 0; c < cols; c++) {
    const x0 = c * s;
    const x1 = Math.min(width, (c + 1) * s);
    rowWidths[c] = Math.max(0, x1 - x0);
  }

  for (let r = 0; r < rows; r++) {
    const z0 = r * s;
    const z1 = Math.min(length, (r + 1) * s);
    const dz = Math.max(0, z1 - z0);
    const cz = z0 + dz * 0.5;
    const zInsideWallBuffer = cz >= rHuman - 1e-4 && cz <= length - rHuman + 1e-4;
    const rowBase = r * cols;

    for (let c = 0; c < cols; c++) {
      const x0 = c * s;
      const dx = rowWidths[c]!;
      const cx = x0 + dx * 0.5;
      const idx = rowBase + c;
      cellCentersX[idx] = cx;
      cellCentersZ[idx] = cz;
      cellAreas[idx] = dx * dz;
      if (zInsideWallBuffer && cx >= rHuman - 1e-4 && cx <= width - rHuman + 1e-4) {
        walkableMask[idx] = 1;
      }
    }
  }

  // Collect floor-occupying obstacles & head-height traversal barriers once, then rasterize ONLY inside local AABB windows
  const floorObstacles: OBB2D[] = [];
  const traversalObstacles: OBB2D[] = [];

  for (const item of project.furniture) {
    const cat = getCatalogItem(item.catalogId);
    const obb = obbMap.get(item.id);
    if (!cat || !obb) continue;
    if (cat.isFloorCover || cat.placementType === 'opening' || cat.placementType === 'surface') {
      continue;
    }

    if (computeVerticalOverlap(obb.yRange, [0, 1.5]) > config.verticalOverlapTolerance) {
      floorObstacles.push(obb);
      const cMin = Math.max(0, Math.floor((obb.bounds.minX - 1e-4) / s));
      const cMax = Math.min(cols - 1, Math.floor((obb.bounds.maxX + 1e-4) / s));
      const rMin = Math.max(0, Math.floor((obb.bounds.minZ - 1e-4) / s));
      const rMax = Math.min(rows - 1, Math.floor((obb.bounds.maxZ + 1e-4) / s));
      for (let r = rMin; r <= rMax; r++) {
        const rowBase = r * cols;
        const cz = cellCentersZ[rowBase]!;
        for (let c = cMin; c <= cMax; c++) {
          const idx = rowBase + c;
          if (occupiedMask[idx]) continue;
          if (pointToOBBDistance(cellCentersX[idx]!, cz, obb) <= 1e-4) {
            occupiedMask[idx] = 1;
          }
        }
      }
    }

    if (
      computeVerticalOverlap(obb.yRange, [0, config.humanHeightEnvelope]) >
      config.verticalOverlapTolerance
    ) {
      traversalObstacles.push(obb);
      const pad = rHuman + 1e-4;
      const cMin = Math.max(0, Math.floor((obb.bounds.minX - pad) / s));
      const cMax = Math.min(cols - 1, Math.floor((obb.bounds.maxX + pad) / s));
      const rMin = Math.max(0, Math.floor((obb.bounds.minZ - pad) / s));
      const rMax = Math.min(rows - 1, Math.floor((obb.bounds.maxZ + pad) / s));
      for (let r = rMin; r <= rMax; r++) {
        const rowBase = r * cols;
        const cz = cellCentersZ[rowBase]!;
        for (let c = cMin; c <= cMax; c++) {
          const idx = rowBase + c;
          if (!walkableMask[idx]) continue;
          if (pointToOBBDistance(cellCentersX[idx]!, cz, obb) < rHuman - 1e-4) {
            walkableMask[idx] = 0;
          }
        }
      }
    }
  }

  let occupiedFloorArea = 0;
  let walkableFloorArea = 0;
  for (let i = 0; i < count; i++) {
    const area = cellAreas[i]!;
    if (occupiedMask[i]) occupiedFloorArea += area;
    if (walkableMask[i]) {
      walkableFloorArea += area;
      cellStates[i] = 1;
    }
  }

  const occupiedFloorAreaEstimateM2 = Math.round(occupiedFloorArea * 1000) / 1000;
  const freeFloorAreaEstimateM2 = Math.max(
    0,
    Math.round((totalFloorAreaM2 - occupiedFloorAreaEstimateM2) * 1000) / 1000,
  );
  const walkableFloorAreaEstimateM2 = Math.round(walkableFloorArea * 1000) / 1000;

  // Single 4-connected component labeling pass across walkableMask -> yields component count & sizes once!
  const queue = new Int32Array(count);
  const componentId = new Int32Array(count);
  const componentSizes: number[] = [0]; // 1-indexed component sizes
  let componentCount = 0;

  for (let i = 0; i < count; i++) {
    if (!walkableMask[i] || componentId[i] !== 0) continue;
    componentCount++;
    const cid = componentCount;
    let head = 0;
    let tail = 0;
    componentId[i] = cid;
    queue[tail++] = i;

    while (head < tail) {
      const cur = queue[head++]!;
      const cr = (cur / cols) | 0;
      const cc = cur - cr * cols;
      for (let k = 0; k < 4; k++) {
        const [dc, dr] = ORTHO_OFFSETS[k]!;
        const nc = cc + dc;
        const nr = cr + dr;
        if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
        const nIdx = nr * cols + nc;
        if (componentId[nIdx] !== 0 || !walkableMask[nIdx]) continue;
        componentId[nIdx] = cid;
        queue[tail++] = nIdx;
      }
    }
    componentSizes.push(tail);
  }

  const doors = project.openings.filter((o) => o.kind === 'door');
  if (doors.length === 0) {
    return {
      available: false,
      unavailableReason: 'Circulation reachability requires at least one entry doorway.',
      cellSize: s,
      rows,
      cols,
      humanRadius: rHuman,
      humanDiameter: dHuman,
      humanHeightEnvelope: config.humanHeightEnvelope,
      totalFloorAreaM2,
      occupiedFloorAreaEstimateM2,
      freeFloorAreaEstimateM2,
      walkableFloorAreaEstimateM2,
      accessibleFloorAreaEstimateM2: 0,
      accessibleWalkableRatio: null,
      accessibleFreeFloorRatio: null,
      blockedDoorIds: [],
      disconnectedRegionCount: componentCount,
      doorConnectivity: [],
      reachableFurnitureZoneIds: [],
      unreachableFurnitureZoneIds: furnitureClearanceZones.map((z) => z.id),
      perDoorReachableCounts: {},
      cellStates,
      cellCentersX,
      cellCentersZ,
      sampledPaths: [],
    };
  }

  if (walkableFloorAreaEstimateM2 <= 0) {
    return {
      available: false,
      unavailableReason: 'No floor area satisfies minimum human passage clearance.',
      cellSize: s,
      rows,
      cols,
      humanRadius: rHuman,
      humanDiameter: dHuman,
      humanHeightEnvelope: config.humanHeightEnvelope,
      totalFloorAreaM2,
      occupiedFloorAreaEstimateM2,
      freeFloorAreaEstimateM2,
      walkableFloorAreaEstimateM2: 0,
      accessibleFloorAreaEstimateM2: 0,
      accessibleWalkableRatio: null,
      accessibleFreeFloorRatio: null,
      blockedDoorIds: doors.map((d) => d.id),
      disconnectedRegionCount: 0,
      doorConnectivity: computeDoorPairs(doors, () => false),
      reachableFurnitureZoneIds: [],
      unreachableFurnitureZoneIds: furnitureClearanceZones.map((z) => z.id),
      perDoorReachableCounts: Object.fromEntries(doors.map((d) => [d.id, 0])),
      cellStates,
      cellCentersX,
      cellCentersZ,
      sampledPaths: [],
    };
  }

  // Extract each doorway's valid throat seeds ONCE and derive reachability from componentId
  const doorSeedLists: number[][] = [];
  const doorCompSets: Set<number>[] = [];
  const reachableCompMask = new Uint8Array(componentCount + 1);
  const allSeedsMask = new Uint8Array(count);
  const blockedDoorIds: string[] = [];
  const perDoorReachableCounts: Record<string, number> = {};

  for (let dIdx = 0; dIdx < doors.length; dIdx++) {
    const door = doors[dIdx]!;
    const seeds = extractDoorThroatSeeds({
      door,
      dimensions: project.dimensions,
      rows,
      cols,
      cellCentersX,
      cellCentersZ,
      walkableMask,
      traversalObstacles,
      rHuman,
      height,
    });
    doorSeedLists.push(seeds);

    const comps = new Set<number>();
    if (seeds.length === 0) {
      blockedDoorIds.push(door.id);
      doorCompSets.push(comps);
      perDoorReachableCounts[door.id] = 0;
      continue;
    }

    let reachableCount = 0;
    for (const sIdx of seeds) {
      allSeedsMask[sIdx] = 1;
      const cid = componentId[sIdx]!;
      if (cid > 0 && !comps.has(cid)) {
        comps.add(cid);
        reachableCompMask[cid] = 1;
        reachableCount += componentSizes[cid]!;
      }
    }
    doorCompSets.push(comps);
    perDoorReachableCounts[door.id] = reachableCount;
  }

  let accessibleArea = 0;
  for (let i = 0; i < count; i++) {
    const cid = componentId[i]!;
    if (cid === 0 || !reachableCompMask[cid]) continue;
    accessibleArea += cellAreas[i]!;
    cellStates[i] = allSeedsMask[i] ? 3 : 2;
  }

  const accessibleFloorAreaEstimateM2 = Math.round(accessibleArea * 1000) / 1000;
  const accessibleWalkableRatio = Math.min(
    1,
    Math.round((accessibleFloorAreaEstimateM2 / walkableFloorAreaEstimateM2) * 1000) / 1000,
  );
  const accessibleFreeFloorRatio =
    freeFloorAreaEstimateM2 > 0
      ? Math.min(1, Math.round((accessibleFloorAreaEstimateM2 / freeFloorAreaEstimateM2) * 1000) / 1000)
      : 0;

  // Multi-door O(1) connectivity lookup across labeled walkable components
  const doorIndexById = new Map<string, number>();
  doors.forEach((d, idx) => doorIndexById.set(d.id, idx));
  const doorConnectivity = computeDoorPairs(doors, (dA, dB) => {
    const compsA = doorCompSets[doorIndexById.get(dA.id)!]!;
    const compsB = doorCompSets[doorIndexById.get(dB.id)!]!;
    if (compsA.size === 0 || compsB.size === 0) return false;
    for (const cid of compsA) {
      if (compsB.has(cid)) return true;
    }
    return false;
  });

  // Target zone reachability (plus single multi-source 4-connected BFS when detailed shortest paths are requested)
  const reachableFurnitureZoneIds: string[] = [];
  const unreachableFurnitureZoneIds: string[] = [];
  const sampledPaths: CirculationGridMetrics['sampledPaths'] = [];

  if (!computePaths || furnitureClearanceZones.length === 0) {
    // Fast O(Z * bbox) component-based reachability classification without BFS allocation
    for (const zone of furnitureClearanceZones) {
      const zPad = 0.05;
      const cMin = Math.max(0, Math.floor((zone.obb.bounds.minX - zPad) / s));
      const cMax = Math.min(cols - 1, Math.floor((zone.obb.bounds.maxX + zPad) / s));
      const rMin = Math.max(0, Math.floor((zone.obb.bounds.minZ - zPad) / s));
      const rMax = Math.min(rows - 1, Math.floor((zone.obb.bounds.maxZ + zPad) / s));
      let reached = false;
      for (let r = rMin; r <= rMax && !reached; r++) {
        const rowBase = r * cols;
        const cz = cellCentersZ[rowBase]!;
        for (let c = cMin; c <= cMax; c++) {
          const idx = rowBase + c;
          const cid = componentId[idx]!;
          if (cid === 0 || !reachableCompMask[cid]) continue;
          if (pointToOBBDistance(cellCentersX[idx]!, cz, zone.obb) <= zPad) {
            reached = true;
            break;
          }
        }
      }
      if (reached) reachableFurnitureZoneIds.push(zone.id);
      else unreachableFurnitureZoneIds.push(zone.id);
    }
  } else {
    // Single multi-source 4-connected unweighted BFS across ALL door seeds -> exact min-step path from nearest door!
    const dist = new Int32Array(count).fill(-1);
    const parent = new Int32Array(count).fill(-1);
    const sourceDoorIdx = new Int16Array(count).fill(-1);

    let head = 0;
    let tail = 0;
    for (let dIdx = 0; dIdx < doors.length; dIdx++) {
      for (const sIdx of doorSeedLists[dIdx]!) {
        if (dist[sIdx] === -1) {
          dist[sIdx] = 0;
          sourceDoorIdx[sIdx] = dIdx;
          queue[tail++] = sIdx;
        }
      }
    }

    while (head < tail) {
      const cur = queue[head++]!;
      const nextDist = dist[cur]! + 1;
      const dOrigin = sourceDoorIdx[cur]!;
      const cr = (cur / cols) | 0;
      const cc = cur - cr * cols;

      for (let k = 0; k < 4; k++) {
        const [dc, dr] = ORTHO_OFFSETS[k]!;
        const nc = cc + dc;
        const nr = cr + dr;
        if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
        const nIdx = nr * cols + nc;
        if (!walkableMask[nIdx] || dist[nIdx] !== -1) continue;
        dist[nIdx] = nextDist;
        parent[nIdx] = cur;
        sourceDoorIdx[nIdx] = dOrigin;
        queue[tail++] = nIdx;
      }
    }

    for (const zone of furnitureClearanceZones) {
      const zPad = 0.05;
      const cMin = Math.max(0, Math.floor((zone.obb.bounds.minX - zPad) / s));
      const cMax = Math.min(cols - 1, Math.floor((zone.obb.bounds.maxX + zPad) / s));
      const rMin = Math.max(0, Math.floor((zone.obb.bounds.minZ - zPad) / s));
      const rMax = Math.min(rows - 1, Math.floor((zone.obb.bounds.maxZ + zPad) / s));

      let bestCellIdx = -1;
      let bestStepCount = Infinity;

      for (let r = rMin; r <= rMax; r++) {
        const rowBase = r * cols;
        const cz = cellCentersZ[rowBase]!;
        for (let c = cMin; c <= cMax; c++) {
          const idx = rowBase + c;
          const dVal = dist[idx]!;
          if (dVal < 0 || dVal >= bestStepCount) continue;
          if (pointToOBBDistance(cellCentersX[idx]!, cz, zone.obb) <= zPad) {
            bestStepCount = dVal;
            bestCellIdx = idx;
          }
        }
      }

      if (bestCellIdx !== -1) {
        reachableFurnitureZoneIds.push(zone.id);
        const bestDoor = doors[sourceDoorIdx[bestCellIdx]!]!;
        const revPoints: [number, number][] = [];
        let cur = bestCellIdx;
        let guard = 0;
        while (cur !== -1 && guard <= count) {
          revPoints.push([cellCentersX[cur]!, cellCentersZ[cur]!]);
          cur = parent[cur]!;
          guard++;
        }
        revPoints.reverse();
        sampledPaths.push({
          targetZoneId: zone.id,
          targetLabel: `${zone.sourceLabel} (${zone.zoneType})`,
          doorId: bestDoor.id,
          stepCount: bestStepCount,
          metricType: 'grid-minimum-step-path',
          points: revPoints,
        });
      } else {
        unreachableFurnitureZoneIds.push(zone.id);
      }
    }
  }

  return {
    available: true,
    cellSize: s,
    rows,
    cols,
    humanRadius: rHuman,
    humanDiameter: dHuman,
    humanHeightEnvelope: config.humanHeightEnvelope,
    totalFloorAreaM2,
    occupiedFloorAreaEstimateM2,
    freeFloorAreaEstimateM2,
    walkableFloorAreaEstimateM2,
    accessibleFloorAreaEstimateM2,
    accessibleWalkableRatio,
    accessibleFreeFloorRatio,
    blockedDoorIds,
    disconnectedRegionCount: componentCount,
    doorConnectivity,
    reachableFurnitureZoneIds,
    unreachableFurnitureZoneIds,
    perDoorReachableCounts,
    cellStates,
    cellCentersX,
    cellCentersZ,
    sampledPaths,
  };
}

function extractDoorThroatSeeds(params: {
  door: RoomOpening;
  dimensions: ProjectDocument['dimensions'];
  rows: number;
  cols: number;
  cellCentersX: Float32Array;
  cellCentersZ: Float32Array;
  walkableMask: Uint8Array;
  traversalObstacles: OBB2D[];
  rHuman: number;
  height: number;
}): number[] {
  const {
    door,
    dimensions,
    rows,
    cols,
    cellCentersX,
    cellCentersZ,
    walkableMask,
    traversalObstacles,
    rHuman,
    height,
  } = params;

  // Reject doors narrower than nominal human diameter or too low vertically
  if (door.width < rHuman * 2 - 1e-4 || Math.min(door.height, height) < 1.5) {
    return [];
  }

  const frame = getWallFrame(door.wall, dimensions);
  const { start, end } = getOpeningHorizontalInterval(door, frame.span);
  const uMin = start + rHuman * 0.6;
  const uMax = end - rHuman * 0.6;
  if (uMax < uMin) return [];

  // Scan doorway threshold throat band (w in [0 .. 0.36 m]) and verify obstacle clearance
  const throatMinPt = wallLocalToWorld(frame, uMin, 0, 0);
  const throatMaxPt = wallLocalToWorld(frame, uMax, 0, 0.36);
  const boxMinX = Math.max(0, Math.min(throatMinPt[0], throatMaxPt[0]) - 0.15);
  const boxMaxX = Math.min(dimensions.width, Math.max(throatMinPt[0], throatMaxPt[0]) + 0.15);
  const boxMinZ = Math.max(0, Math.min(throatMinPt[2], throatMaxPt[2]) - 0.15);
  const boxMaxZ = Math.min(dimensions.length, Math.max(throatMinPt[2], throatMaxPt[2]) + 0.15);

  const cellW = dimensions.width / cols;
  const cellH = dimensions.length / rows;
  const cStart = Math.max(0, Math.floor(boxMinX / cellW) - 1);
  const cEnd = Math.min(cols - 1, Math.ceil(boxMaxX / cellW) + 1);
  const rStart = Math.max(0, Math.floor(boxMinZ / cellH) - 1);
  const rEnd = Math.min(rows - 1, Math.ceil(boxMaxZ / cellH) + 1);

  const seeds: number[] = [];
  for (let r = rStart; r <= rEnd; r++) {
    const rowBase = r * cols;
    for (let c = cStart; c <= cEnd; c++) {
      const idx = rowBase + c;
      if (!walkableMask[idx]) continue;

      const cx = cellCentersX[idx]!;
      const cz = cellCentersZ[idx]!;
      const dx = cx - frame.origin[0];
      const dz = cz - frame.origin[2];
      const u = dx * frame.tangent[0] + dz * frame.tangent[2];
      const w = dx * frame.inwardNormal[0] + dz * frame.inwardNormal[2];

      if (u < uMin || u > uMax || w < 0 || w > 0.36) continue;

      // Verify straight physical throat entry from w = 0.08m to (cx, cz) has zero obstacles inside humanRadius
      const entryWorld = wallLocalToWorld(frame, u, 0, 0.08);
      let throatBlocked = false;
      for (const obs of traversalObstacles) {
        if (pointToOBBDistance(entryWorld[0], entryWorld[2], obs) < rHuman - 1e-4) {
          throatBlocked = true;
          break;
        }
      }
      if (!throatBlocked) {
        seeds.push(idx);
      }
    }
  }

  return seeds;
}

function computeDoorPairs(
  doors: RoomOpening[],
  predicate: (a: RoomOpening, b: RoomOpening) => boolean,
): { doorIdA: string; doorIdB: string; connected: boolean }[] {
  const pairs: { doorIdA: string; doorIdB: string; connected: boolean }[] = [];
  for (let i = 0; i < doors.length; i++) {
    for (let j = i + 1; j < doors.length; j++) {
      pairs.push({
        doorIdA: doors[i]!.id,
        doorIdB: doors[j]!.id,
        connected: predicate(doors[i]!, doors[j]!),
      });
    }
  }
  return pairs;
}
