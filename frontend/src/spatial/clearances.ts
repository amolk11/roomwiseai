import { getCatalogItem, getEffectiveDimensions } from '../catalog/furnitureCatalog';
import {
  getOpeningHorizontalInterval,
  getWallFrame,
  wallLocalToWorld,
} from '../geometry/wallFrame';
import type {
  FurnitureInstance,
  ProjectDocument,
  RoomDimensions,
  RoomOpening,
} from '../types/room';
import { DEFAULT_SPATIAL_CONFIG } from './config';
import {
  buildOBB2D,
  computeVerticalOverlap,
  getOpeningAccessOBB,
  localDirectionToWorld,
  localToWorldPointSafe,
  measureDirectionalClearanceDepth,
} from './obbHelper';
import { testOBBSAT } from './sat';
import type {
  ClearanceZoneSpec,
  ClearanceZoneType,
  DoorwayAnalysisDetail,
  OBB2D,
  SpatialAnalysisConfig,
  WindowAnalysisDetail,
} from './types';

function makeSolidObstacleMap(
  furniture: FurnitureInstance[],
  obbMap: Map<string, OBB2D>,
): { id: string; instance: FurnitureInstance; obb: OBB2D; placementType: string }[] {
  const list: { id: string; instance: FurnitureInstance; obb: OBB2D; placementType: string }[] = [];
  for (const item of furniture) {
    const cat = getCatalogItem(item.catalogId);
    const obb = obbMap.get(item.id);
    if (!cat || !obb) continue;
    // Rugs and curtains do not form rigid floor-circulation barriers
    if (cat.isFloorCover || cat.placementType === 'opening' || cat.placementType === 'surface') {
      continue;
    }
    list.push({ id: item.id, instance: item, obb, placementType: cat.placementType });
  }
  return list;
}

function buildDirectionalZoneForItem(params: {
  item: FurnitureInstance;
  zoneType: ClearanceZoneType;
  anchorFaceLocal: [number, number]; // point on anchor edge in local XZ
  localOutward: [number, number]; // unit local XZ direction
  spanWidth: number;
  requiredDepth: number;
  yMin: number;
  yMax: number;
  dimensions: RoomDimensions;
  obstacles: { id: string; obb: OBB2D }[];
  exemptIds: Set<string>;
  config: SpatialAnalysisConfig;
  note?: string;
}): ClearanceZoneSpec {
  const {
    item,
    zoneType,
    anchorFaceLocal,
    localOutward,
    spanWidth,
    requiredDepth,
    yMin,
    yMax,
    dimensions,
    obstacles,
    exemptIds,
    config,
    note,
  } = params;

  const outwardWorld = localDirectionToWorld(localOutward, item.rotationY);
  const centerLocalX = anchorFaceLocal[0] + localOutward[0] * (requiredDepth * 0.5);
  const centerLocalZ = anchorFaceLocal[1] + localOutward[1] * (requiredDepth * 0.5);
  const worldCenter = localToWorldPointSafe(
    centerLocalX,
    centerLocalZ,
    item.position[0],
    item.position[2],
    item.rotationY,
  );

  // Align zone local +Z along outwardWorld (axis angle atan2(wx, wz))
  const zoneRotY = Math.atan2(outwardWorld[0], outwardWorld[1]);
  const zoneOBB = buildOBB2D({
    posX: worldCenter[0],
    posZ: worldCenter[1],
    rotationY: zoneRotY,
    halfWidth: spanWidth * 0.5,
    halfDepth: requiredDepth * 0.5,
    yMin,
    yMax,
  });

  const activeObstacles: OBB2D[] = [];
  const blockingIds: string[] = [];

  for (const obs of obstacles) {
    if (obs.id === item.id || exemptIds.has(obs.id)) continue;
    if (computeVerticalOverlap(zoneOBB.yRange, obs.obb.yRange) <= config.verticalOverlapTolerance) {
      continue;
    }
    const sat = testOBBSAT(zoneOBB, obs.obb, config.horizontalTolerance);
    if (sat.intersects) {
      activeObstacles.push(obs.obb);
      blockingIds.push(obs.id);
    }
  }

  const measured = measureDirectionalClearanceDepth({
    zoneOBB,
    outwardDirection: outwardWorld,
    requiredDepth,
    dimensions,
    obstacles: activeObstacles,
    intersectsTest: (a, b) => testOBBSAT(a, b, config.horizontalTolerance).intersects,
  });

  return {
    id: `cz-${item.id}-${zoneType}`,
    sourceKind: 'furniture',
    sourceId: item.id,
    sourceLabel: item.label,
    zoneType,
    outwardDirection: outwardWorld,
    requiredDepth,
    actualClearance: measured.actualClearance,
    clippedByBoundary: measured.clippedByBoundary,
    satisfied:
      measured.actualClearance >= requiredDepth - 0.015 &&
      blockingIds.length === 0 &&
      !measured.clippedByBoundary,
    obb: zoneOBB,
    blockingIds,
    note,
  };
}

/** Evaluates furniture-specific functional access zones using verified local orientation metadata. */
export function evaluateFurnitureClearanceZones(
  project: ProjectDocument,
  obbMap: Map<string, OBB2D>,
  config: SpatialAnalysisConfig = DEFAULT_SPATIAL_CONFIG,
): ClearanceZoneSpec[] {
  const obstacles = makeSolidObstacleMap(project.furniture, obbMap);
  const zones: ClearanceZoneSpec[] = [];

  for (const item of project.furniture) {
    const cat = getCatalogItem(item.catalogId);
    if (!cat || cat.placementType !== 'floor' || !cat.accessProfile || cat.accessProfile === 'none') {
      continue;
    }
    const eff = getEffectiveDimensions(cat, item.scale);
    const hw = eff.width * 0.5;
    const hd = eff.depth * 0.5;

    if (cat.accessProfile === 'bed') {
      // Headboard is local -Z, foot is +Z; bedside nightstands beside headboard third should not
      // falsely register as blocking bedside mattress ingress along lower entry span.
      const entrySpan = Math.max(0.8, eff.depth - 0.6);
      const entryOffsetZ = 0.3;

      zones.push(
        buildDirectionalZoneForItem({
          item,
          zoneType: 'bed-left',
          anchorFaceLocal: [-hw, entryOffsetZ],
          localOutward: [-1, 0],
          spanWidth: entrySpan,
          requiredDepth: config.clearances.bedSide,
          yMin: 0,
          yMax: config.humanHeightEnvelope,
          dimensions: project.dimensions,
          obstacles,
          exemptIds: new Set(),
          config,
          note: 'Side ingress clearance beside lower mattress span',
        }),
      );

      zones.push(
        buildDirectionalZoneForItem({
          item,
          zoneType: 'bed-right',
          anchorFaceLocal: [hw, entryOffsetZ],
          localOutward: [1, 0],
          spanWidth: entrySpan,
          requiredDepth: config.clearances.bedSide,
          yMin: 0,
          yMax: config.humanHeightEnvelope,
          dimensions: project.dimensions,
          obstacles,
          exemptIds: new Set(),
          config,
          note: 'Side ingress clearance beside lower mattress span',
        }),
      );

      zones.push(
        buildDirectionalZoneForItem({
          item,
          zoneType: 'bed-foot',
          anchorFaceLocal: [0, hd],
          localOutward: [0, 1],
          spanWidth: eff.width,
          requiredDepth: config.clearances.bedFoot,
          yMin: 0,
          yMax: config.humanHeightEnvelope,
          dimensions: project.dimensions,
          obstacles,
          exemptIds: new Set(),
          config,
        }),
      );
    } else if (cat.accessProfile === 'wardrobe') {
      const front = cat.localFront ?? [0, 1];
      zones.push(
        buildDirectionalZoneForItem({
          item,
          zoneType: 'wardrobe-front',
          anchorFaceLocal: [front[0] * hw, front[1] * hd],
          localOutward: front,
          spanWidth: eff.width,
          requiredDepth: config.clearances.wardrobeFront,
          yMin: 0,
          yMax: config.humanHeightEnvelope,
          dimensions: project.dimensions,
          obstacles,
          exemptIds: new Set(),
          config,
        }),
      );
    } else if (cat.accessProfile === 'desk') {
      const front = cat.localFront ?? [0, -1];
      // Associated seating facing into the desk does not violate the desk seating zone
      const pairedChairs = new Set(
        project.furniture
          .filter((other) => {
            const otherCat = getCatalogItem(other.catalogId);
            if (!otherCat || otherCat.seatHeight === undefined) return false;
            const otherOBB = obbMap.get(other.id);
            const deskOBB = obbMap.get(item.id);
            if (!otherOBB || !deskOBB) return false;
            return (
              Math.hypot(otherOBB.center[0] - deskOBB.center[0], otherOBB.center[1] - deskOBB.center[1]) <=
              eff.depth * 0.5 + config.clearances.deskSeat
            );
          })
          .map((c) => c.id),
      );
      const spanX = cat.deskClearance
        ? Math.max(0.5, (cat.deskClearance.kneeOpeningSpanX[1] - cat.deskClearance.kneeOpeningSpanX[0]) * item.scale[0])
        : eff.width;
      const offsetX = cat.deskClearance
        ? (cat.deskClearance.kneeOpeningSpanX[0] + cat.deskClearance.kneeOpeningSpanX[1]) *
          0.5 *
          item.scale[0]
        : 0;
      zones.push(
        buildDirectionalZoneForItem({
          item,
          zoneType: 'desk-seat',
          anchorFaceLocal: [offsetX, front[1] * hd],
          localOutward: front,
          spanWidth: spanX,
          requiredDepth: config.clearances.deskSeat,
          yMin: 0,
          yMax: config.humanHeightEnvelope,
          dimensions: project.dimensions,
          obstacles,
          exemptIds: pairedChairs,
          config,
        }),
      );
    } else if (cat.accessProfile === 'chair') {
      // Backrest is at -Z; chair pullback egress extends backward along -Z
      zones.push(
        buildDirectionalZoneForItem({
          item,
          zoneType: 'chair-egress',
          anchorFaceLocal: [0, -hd],
          localOutward: [0, -1],
          spanWidth: Math.max(0.45, eff.width),
          requiredDepth: config.clearances.chairEgress,
          yMin: 0,
          yMax: config.humanHeightEnvelope,
          dimensions: project.dimensions,
          obstacles,
          exemptIds: new Set(),
          config,
        }),
      );
    } else if (cat.accessProfile === 'armchair') {
      const front = cat.localFront ?? [0, 1];
      zones.push(
        buildDirectionalZoneForItem({
          item,
          zoneType: 'armchair-front',
          anchorFaceLocal: [front[0] * hw, front[1] * hd],
          localOutward: front,
          spanWidth: eff.width,
          requiredDepth: config.clearances.armchairFront,
          yMin: 0,
          yMax: config.humanHeightEnvelope,
          dimensions: project.dimensions,
          obstacles,
          exemptIds: new Set(),
          config,
        }),
      );
    }
  }

  return zones;
}

/** Evaluates inward doorway approach zones across all 4 walls using WallFrame geometry. */
export function evaluateDoorwayZones(
  project: ProjectDocument,
  obbMap: Map<string, OBB2D>,
  config: SpatialAnalysisConfig = DEFAULT_SPATIAL_CONFIG,
): { doorwayZones: ClearanceZoneSpec[]; details: DoorwayAnalysisDetail[] } {
  const obstacles = makeSolidObstacleMap(project.furniture, obbMap);
  const doorwayZones: ClearanceZoneSpec[] = [];
  const details: DoorwayAnalysisDetail[] = [];
  const humanDiameter = config.humanRadius * 2;

  for (const op of project.openings) {
    if (op.kind !== 'door') continue;
    const frame = getWallFrame(op.wall, project.dimensions);
    const zoneOBB = getOpeningAccessOBB(
      op,
      project.dimensions,
      config.clearances.doorApproach,
      0,
      Math.min(config.humanHeightEnvelope, op.height),
    );
    const activeObstacles: OBB2D[] = [];
    const blockingIds: string[] = [];

    for (const obs of obstacles) {
      if (computeVerticalOverlap(zoneOBB.yRange, obs.obb.yRange) <= config.verticalOverlapTolerance) {
        continue;
      }
      if (testOBBSAT(zoneOBB, obs.obb, config.horizontalTolerance).intersects) {
        activeObstacles.push(obs.obb);
        blockingIds.push(obs.id);
      }
    }

    const measured = measureDirectionalClearanceDepth({
      zoneOBB,
      outwardDirection: [frame.inwardNormal[0], frame.inwardNormal[2]],
      requiredDepth: config.clearances.doorApproach,
      dimensions: project.dimensions,
      obstacles: activeObstacles,
      intersectsTest: (a, b) => testOBBSAT(a, b, config.horizontalTolerance).intersects,
    });

    const passesWidth = op.width >= humanDiameter - config.horizontalTolerance;
    const satisfied =
      passesWidth &&
      measured.actualClearance >= config.clearances.doorApproach - 0.015 &&
      blockingIds.length === 0 &&
      !measured.clippedByBoundary;

    doorwayZones.push({
      id: `cz-${op.id}-door-approach`,
      sourceKind: 'opening',
      sourceId: op.id,
      sourceLabel: op.label,
      zoneType: 'door-approach',
      outwardDirection: [frame.inwardNormal[0], frame.inwardNormal[2]],
      requiredDepth: config.clearances.doorApproach,
      actualClearance: measured.actualClearance,
      clippedByBoundary: measured.clippedByBoundary,
      satisfied,
      obb: zoneOBB,
      blockingIds,
    });

    details.push({
      openingId: op.id,
      label: op.label,
      wall: op.wall,
      doorWidth: op.width,
      passesHumanEnvelopeWidth: passesWidth,
      throatTraversable: passesWidth && measured.actualClearance >= humanDiameter * 0.5,
      approachObstructionIds: blockingIds,
      approachClearDepth: measured.actualClearance,
      status: !passesWidth || measured.actualClearance < 0.25 ? 'blocked' : blockingIds.length > 0 ? 'partial-obstruction' : 'clear',
    });
  }

  return { doorwayZones, details };
}

/**
 * Evaluates window zones cleanly separating:
 * 1) Physical glazing obstruction above sillHeight, and
 * 2) Floor-level window approach clearance.
 */
export function evaluateWindowZones(
  project: ProjectDocument,
  obbMap: Map<string, OBB2D>,
  config: SpatialAnalysisConfig = DEFAULT_SPATIAL_CONFIG,
): { windowZones: ClearanceZoneSpec[]; details: WindowAnalysisDetail[] } {
  const obstacles = makeSolidObstacleMap(project.furniture, obbMap);
  const windowZones: ClearanceZoneSpec[] = [];
  const details: WindowAnalysisDetail[] = [];

  for (const op of project.openings) {
    if (op.kind !== 'window') continue;
    const frame = getWallFrame(op.wall, project.dimensions);
    const { start, end } = getOpeningHorizontalInterval(op, frame.span);
    const inward: [number, number] = [frame.inwardNormal[0], frame.inwardNormal[2]];

    // 1. Physical glazing obstruction check within 0.45m of the window pane above sillHeight + 0.04m
    const glazingZoneOBB = getOpeningAccessOBB(
      op,
      project.dimensions,
      0.45,
      op.sillHeight + 0.04,
      op.sillHeight + op.height,
    );
    const obstructingFurnitureIds: string[] = [];
    let coveredIntervals: [number, number][] = [];

    for (const obs of obstacles) {
      if (computeVerticalOverlap(glazingZoneOBB.yRange, obs.obb.yRange) <= config.verticalOverlapTolerance) {
        continue;
      }
      if (!testOBBSAT(glazingZoneOBB, obs.obb, config.horizontalTolerance).intersects) continue;
      obstructingFurnitureIds.push(obs.id);

      // Project obstacle corners along host wall tangent `u` to measure exact fraction of window width blocked
      let minU = Infinity;
      let maxU = -Infinity;
      for (const [cx, cz] of obs.obb.corners) {
        const u = (cx - frame.origin[0]) * frame.tangent[0] + (cz - frame.origin[2]) * frame.tangent[2];
        if (u < minU) minU = u;
        if (u > maxU) maxU = u;
      }
      const cStart = Math.max(start, minU);
      const cEnd = Math.min(end, maxU);
      if (cEnd > cStart) coveredIntervals.push([cStart, cEnd]);
    }

    // Merge horizontal covered intervals to compute union obstruction ratio
    coveredIntervals = coveredIntervals.sort((a, b) => a[0] - b[0]);
    let mergedLen = 0;
    let curS = -Infinity;
    let curE = -Infinity;
    for (const [s, e] of coveredIntervals) {
      if (s > curE) {
        if (curE > curS) mergedLen += curE - curS;
        curS = s;
        curE = e;
      } else {
        curE = Math.max(curE, e);
      }
    }
    if (curE > curS) mergedLen += curE - curS;
    const physicalObstructionRatio =
      op.width > 0 ? Math.min(1, Math.round((mergedLen / op.width) * 1000) / 1000) : 0;
    const physicallyObstructed = physicalObstructionRatio > 0.12;

    // 2. Floor-level window approach clearance (`0..1.65 m` above floor, `0.65 m` depth)
    const floorZoneOBB = getOpeningAccessOBB(
      op,
      project.dimensions,
      config.clearances.windowAccess,
      0,
      Math.min(1.65, project.dimensions.height),
    );
    const floorObstacles: OBB2D[] = [];
    const floorBlockingIds: string[] = [];
    for (const obs of obstacles) {
      if (computeVerticalOverlap(floorZoneOBB.yRange, obs.obb.yRange) <= config.verticalOverlapTolerance) {
        continue;
      }
      if (testOBBSAT(floorZoneOBB, obs.obb, config.horizontalTolerance).intersects) {
        floorObstacles.push(obs.obb);
        floorBlockingIds.push(obs.id);
      }
    }

    const floorMeasured = measureDirectionalClearanceDepth({
      zoneOBB: floorZoneOBB,
      outwardDirection: inward,
      requiredDepth: config.clearances.windowAccess,
      dimensions: project.dimensions,
      obstacles: floorObstacles,
      intersectsTest: (a, b) => testOBBSAT(a, b, config.horizontalTolerance).intersects,
    });

    const floorAccessObstructed =
      floorBlockingIds.length > 0 || floorMeasured.actualClearance < config.clearances.windowAccess - 0.015;

    windowZones.push({
      id: `cz-${op.id}-window-access`,
      sourceKind: 'opening',
      sourceId: op.id,
      sourceLabel: op.label,
      zoneType: 'window-access',
      outwardDirection: inward,
      requiredDepth: config.clearances.windowAccess,
      actualClearance: floorMeasured.actualClearance,
      clippedByBoundary: floorMeasured.clippedByBoundary,
      satisfied: !physicallyObstructed && !floorAccessObstructed,
      obb: floorZoneOBB,
      blockingIds: Array.from(new Set([...obstructingFurnitureIds, ...floorBlockingIds])),
      note: physicallyObstructed
        ? `Tall obstacle covers ${Math.round(physicalObstructionRatio * 100)}% of glazing above sill.`
        : floorAccessObstructed
          ? 'Floor-level approach restricted below window sill.'
          : undefined,
    });

    details.push({
      openingId: op.id,
      label: op.label,
      wall: op.wall,
      physicalObstructionRatio,
      physicallyObstructed,
      floorApproachDepth: floorMeasured.actualClearance,
      floorAccessObstructed,
      obstructingFurnitureIds,
    });
  }

  return { windowZones, details };
}

/** Computes world center of an opening's floor-level interior entry point (uCenter, 0, inward 0.01). */
export function getOpeningFloorAnchor(
  opening: RoomOpening,
  dimensions: RoomDimensions,
): [number, number, number] {
  const frame = getWallFrame(opening.wall, dimensions);
  const { center } = getOpeningHorizontalInterval(opening, frame.span);
  return wallLocalToWorld(frame, center, 0, 0.05);
}
