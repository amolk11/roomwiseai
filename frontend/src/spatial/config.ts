import type { SpatialAnalysisConfig } from './types';

/**
 * Default deterministic configuration for RoomWise AI v0.4.0 spatial analysis.
 * All clearance depths and ergonomic weights are documented design heuristics,
 * NOT certified architectural or accessibility building-code standards.
 */
export const DEFAULT_SPATIAL_CONFIG: SpatialAnalysisConfig = {
  horizontalTolerance: 1e-4, // 0.1 mm SAT contact boundary tolerance
  verticalOverlapTolerance: 2e-3, // 2 mm threshold catches real slab overlaps while ignoring 1 mm resting contact
  gridCellSize: 0.1, // 10 cm occupancy grid cell resolution
  humanRadius: 0.22, // 0.44 m nominal body clearance envelope diameter
  humanHeightEnvelope: 1.9, // overhead obstacles >= 1.90 m above floor do not block walking
  curtainDepthIgnoreThreshold: 0.04, // thin pleated drape hem contact <= 4 cm does not hard-block solid furniture
  deskChairMinUndersideMargin: 0.04, // require at least 4 cm thigh clearance above seat surface
  deskChairMaxInsertionDepth: 0.36, // max horizontal seat overlap under desk front edge (m)
  clearances: {
    bedSide: 0.55,
    bedFoot: 0.6,
    wardrobeFront: 0.75,
    deskSeat: 0.8,
    chairEgress: 0.4,
    armchairFront: 0.45,
    doorApproach: 0.9,
    windowAccess: 0.65,
  },
  weights: {
    physicalClearance: 0.35,
    functionalAccess: 0.3,
    circulation: 0.25,
    daylightProximity: 0.1,
  },
};
