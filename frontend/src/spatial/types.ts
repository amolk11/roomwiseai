export type SpatialSeverity = 'error' | 'warning' | 'info';

export type ViolationCategory =
  | 'boundary'
  | 'collision'
  | 'doorway'
  | 'window'
  | 'clearance'
  | 'circulation'
  | 'attachment';

export type CollisionClassification =
  | 'hard-penetration'
  | 'allowed-rug-layer'
  | 'allowed-support-pair'
  | 'allowed-desk-chair-nesting'
  | 'soft-drape-contact'
  | 'vertical-clearance'
  | 'exact-contact'
  | 'disjoint';

export type ClearanceZoneType =
  | 'bed-left'
  | 'bed-right'
  | 'bed-foot'
  | 'wardrobe-front'
  | 'desk-seat'
  | 'chair-egress'
  | 'armchair-front'
  | 'door-approach'
  | 'window-access';

export interface WorldBounds2D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface OBB2D {
  center: [number, number]; // [x, z] meters
  axes: [[number, number], [number, number]]; // unit u0 (local +X), u1 (local +Z)
  halfExtents: [number, number]; // [halfWidth, halfDepth] meters
  corners: [number, number][]; // 4 CCW corners [x, z]
  bounds: WorldBounds2D;
  yRange: [number, number]; // [yMin, yMax] meters
}

export interface SATResult {
  intersects: boolean;
  exactContact: boolean;
  classification: 'penetration' | 'exact-contact' | 'separated';
  penetrationDepth: number; // > 0 when intersects, 0 otherwise
  separatingGap: number; // max normalized-axis separating projection (> 0 when separated, NOT claimed as exact Euclidean distance)
  mtvAxis: [number, number]; // deterministic unit normal pointing from A toward B
  separatingAxisIndex: number; // 0..1 from A, 2..3 from B
}

export interface CollisionPairResult {
  pairKey: string; // sorted `${minId}::${maxId}` for stable deterministic comparison
  idA: string;
  idB: string;
  classification: CollisionClassification;
  blocking: boolean;
  penetrationDepth: number; // meters
  verticalOverlap: number; // meters
  mtvAxis: [number, number];
  detail: string;
}

export interface ClearanceZoneSpec {
  id: string;
  sourceKind: 'furniture' | 'opening';
  sourceId: string;
  sourceLabel: string;
  zoneType: ClearanceZoneType;
  outwardDirection: [number, number]; // unit world XZ direction outward from anchor face
  requiredDepth: number; // configured heuristic depth (m)
  actualClearance: number; // directional unobstructed depth measured along outwardDirection (m), clipped to room bounds
  clippedByBoundary: boolean;
  satisfied: boolean;
  obb: OBB2D;
  blockingIds: string[];
  note?: string;
}

export interface WindowAnalysisDetail {
  openingId: string;
  label: string;
  wall: string;
  physicalObstructionRatio: number; // 0..1 horizontally covered above sillHeight
  physicallyObstructed: boolean;
  floorApproachDepth: number; // m unobstructed at floor before obstacle (e.g. desk)
  floorAccessObstructed: boolean;
  obstructingFurnitureIds: string[];
}

export interface DoorwayAnalysisDetail {
  openingId: string;
  label: string;
  wall: string;
  doorWidth: number;
  passesHumanEnvelopeWidth: boolean; // doorWidth >= humanDiameter
  throatTraversable: boolean;
  approachObstructionIds: string[];
  approachClearDepth: number; // m along inward normal
  status: 'clear' | 'partial-obstruction' | 'blocked';
}

export interface CirculationGridMetrics {
  available: boolean; // false when 0 doorways exist or 0 walkable area
  unavailableReason?: string;
  cellSize: number;
  rows: number;
  cols: number;
  humanRadius: number;
  humanDiameter: number;
  humanHeightEnvelope: number;
  totalFloorAreaM2: number; // width * length (exact)
  occupiedFloorAreaEstimateM2: number; // clipped grid union area of solid floor obstacles
  freeFloorAreaEstimateM2: number; // total - occupied estimate
  walkableFloorAreaEstimateM2: number; // cells passable under humanRadius clearance
  accessibleFloorAreaEstimateM2: number; // walkable cells reachable from >= 1 doorway throat
  accessibleWalkableRatio: number | null; // accessible / walkable
  accessibleFreeFloorRatio: number | null; // accessible / free
  blockedDoorIds: string[];
  disconnectedRegionCount: number;
  doorConnectivity: { doorIdA: string; doorIdB: string; connected: boolean }[];
  reachableFurnitureZoneIds: string[];
  unreachableFurnitureZoneIds: string[];
  perDoorReachableCounts: Record<string, number>;
  /** 0 = blocked/occupied, 1 = walkable-unreachable, 2 = doorway-reachable, 3 = doorway seed */
  cellStates: Uint8Array;
  cellCentersX: Float32Array;
  cellCentersZ: Float32Array;
  sampledPaths: {
    targetZoneId: string;
    targetLabel: string;
    doorId: string;
    stepCount: number;
    metricType: 'grid-minimum-step-path';
    points: [number, number][];
  }[];
}

export interface SpatialViolation {
  id: string;
  code:
    | 'ROOM_BOUNDARY_EXCEEDED'
    | 'BROKEN_ATTACHMENT'
    | 'SOLID_COLLISION'
    | 'DESK_PEDESTAL_COLLISION'
    | 'SURFACE_COLLISION'
    | 'DOOR_NARROW_PASSAGE'
    | 'DOOR_BLOCKED'
    | 'DOOR_PARTIAL_APPROACH'
    | 'WINDOW_PHYSICALLY_OBSTRUCTED'
    | 'WINDOW_FLOOR_APPROACH_RESTRICTED'
    | 'CLEARANCE_SHORTFALL'
    | 'DISCONNECTED_DOORWAYS'
    | 'UNREACHABLE_FURNITURE'
    | 'NO_DOORWAY_CIRCULATION'
    | 'ZERO_WALKABLE_FLOOR';
  category: ViolationCategory;
  severity: SpatialSeverity;
  blocking: boolean;
  furnitureIds: string[];
  openingIds: string[];
  requiredValue?: number;
  actualValue?: number;
  measurementUnit?: 'm' | 'ratio' | 'count';
  title: string;
  explanation: string;
  suggestedAction: string;
  overlayZones: OBB2D[];
  focusPoint: [number, number, number];
}

export interface ErgonomicSubScores {
  physicalClearance: number; // [0..1]
  functionalAccess: number | null; // [0..1], null if 0 applicable access zones
  circulation: number | null; // [0..1], null if 0 doorways or 0 walkable floor
  daylightProximityHeuristic: number | null; // [0..1], clearly NOT physical lux
}

export interface ErgonomicScorecard {
  overallScore: number | null; // [0..100] weighted normalized score
  isPartialScore: boolean;
  availableCoverageWeight: number; // sum of active weights prior to renormalization [0..1]
  physicallyFeasible: boolean; // true iff 0 hard blocking violations
  subScores: ErgonomicSubScores;
  weights: {
    physicalClearance: number;
    functionalAccess: number;
    circulation: number;
    daylightProximity: number;
  };
  notes: string[];
}

export interface SpatialAnalysisReport {
  revisionKey: string;
  boundingBoxMode: 'simplified-obb-2d-plus-y';
  physicallyFeasible: boolean;
  collisions: CollisionPairResult[];
  clearanceZones: ClearanceZoneSpec[];
  doorways: DoorwayAnalysisDetail[];
  windows: WindowAnalysisDetail[];
  circulation: CirculationGridMetrics;
  violations: SpatialViolation[];
  ergonomics: ErgonomicScorecard;
  summary: {
    hardErrorCount: number;
    warningCount: number;
    infoCount: number;
    blockingCollisionCount: number;
    blockedDoorCount: number;
    legacyOverlapPairKeys: string[];
  };
}

export interface SpatialAnalysisConfig {
  horizontalTolerance: number; // 1e-4 m
  verticalOverlapTolerance: number; // 2e-3 m
  gridCellSize: number; // 0.10 m
  humanRadius: number; // 0.22 m (0.44 m nominal passage diameter)
  humanHeightEnvelope: number; // 1.90 m
  curtainDepthIgnoreThreshold: number; // <= 0.04 m minor hem brush treated non-blocking
  deskChairMinUndersideMargin: number; // 0.05 m above chair seatHeight
  deskChairMaxInsertionDepth: number; // 0.35 m under desk front edge
  clearances: {
    bedSide: number; // 0.55 m
    bedFoot: number; // 0.60 m
    wardrobeFront: number; // 0.75 m
    deskSeat: number; // 0.80 m
    chairEgress: number; // 0.40 m
    armchairFront: number; // 0.45 m
    doorApproach: number; // 0.90 m
    windowAccess: number; // 0.65 m
  };
  weights: {
    physicalClearance: number;
    functionalAccess: number;
    circulation: number;
    daylightProximity: number;
  };
}

export interface DragPreviewSpatialResult {
  valid: boolean;
  blocking: boolean;
  improvingLegacyOverlap: boolean;
  message: string | null;
  collidingIds: string[];
  doorConflictIds: string[];
  warningZoneIds: string[];
  itemOBB: OBB2D;
}
