import { getCatalogItem } from '../catalog/furnitureCatalog';
import {
  getOpeningHorizontalInterval,
  getWallFrame,
  wallLocalToWorld,
} from '../geometry/wallFrame';
import type { ProjectDocument, RoomOpening } from '../types/room';
import { DEFAULT_SPATIAL_CONFIG } from './config';
import {
  computeVerticalOverlap,
  pointToOBBDistance,
} from './obb';
import type {
  CirculationGridMetrics,
  ClearanceZoneSpec,
  OBB2D,
  SpatialAnalysisConfig,
} from './types';

const NEIGHBOR_OFFSETS: readonly [number, number, boolean][] = [
  [1, 0, false],
  [-1, 0, false],
  [0, 1, false],
  [0, -1, false],
  [1, 1, true],
  [-1, 1, true],
  [1, -1, true],
  [-1, -1, true],
];

/**
 * Deterministic 2D occupancy grid & per-doorway 8-connected BFS circulation analyzer.
 *
 * Explicit grid invariants & documented limitations:
 * - Grid resolution defaults to `cellSize = 0.10 m`; perimeter cells clamp strictly to
 *   `[0, width] x [0, length]` with exact clipped cell areas so estimated areas NEVER
 *   exceed true floor area (`width * length`).
 * - Solid floor occupancy uses union bitmask across non-rug obstacles (overlapping items are
 *   counted once).
 * - Walkable clearance uses cell-center distance to obstacle OBBs (`>= humanRadius = 0.22 m`,
 *   or `0.44 m` body envelope), subject to `±0.5 * cellSize` (`±0.05 m`) grid quantization.
 * - Independent per-door BFS traversal requires O(D * rows * cols) operations across D doors.
 * - Reconstructed paths are unweighted minimum-step 8-connected paths (`metricType: 'grid-minimum-step-path'`),
 *   strictly preventing diagonal corner cutting through occupied/unwalkable cells.
 */
export function analyzeRoomCirculation(
  project: ProjectDocument,
  obbMap: Map<string, OBB2D>,
  furnitureClearanceZones: ClearanceZoneSpec[],
  config: SpatialAnalysisConfig = DEFAULT_SPATIAL_CONFIG,
): CirculationGridMetrics {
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

  // Collect floor-occupying obstacles and head-height traversal barriers
  const floorObstacles: OBB2D[] = [];
  const traversalObstacles: OBB2D[] = [];

  for (const item of project.furniture) {
    const cat = getCatalogItem(item.catalogId);
    const obb = obbMap.get(item.id);
    if (!cat || !obb) continue;
    if (cat.isFloorCover || cat.placementType === 'opening' || cat.placementType === 'surface') {
      continue;
    }
    const touchesFloorZone = computeVerticalOverlap(obb.yRange, [0, 1.5]) > config.verticalOverlapTolerance;
    if (touchesFloorZone) {
      floorObstacles.push(obb);
    }
    const hitsHumanEnvelope =
      computeVerticalOverlap(obb.yRange, [0, config.humanHeightEnvelope]) >
      config.verticalOverlapTolerance;
    if (hitsHumanEnvelope) {
      traversalObstacles.push(obb);
    }
  }

  let occupiedFloorArea = 0;
  let walkableFloorArea = 0;

  for (let r = 0; r < rows; r++) {
    const z0 = r * s;
    const z1 = Math.min(length, (r + 1) * s);
    const dz = Math.max(0, z1 - z0);
    const cz = z0 + dz * 0.5;

    for (let c = 0; c < cols; c++) {
      const x0 = c * s;
      const x1 = Math.min(width, (c + 1) * s);
      const dx = Math.max(0, x1 - x0);
      const cx = x0 + dx * 0.5;
      const area = dx * dz;
      const idx = r * cols + c;

      cellCentersX[idx] = cx;
      cellCentersZ[idx] = cz;
      cellAreas[idx] = area;

      let occupied = false;
      for (const obs of floorObstacles) {
        if (pointToOBBDistance(cx, cz, obs) <= 1e-4) {
          occupied = true;
          break;
        }
      }
      if (occupied) {
        occupiedMask[idx] = 1;
        occupiedFloorArea += area;
      }

      // Check perimeter inset & OBB dilation for human body traversal envelope
      let walkable =
        cx >= rHuman - 1e-4 &&
        cx <= width - rHuman + 1e-4 &&
        cz >= rHuman - 1e-4 &&
        cz <= length - rHuman + 1e-4;

      if (walkable) {
        for (const obs of traversalObstacles) {
          if (pointToOBBDistance(cx, cz, obs) < rHuman - 1e-4) {
            walkable = false;
            break;
          }
        }
      }

      if (walkable) {
        walkableMask[idx] = 1;
        walkableFloorArea += area;
        cellStates[idx] = 1;
      }
    }
  }

  const occupiedFloorAreaEstimateM2 = Math.round(occupiedFloorArea * 1000) / 1000;
  const freeFloorAreaEstimateM2 = Math.max(
    0,
    Math.round((totalFloorAreaM2 - occupiedFloorAreaEstimateM2) * 1000) / 1000,
  );
  const walkableFloorAreaEstimateM2 = Math.round(walkableFloorArea * 1000) / 1000;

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
      disconnectedRegionCount: countWalkableComponents(rows, cols, walkableMask),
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

  // Independent per-doorway BFS: O(D * rows * cols)
  const queue = new Int32Array(count);
  const perDoorVisited = new Map<string, Uint8Array>();
  const perDoorParent = new Map<string, Int32Array>();
  const unionReachable = new Uint8Array(count);
  const allSeedsMask = new Uint8Array(count);
  const blockedDoorIds: string[] = [];
  const perDoorReachableCounts: Record<string, number> = {};

  for (const door of doors) {
    const visited = new Uint8Array(count);
    const parent = new Int32Array(count).fill(-1);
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

    if (seeds.length === 0) {
      blockedDoorIds.push(door.id);
      perDoorVisited.set(door.id, visited);
      perDoorParent.set(door.id, parent);
      perDoorReachableCounts[door.id] = 0;
      continue;
    }

    let head = 0;
    let tail = 0;
    for (const seedIdx of seeds) {
      if (!visited[seedIdx]) {
        visited[seedIdx] = 1;
        allSeedsMask[seedIdx] = 1;
        queue[tail++] = seedIdx;
      }
    }

    let reachedCount = 0;
    while (head < tail) {
      const cur = queue[head++]!;
      reachedCount++;
      unionReachable[cur] = 1;
      const cr = Math.floor(cur / cols);
      const cc = cur % cols;

      for (const [dc, dr, diag] of NEIGHBOR_OFFSETS) {
        const nc = cc + dc;
        const nr = cr + dr;
        if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
        const nIdx = nr * cols + nc;
        if (visited[nIdx] || !walkableMask[nIdx]) continue;
        // Strict anti-corner-cutting check for diagonal steps
        if (diag) {
          if (!walkableMask[cr * cols + nc] || !walkableMask[nr * cols + cc]) {
            continue;
          }
        }
        visited[nIdx] = 1;
        parent[nIdx] = cur;
        queue[tail++] = nIdx;
      }
    }

    perDoorVisited.set(door.id, visited);
    perDoorParent.set(door.id, parent);
    perDoorReachableCounts[door.id] = reachedCount;
  }

  let accessibleArea = 0;
  for (let i = 0; i < count; i++) {
    if (allSeedsMask[i]) {
      cellStates[i] = 3;
      accessibleArea += cellAreas[i]!;
    } else if (unionReachable[i]) {
      cellStates[i] = 2;
      accessibleArea += cellAreas[i]!;
    }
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

  // Multi-door connectivity: door A & door B connected iff some seed of door B is visited by door A
  const doorSeedSets = new Map<string, number[]>();
  for (const door of doors) {
    doorSeedSets.set(
      door.id,
      extractDoorThroatSeeds({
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
      }),
    );
  }

  const doorConnectivity = computeDoorPairs(doors, (dA, dB) => {
    const visA = perDoorVisited.get(dA.id);
    const seedsB = doorSeedSets.get(dB.id) ?? [];
    if (!visA || seedsB.length === 0) return false;
    return seedsB.some((sIdx) => visA[sIdx] === 1);
  });

  // Reachability of furniture clearance zones + minimum-step paths
  const reachableFurnitureZoneIds: string[] = [];
  const unreachableFurnitureZoneIds: string[] = [];
  const sampledPaths: CirculationGridMetrics['sampledPaths'] = [];

  for (const zone of furnitureClearanceZones) {
    let bestDoorId: string | null = null;
    let bestCellIdx = -1;
    let bestStepCount = Infinity;

    for (let i = 0; i < count; i++) {
      if (!unionReachable[i]) continue;
      if (pointToOBBDistance(cellCentersX[i]!, cellCentersZ[i]!, zone.obb) <= 0.05) {
        // Pick minimum-step path across valid doors
        for (const door of doors) {
          const vis = perDoorVisited.get(door.id);
          const par = perDoorParent.get(door.id);
          if (!vis || !par || !vis[i]) continue;
          let steps = 0;
          let cur = i;
          while (cur !== -1 && steps < count) {
            cur = par[cur]!;
            steps++;
          }
          if (steps < bestStepCount) {
            bestStepCount = steps;
            bestCellIdx = i;
            bestDoorId = door.id;
          }
        }
      }
    }

    if (bestDoorId && bestCellIdx !== -1) {
      reachableFurnitureZoneIds.push(zone.id);
      const par = perDoorParent.get(bestDoorId)!;
      const revPoints: [number, number][] = [];
      let cur = bestCellIdx;
      let guard = 0;
      while (cur !== -1 && guard < count) {
        revPoints.push([cellCentersX[cur]!, cellCentersZ[cur]!]);
        cur = par[cur]!;
        guard++;
      }
      revPoints.reverse();
      sampledPaths.push({
        targetZoneId: zone.id,
        targetLabel: `${zone.sourceLabel} (${zone.zoneType})`,
        doorId: bestDoorId,
        stepCount: Math.max(0, revPoints.length - 1),
        metricType: 'grid-minimum-step-path',
        points: revPoints,
      });
    } else {
      unreachableFurnitureZoneIds.push(zone.id);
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
    disconnectedRegionCount: countWalkableComponents(rows, cols, walkableMask),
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

  // Scan doorway threshold throat band (w in [0 .. 0.36 m]) and verify obstacle clearance AND
  // immediate step into interior walkableMask without jumping over obstacles!
  const throatMinPt = wallLocalToWorld(frame, uMin, 0, 0);
  const throatMaxPt = wallLocalToWorld(frame, uMax, 0, 0.36);
  const boxMinX = Math.max(0, Math.min(throatMinPt[0], throatMaxPt[0]) - 0.15);
  const boxMaxX = Math.min(dimensions.width, Math.max(throatMinPt[0], throatMaxPt[0]) + 0.15);
  const boxMinZ = Math.max(0, Math.min(throatMinPt[2], throatMaxPt[2]) - 0.15);
  const boxMaxZ = Math.min(dimensions.length, Math.max(throatMinPt[2], throatMaxPt[2]) + 0.15);

  const cStart = Math.max(0, Math.floor(boxMinX / (dimensions.width / cols)) - 1);
  const cEnd = Math.min(cols - 1, Math.ceil(boxMaxX / (dimensions.width / cols)) + 1);
  const rStart = Math.max(0, Math.floor(boxMinZ / (dimensions.length / rows)) - 1);
  const rEnd = Math.min(rows - 1, Math.ceil(boxMaxZ / (dimensions.length / rows)) + 1);

  const seeds: number[] = [];
  for (let r = rStart; r <= rEnd; r++) {
    for (let c = cStart; c <= cEnd; c++) {
      const idx = r * cols + c;
      if (!walkableMask[idx]) continue;

      const cx = cellCentersX[idx]!;
      const cz = cellCentersZ[idx]!;
      const dx = cx - frame.origin[0];
      const dz = cz - frame.origin[2];
      const u = dx * frame.tangent[0] + dz * frame.tangent[2];
      const w = dx * frame.inwardNormal[0] + dz * frame.inwardNormal[2];

      if (u < uMin || u > uMax || w < 0 || w > 0.36) continue;

      // Verify straight physical throat entry from w = 0.05m to (cx, cz) has zero obstacles inside humanRadius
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

function countWalkableComponents(rows: number, cols: number, walkableMask: Uint8Array): number {
  const count = rows * cols;
  const visited = new Uint8Array(count);
  const queue = new Int32Array(count);
  let components = 0;

  for (let i = 0; i < count; i++) {
    if (!walkableMask[i] || visited[i]) continue;
    components++;
    let head = 0;
    let tail = 0;
    visited[i] = 1;
    queue[tail++] = i;

    while (head < tail) {
      const cur = queue[head++]!;
      const cr = Math.floor(cur / cols);
      const cc = cur % cols;
      for (const [dc, dr, diag] of NEIGHBOR_OFFSETS) {
        const nc = cc + dc;
        const nr = cr + dr;
        if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
        const nIdx = nr * cols + nc;
        if (visited[nIdx] || !walkableMask[nIdx]) continue;
        if (diag && (!walkableMask[cr * cols + nc] || !walkableMask[nr * cols + cc])) continue;
        visited[nIdx] = 1;
        queue[tail++] = nIdx;
      }
    }
  }

  return components;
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
