import { getCatalogItem } from '../catalog/furnitureCatalog';
import { getOpeningWorldCenter } from '../geometry/wallFrame';
import { localDirectionToWorld } from '../spatial/obb';
import type {
  ClearanceZoneSpec,
  OBB2D,
  SpatialAnalysisReport,
  WindowAnalysisDetail,
} from '../spatial/types';
import type { FurnitureInstance, ProjectDocument } from '../types/room';
import type {
  OptimizationPreferences,
  OptimizationWeights,
  UtilityEvaluation,
  UtilitySubScores,
} from './types';

function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

function round4(v: number): number {
  return Math.round(v * 10000) / 10000;
}

/** Minimum equivalent yaw difference in radians over [0, PI]. */
export function wrappedAngularDifferenceRad(a: number, b: number): number {
  return Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
}

/** Normalizes non-negative weights strictly over available objectives. */
export function validateAndNormalizeWeights(
  weights: OptimizationWeights,
  availability: {
    ergonomics: boolean;
    spaceUtilization: boolean;
    circulation: boolean;
    daylightProximity: boolean;
    userPreferences: boolean;
  },
): { valid: boolean; effective: OptimizationWeights; coverageWeight: number } {
  const keys: (keyof OptimizationWeights)[] = [
    'ergonomics',
    'spaceUtilization',
    'circulation',
    'daylightProximity',
    'userPreferences',
  ];

  for (const k of keys) {
    if (!Number.isFinite(weights[k]) || weights[k] < 0) {
      return {
        valid: false,
        effective: { ...weights },
        coverageWeight: 0,
      };
    }
  }

  let activeSum = 0;
  for (const k of keys) {
    if (availability[k]) activeSum += weights[k];
  }

  if (activeSum <= 1e-9) {
    return {
      valid: false,
      effective: {
        ergonomics: 0,
        spaceUtilization: 0,
        circulation: 0,
        daylightProximity: 0,
        userPreferences: 0,
      },
      coverageWeight: 0,
    };
  }

  return {
    valid: true,
    coverageWeight: round4(activeSum),
    effective: {
      ergonomics: availability.ergonomics ? round4(weights.ergonomics / activeSum) : 0,
      spaceUtilization: availability.spaceUtilization
        ? round4(weights.spaceUtilization / activeSum)
        : 0,
      circulation: availability.circulation ? round4(weights.circulation / activeSum) : 0,
      daylightProximity: availability.daylightProximity
        ? round4(weights.daylightProximity / activeSum)
        : 0,
      userPreferences: availability.userPreferences
        ? round4(weights.userPreferences / activeSum)
        : 0,
    },
  };
}

/**
 * Computes functional pairing quality strictly when paired catalog furniture roles coexist:
 * - `bedside_table` positioned near `queen_bed` headboard corners (<= 0.90 m)
 * - `study_chair` aligned near `study_desk` front kneehole facing the desk
 */
function computeFunctionalPairingScore(
  project: ProjectDocument,
  obbMap?: Map<string, OBB2D>,
): number | null {
  const beds = project.furniture.filter((f) => f.catalogId === 'queen_bed');
  const nightstands = project.furniture.filter((f) => f.catalogId === 'bedside_table');
  const desks = project.furniture.filter((f) => f.catalogId === 'study_desk');
  const chairs = project.furniture.filter((f) => f.catalogId === 'study_chair');

  const pairScores: number[] = [];

  if (beds.length > 0 && nightstands.length > 0) {
    for (const ns of nightstands) {
      let best = 0;
      for (const bed of beds) {
        const d = Math.hypot(ns.position[0] - bed.position[0], ns.position[2] - bed.position[2]);
        // Ideal center-to-center distance beside queen bed is ~1.15..1.55 m
        const distExcess = Math.max(0, Math.abs(d - 1.4) - 0.35);
        const s = Math.exp(-distExcess / 1.1);
        if (s > best) best = s;
      }
      pairScores.push(best);
    }
  }

  if (desks.length > 0 && chairs.length > 0) {
    for (const chair of chairs) {
      let best = 0;
      for (const desk of desks) {
        const deskFront = localDirectionToWorld([0, -1], desk.rotationY);
        const chairFront = localDirectionToWorld([0, 1], chair.rotationY);
        const d = Math.hypot(
          chair.position[0] - (desk.position[0] + deskFront[0] * 0.55),
          chair.position[2] - (desk.position[2] + deskFront[1] * 0.55),
        );
        const distScore = Math.exp(-Math.max(0, d - 0.15) / 0.85);
        // Chair front (+Z) should face opposite desk front (-deskFront)
        const alignDot = -(chairFront[0] * deskFront[0] + chairFront[1] * deskFront[1]);
        const alignScore = 0.5 + 0.5 * clamp01((alignDot + 1) * 0.5);
        const s = distScore * alignScore;
        if (s > best) best = s;
      }
      pairScores.push(best);
    }
  }

  void obbMap;
  if (pairScores.length === 0) return null;
  return round4(pairScores.reduce((a, b) => a + b, 0) / pairScores.length);
}

/**
 * Evaluates wall-alignment harmony strictly for wall-oriented furniture roles
 * (`bed`, `wardrobe`, `desk`), never penalizing freestanding seating or decor.
 */
function computeWallAlignmentHarmony(project: ProjectDocument): number | null {
  const { width, length } = project.dimensions;
  const wallRoles: number[] = [];

  for (const item of project.furniture) {
    const cat = getCatalogItem(item.catalogId);
    if (!cat || cat.placementType !== 'floor') continue;
    if (
      cat.accessProfile !== 'bed' &&
      cat.accessProfile !== 'wardrobe' &&
      cat.accessProfile !== 'desk'
    ) {
      continue;
    }

    // Determine local outward front -> back unit vector points toward wall behind item
    const front = cat.localFront ?? [0, 1];
    const worldFront = localDirectionToWorld(front, item.rotationY);
    const backX = -worldFront[0];
    const backZ = -worldFront[1];

    // Wall candidate normals pointing inward: W(+1,0), E(-1,0), S(0,+1), N(0,-1)
    // Back of item aligns best with wall whose outward normal matches (backX, backZ)
    const wallCandidates: { dist: number; align: number }[] = [
      { dist: item.position[0], align: -backX }, // West wall (X=0, outward=-X)
      { dist: width - item.position[0], align: backX }, // East wall (X=W, outward=+X)
      { dist: item.position[2], align: -backZ }, // South wall (Z=0, outward=-Z)
      { dist: length - item.position[2], align: backZ }, // North wall (Z=L, outward=+Z)
    ];

    const halfDepth = (cat.dimensions.depth * item.scale[2]) * 0.5;
    let bestWallScore = 0;
    for (const wc of wallCandidates) {
      if (wc.align <= 0.25) continue;
      const gap = Math.max(0, wc.dist - halfDepth);
      const distFactor = Math.exp(-Math.max(0, gap - 0.12) / 0.65);
      const score = clamp01(wc.align) * distFactor;
      if (score > bestWallScore) bestWallScore = score;
    }
    wallRoles.push(bestWallScore);
  }

  if (wallRoles.length === 0) return null;
  return round4(wallRoles.reduce((a, b) => a + b, 0) / wallRoles.length);
}

/**
 * Computes largest 4-connected walkable region area ratio normalized to [0, 1]
 * against total room area so S rewards contiguous usable open floor, never furniture packing.
 */
function computeLargestWalkableComponentRatio(report: SpatialAnalysisReport): number {
  const { cellStates, rows, cols, cellSize, totalFloorAreaM2 } = report.circulation;
  const count = rows * cols;
  if (count === 0 || totalFloorAreaM2 <= 0) return 0;

  const visited = new Uint8Array(count);
  const queue = new Int32Array(count);
  let maxCells = 0;
  const offsets: readonly [number, number][] = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  for (let i = 0; i < count; i++) {
    if (cellStates[i] === 0 || visited[i]) continue;
    let head = 0;
    let tail = 0;
    visited[i] = 1;
    queue[tail++] = i;
    while (head < tail) {
      const cur = queue[head++]!;
      const cr = (cur / cols) | 0;
      const cc = cur - cr * cols;
      for (let k = 0; k < 4; k++) {
        const [dc, dr] = offsets[k]!;
        const nc = cc + dc;
        const nr = cr + dr;
        if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
        const nIdx = nr * cols + nc;
        if (visited[nIdx] || cellStates[nIdx] === 0) continue;
        visited[nIdx] = 1;
        queue[tail++] = nIdx;
      }
    }
    if (tail > maxCells) maxCells = tail;
  }

  const maxArea = maxCells * cellSize * cellSize;
  return clamp01(maxArea / totalFloorAreaM2);
}

/**
 * Computes normalized geometric window-proximity heuristic L in [0, 1]
 * (or null if no windows or target living/work furniture exist). Never claims physical lux.
 */
function computeDaylightObjective(
  project: ProjectDocument,
  windowDetails: WindowAnalysisDetail[],
  prioritizeWindowWorkspace: boolean,
): number | null {
  const windows = project.openings.filter((o) => o.kind === 'window');
  if (windows.length === 0) return null;

  const targets = project.furniture.filter((f) => {
    const cat = getCatalogItem(f.catalogId);
    return (
      cat?.id === 'study_desk' || cat?.id === 'accent_armchair' || cat?.id === 'queen_bed'
    );
  });
  if (targets.length === 0) return null;

  let weightedSum = 0;
  let weightTotal = 0;
  for (const item of targets) {
    const roleWeight = prioritizeWindowWorkspace && item.catalogId === 'study_desk' ? 1.8 : 1.0;
    let bestScore = 0;
    for (const win of windows) {
      const wc = getOpeningWorldCenter(win, project.dimensions);
      const dist = Math.hypot(item.position[0] - wc[0], item.position[2] - wc[2]);
      const det = windowDetails.find((w) => w.openingId === win.id);
      const obsPenalty = 1 - (det?.physicalObstructionRatio ?? 0) * 0.85;
      const prox = 1 / (1 + (dist / 2.2) * (dist / 2.2));
      const val = prox * obsPenalty;
      if (val > bestScore) bestScore = val;
    }
    weightedSum += roleWeight * bestScore;
    weightTotal += roleWeight;
  }

  return weightTotal > 0 ? round4(clamp01(weightedSum / weightTotal)) : null;
}

/**
 * Computes P in [0, 1] over movable root floor furniture only (avoiding double counting children),
 * combining displacement stability with window-desk preference when configured.
 */
function computeUserPreferenceObjective(
  baseline: ProjectDocument,
  candidate: ProjectDocument,
  movableRootIds: Set<string>,
  preferences: OptimizationPreferences,
): number {
  const baseById = new Map<string, FurnitureInstance>();
  for (const f of baseline.furniture) baseById.set(f.id, f);

  let deltaSum = 0;
  let count = 0;
  const tau = Math.max(0.25, preferences.displacementToleranceMeters);

  for (const item of candidate.furniture) {
    if (!movableRootIds.has(item.id)) continue;
    const base = baseById.get(item.id);
    if (!base) continue;
    const dist = Math.hypot(item.position[0] - base.position[0], item.position[2] - base.position[2]);
    const ang = wrappedAngularDifferenceRad(item.rotationY, base.rotationY);
    deltaSum += dist / tau + 0.35 * (ang / Math.PI);
    count++;
  }

  const stability = count > 0 ? Math.exp(-(deltaSum / count)) : 1;

  if (!preferences.prioritizeWindowWorkspace) {
    return round4(clamp01(stability));
  }

  const windows = candidate.openings.filter((o) => o.kind === 'window');
  const desks = candidate.furniture.filter((f) => f.catalogId === 'study_desk');
  if (windows.length === 0 || desks.length === 0) {
    return round4(clamp01(stability));
  }

  let deskWinBest = 0;
  for (const desk of desks) {
    for (const win of windows) {
      const wc = getOpeningWorldCenter(win, candidate.dimensions);
      const d = Math.hypot(desk.position[0] - wc[0], desk.position[2] - wc[2]);
      const score = Math.exp(-Math.max(0, d - 0.5) / 1.5);
      if (score > deskWinBest) deskWinBest = score;
    }
  }

  return round4(clamp01(0.55 * stability + 0.45 * deskWinBest));
}

/**
 * Authoritative Stage 6 full multi-objective utility evaluation:
 * U = sum(w_k * U_k) / sum(w_k) over available normalized objectives [0, 1].
 */
export function evaluateFullMultiObjectiveUtility(params: {
  baselineProject: ProjectDocument;
  candidateProject: ProjectDocument;
  report: SpatialAnalysisReport;
  movableRootIds: Set<string>;
  preferences: OptimizationPreferences;
}): UtilityEvaluation {
  const { baselineProject, candidateProject, report, movableRootIds, preferences } = params;

  // E: Ergonomic accessibility (directional clearance attainment + functional pairing, no collision double-counting)
  const accessZones = report.clearanceZones.filter((z) => z.zoneType !== 'window-access');
  const zoneAttainment =
    accessZones.length > 0
      ? accessZones.reduce(
          (sum, z) => sum + clamp01(z.actualClearance / Math.max(0.05, z.requiredDepth)),
          0,
        ) / accessZones.length
      : 1;
  const pairing = computeFunctionalPairingScore(candidateProject);
  const ergonomics = round4(
    pairing !== null ? clamp01(0.78 * zoneAttainment + 0.22 * pairing) : clamp01(zoneAttainment),
  );

  // S: Space utilization (contiguous open walkable ratio + wall alignment harmony on wall roles)
  const openRatio = computeLargestWalkableComponentRatio(report);
  const wallHarmony = computeWallAlignmentHarmony(candidateProject);
  const spaceUtilization = round4(
    wallHarmony !== null ? clamp01(0.6 * openRatio + 0.4 * wallHarmony) : clamp01(openRatio),
  );

  // C: Circulation quality (null when no doorway / unavailable; uses path efficiency strictly when paths computed)
  let circulation: number | null = null;
  if (report.circulation.available && report.circulation.accessibleWalkableRatio !== null) {
    const acc = clamp01(report.circulation.accessibleWalkableRatio);
    const doorPairs = report.circulation.doorConnectivity;
    const doorConnect =
      doorPairs.length > 0
        ? doorPairs.filter((p) => p.connected).length / doorPairs.length
        : 1;
    const totalZones =
      report.circulation.reachableFurnitureZoneIds.length +
      report.circulation.unreachableFurnitureZoneIds.length;
    const zoneReach =
      totalZones > 0 ? report.circulation.reachableFurnitureZoneIds.length / totalZones : 1;

    const paths = report.circulation.sampledPaths;
    let pathEfficiency: number | null = null;
    if (paths.length > 0) {
      let effSum = 0;
      let effCount = 0;
      for (const sp of paths) {
        if (sp.points.length < 2) continue;
        const p0 = sp.points[0]!;
        const p1 = sp.points[sp.points.length - 1]!;
        const euclid = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
        const pathLen = Math.max(0.1, sp.stepCount * report.circulation.cellSize);
        if (euclid > 0.2) {
          effSum += clamp01(euclid / pathLen);
          effCount++;
        }
      }
      if (effCount > 0) {
        pathEfficiency = effSum / effCount;
      }
    }

    circulation = round4(
      pathEfficiency !== null
        ? clamp01(0.45 * acc + 0.25 * doorConnect + 0.2 * zoneReach + 0.1 * pathEfficiency)
        : clamp01(0.5 * acc + 0.28 * doorConnect + 0.22 * zoneReach),
    );
  }

  // L: Daylight proximity heuristic
  const daylightProximity = computeDaylightObjective(
    candidateProject,
    report.windows,
    preferences.prioritizeWindowWorkspace,
  );

  // P: User preferences
  const userPreferences = computeUserPreferenceObjective(
    baselineProject,
    candidateProject,
    movableRootIds,
    preferences,
  );

  const subScores: UtilitySubScores = {
    ergonomics,
    spaceUtilization,
    circulation,
    daylightProximity,
    userPreferences,
  };

  const unavailableObjectives: (keyof UtilitySubScores)[] = [];
  if (circulation === null) unavailableObjectives.push('circulation');
  if (daylightProximity === null) unavailableObjectives.push('daylightProximity');

  const norm = validateAndNormalizeWeights(preferences.weights, {
    ergonomics: true,
    spaceUtilization: true,
    circulation: circulation !== null,
    daylightProximity: daylightProximity !== null,
    userPreferences: true,
  });

  const compositeUtility = norm.valid
    ? round4(
        norm.effective.ergonomics * ergonomics +
          norm.effective.spaceUtilization * spaceUtilization +
          norm.effective.circulation * (circulation ?? 0) +
          norm.effective.daylightProximity * (daylightProximity ?? 0) +
          norm.effective.userPreferences * userPreferences,
      )
    : 0;

  return {
    compositeUtility,
    subScores,
    effectiveWeights: norm.effective,
    availableCoverageWeight: norm.coverageWeight,
    unavailableObjectives,
  };
}

/**
 * Fast Stage 4 proxy utility (zero BFS/grid allocation) used during simulated annealing inner loop.
 */
export function evaluateFastProxyUtility(params: {
  baselineProject: ProjectDocument;
  candidateProject: ProjectDocument;
  furnitureZones: ClearanceZoneSpec[];
  doorwayZones: ClearanceZoneSpec[];
  windowDetails: WindowAnalysisDetail[];
  movableRootIds: Set<string>;
  preferences: OptimizationPreferences;
}): number {
  const {
    baselineProject,
    candidateProject,
    furnitureZones,
    doorwayZones,
    windowDetails,
    movableRootIds,
    preferences,
  } = params;

  const accessZones = [...furnitureZones, ...doorwayZones];
  const zoneAttainment =
    accessZones.length > 0
      ? accessZones.reduce(
          (sum, z) => sum + clamp01(z.actualClearance / Math.max(0.05, z.requiredDepth)),
          0,
        ) / accessZones.length
      : 1;
  const pairing = computeFunctionalPairingScore(candidateProject);
  const eProxy = pairing !== null ? 0.78 * zoneAttainment + 0.22 * pairing : zoneAttainment;

  const wallHarmony = computeWallAlignmentHarmony(candidateProject);
  const sProxy = wallHarmony ?? 0.7;

  const lProxy = computeDaylightObjective(
    candidateProject,
    windowDetails,
    preferences.prioritizeWindowWorkspace,
  );
  const pProxy = computeUserPreferenceObjective(
    baselineProject,
    candidateProject,
    movableRootIds,
    preferences,
  );

  const norm = validateAndNormalizeWeights(preferences.weights, {
    ergonomics: true,
    spaceUtilization: true,
    circulation: false,
    daylightProximity: lProxy !== null,
    userPreferences: true,
  });

  if (!norm.valid) return 0;
  return round4(
    norm.effective.ergonomics * eProxy +
      norm.effective.spaceUtilization * sProxy +
      norm.effective.daylightProximity * (lProxy ?? 0) +
      norm.effective.userPreferences * pProxy,
  );
}
