import { getCatalogItem, getEffectiveDimensions } from '../catalog/furnitureCatalog';
import { validateAndResolvePlacement, getCatalogFootprint } from '../geometry/bounds';
import { getOpeningWorldCenter } from '../geometry/wallFrame';
import type { ProjectDocument } from '../types/room';
import type {
  CirculationGridMetrics,
  ClearanceZoneSpec,
  CollisionPairResult,
  DoorwayAnalysisDetail,
  ErgonomicScorecard,
  OBB2D,
  SpatialAnalysisConfig,
  SpatialViolation,
  WindowAnalysisDetail,
} from './types';

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

/**
 * Computes deterministic, interpretable ergonomic sub-scores normalized to [0, 1]
 * and weighted composite overall score [0..100] with explicit weight renormalization
 * for unavailable metrics (no doors or no windows).
 *
 * Formulas (configurable heuristics, NOT building codes or lux measurements):
 * - physicalClearance = exp(-(boundaryCount * 0.6 + brokenAttachCount * 0.5 + sumBlockingDepth / 0.25))
 * - functionalAccess = avg(clamp01(actualClearance / requiredDepth)) over non-zero zones (null if 0 zones)
 * - circulation = available ? accessibleWalkableRatio * (blockedDoors > 0 ? 0.5 * (1 - blocked/total) : 1) * (disconnectedDoors ? 0.8 : 1) : null
 * - daylightProximityHeuristic = windows > 0 ? avg(1 / (1 + (distM / 2.2)^2)) * (1 - avgWindowObstruction * 0.65) : null
 */
export function buildViolationsAndScorecard(params: {
  project: ProjectDocument;
  obbMap: Map<string, OBB2D>;
  collisions: CollisionPairResult[];
  furnitureZones: ClearanceZoneSpec[];
  doorwayZones: ClearanceZoneSpec[];
  doorwayDetails: DoorwayAnalysisDetail[];
  windowZones: ClearanceZoneSpec[];
  windowDetails: WindowAnalysisDetail[];
  circulation: CirculationGridMetrics;
  config: SpatialAnalysisConfig;
}): { violations: SpatialViolation[]; ergonomics: ErgonomicScorecard } {
  const {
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
  } = params;

  const violations: SpatialViolation[] = [];
  let boundaryCount = 0;
  let brokenAttachCount = 0;

  // 1. Boundary & vertical height violations for any legacy or oversized placement
  for (const item of project.furniture) {
    const cat = getCatalogItem(item.catalogId);
    const obb = obbMap.get(item.id);
    if (!cat || !obb) continue;
    const eff = getEffectiveDimensions(cat, item.scale);

    if (cat.placementType === 'floor') {
      const boundRes = validateAndResolvePlacement({
        dimensions: project.dimensions,
        footprint: getCatalogFootprint(cat, item.scale),
        proposedX: item.position[0],
        proposedZ: item.position[2],
        proposedRotationY: item.rotationY,
        snapEnabled: false,
        policy: 'reject',
      });
      if (!boundRes.valid || obb.yRange[1] > project.dimensions.height + config.verticalOverlapTolerance) {
        boundaryCount++;
        violations.push({
          id: `v-boundary-${item.id}`,
          code: 'ROOM_BOUNDARY_EXCEEDED',
          category: 'boundary',
          severity: 'error',
          blocking: true,
          furnitureIds: [item.id],
          openingIds: [],
          title: `${item.label} exceeds room bounds`,
          explanation: boundRes.reason ?? `${item.label} extends beyond the interior room volume.`,
          suggestedAction: `Move ${item.label} inward inside the ${project.dimensions.width.toFixed(2)} × ${project.dimensions.length.toFixed(2)} m interior footprint.`,
          overlayZones: [obb],
          focusPoint: item.position,
        });
      }
    }

    if (item.supportId) {
      const parent = project.furniture.find((p) => p.id === item.supportId);
      const parentCat = parent ? getCatalogItem(parent.catalogId) : undefined;
      const parentOBB = parent ? obbMap.get(parent.id) : undefined;
      if (!parent || !parentCat || !parentOBB) {
        brokenAttachCount++;
        violations.push({
          id: `v-attach-${item.id}`,
          code: 'BROKEN_ATTACHMENT',
          category: 'attachment',
          severity: 'error',
          blocking: true,
          furnitureIds: [item.id],
          openingIds: [],
          title: `${item.label} has missing support surface`,
          explanation: `${item.label} references missing support furniture (${item.supportId}).`,
          suggestedAction: `Restore or delete orphaned surface item ${item.label}.`,
          overlayZones: [obb],
          focusPoint: item.position,
        });
      } else {
        const yDiff = Math.abs(obb.yRange[0] - (parent.position[1] + getEffectiveDimensions(parentCat, parent.scale).height));
        if (yDiff > 0.04) {
          brokenAttachCount++;
          violations.push({
            id: `v-attach-y-${item.id}`,
            code: 'BROKEN_ATTACHMENT',
            category: 'attachment',
            severity: 'error',
            blocking: true,
            furnitureIds: [item.id, parent.id],
            openingIds: [],
            requiredValue: 0,
            actualValue: round3(yDiff),
            measurementUnit: 'm',
            title: `${item.label} elevation misaligned with ${parent.label}`,
            explanation: `${item.label} rests ${yDiff.toFixed(2)} m off ${parent.label}'s support top surface (h = ${eff.height.toFixed(2)} m).`,
            suggestedAction: `Re-align ${item.label} vertically with ${parent.label}.`,
            overlayZones: [obb, parentOBB],
            focusPoint: item.position,
          });
        }
      }
    }
  }

  // 2. Hard collision pairs
  let blockingDepthSum = 0;
  for (const col of collisions) {
    if (!col.blocking) continue;
    blockingDepthSum += col.penetrationDepth;
    const obbA = obbMap.get(col.idA);
    const obbB = obbMap.get(col.idB);
    const itemA = project.furniture.find((f) => f.id === col.idA);
    const itemB = project.furniture.find((f) => f.id === col.idB);
    const isDeskPedestal = col.detail.includes('Pedestal') || col.detail.includes('desktop') || col.detail.includes('tuck');
    const isSurface =
      getCatalogItem(itemA?.catalogId ?? '')?.placementType === 'surface' &&
      getCatalogItem(itemB?.catalogId ?? '')?.placementType === 'surface';

    violations.push({
      id: `v-col-${col.pairKey}`,
      code: isDeskPedestal
        ? 'DESK_PEDESTAL_COLLISION'
        : isSurface
          ? 'SURFACE_COLLISION'
          : 'SOLID_COLLISION',
      category: 'collision',
      severity: 'error',
      blocking: true,
      furnitureIds: [col.idA, col.idB],
      openingIds: [],
      requiredValue: 0,
      actualValue: round3(col.penetrationDepth),
      measurementUnit: 'm',
      title: `Collision: ${itemA?.label ?? col.idA} & ${itemB?.label ?? col.idB}`,
      explanation: `${col.detail} (Bounding proxy penetration: ${col.penetrationDepth.toFixed(2)} m.)`,
      suggestedAction: `Move ${itemA?.label ?? 'item'} or ${itemB?.label ?? 'item'} apart until footprints separate cleanly.`,
      overlayZones: [obbA, obbB].filter((x): x is OBB2D => Boolean(x)),
      focusPoint: itemA?.position ?? [project.dimensions.width * 0.5, 0, project.dimensions.length * 0.5],
    });
  }

  // 3. Doorway access & blockage violations (consistent across geometry & BFS)
  for (let i = 0; i < doorwayDetails.length; i++) {
    const det = doorwayDetails[i]!;
    const zone = doorwayZones[i]!;
    const op = project.openings.find((o) => o.id === det.openingId);
    const focus = op ? getOpeningWorldCenter(op, project.dimensions) : ([0, 1, 0] as [number, number, number]);
    const bfsBlocked = circulation.blockedDoorIds.includes(det.openingId);

    if (!det.passesHumanEnvelopeWidth) {
      violations.push({
        id: `v-door-narrow-${det.openingId}`,
        code: 'DOOR_NARROW_PASSAGE',
        category: 'doorway',
        severity: 'error',
        blocking: true,
        furnitureIds: [],
        openingIds: [det.openingId],
        requiredValue: circulation.humanDiameter,
        actualValue: det.doorWidth,
        measurementUnit: 'm',
        title: `${det.label} narrower than passage envelope`,
        explanation: `Door width (${det.doorWidth.toFixed(2)} m) is narrower than configured ${circulation.humanDiameter.toFixed(2)} m body clearance diameter.`,
        suggestedAction: `Widen ${det.label} to at least ${circulation.humanDiameter.toFixed(2)} m or replace doorway.`,
        overlayZones: [zone.obb],
        focusPoint: focus,
      });
    } else if (bfsBlocked || det.status === 'blocked') {
      violations.push({
        id: `v-door-blocked-${det.openingId}`,
        code: 'DOOR_BLOCKED',
        category: 'doorway',
        severity: 'error',
        blocking: true,
        furnitureIds: det.approachObstructionIds,
        openingIds: [det.openingId],
        requiredValue: config.clearances.doorApproach,
        actualValue: det.approachClearDepth,
        measurementUnit: 'm',
        title: `${det.label} is blocked`,
        explanation: `Obstacles prevent human passage through ${det.label} into the room (${det.approachClearDepth.toFixed(2)} m clear depth).`,
        suggestedAction: `Clear furniture away from the ${det.wall} doorway inward approach zone.`,
        overlayZones: [zone.obb],
        focusPoint: focus,
      });
    } else if (det.approachObstructionIds.length > 0) {
      violations.push({
        id: `v-door-partial-${det.openingId}`,
        code: 'DOOR_PARTIAL_APPROACH',
        category: 'doorway',
        severity: 'warning',
        blocking: false,
        furnitureIds: det.approachObstructionIds,
        openingIds: [det.openingId],
        requiredValue: config.clearances.doorApproach,
        actualValue: det.approachClearDepth,
        measurementUnit: 'm',
        title: `${det.label} approach partially restricted`,
        explanation: `Furniture enters the ${config.clearances.doorApproach.toFixed(2)} m doorway approach zone (${det.approachClearDepth.toFixed(2)} m clear depth), though doorway entry remains passable.`,
        suggestedAction: `Provide full ${config.clearances.doorApproach.toFixed(2)} m approach depth in front of ${det.label}.`,
        overlayZones: [zone.obb],
        focusPoint: focus,
      });
    }
  }

  // 4. Window physical obstruction vs floor-approach restriction
  for (let i = 0; i < windowDetails.length; i++) {
    const det = windowDetails[i]!;
    const zone = windowZones[i]!;
    const op = project.openings.find((o) => o.id === det.openingId);
    const focus = op ? getOpeningWorldCenter(op, project.dimensions) : ([0, 1, 0] as [number, number, number]);

    if (det.physicallyObstructed) {
      violations.push({
        id: `v-win-obstruct-${det.openingId}`,
        code: 'WINDOW_PHYSICALLY_OBSTRUCTED',
        category: 'window',
        severity: 'warning',
        blocking: false,
        furnitureIds: det.obstructingFurnitureIds,
        openingIds: [det.openingId],
        requiredValue: 0,
        actualValue: det.physicalObstructionRatio,
        measurementUnit: 'ratio',
        title: `${det.label} glazing obstructed`,
        explanation: `Tall furniture covers ~${Math.round(det.physicalObstructionRatio * 100)}% of ${det.label} above its ${op?.sillHeight.toFixed(2) ?? '0.85'} m sill.`,
        suggestedAction: `Relocate tall furniture away from ${det.label} or swap with lower sill-clearing items.`,
        overlayZones: [zone.obb],
        focusPoint: focus,
      });
    } else if (det.floorAccessObstructed) {
      violations.push({
        id: `v-win-floor-${det.openingId}`,
        code: 'WINDOW_FLOOR_APPROACH_RESTRICTED',
        category: 'window',
        severity: 'info',
        blocking: false,
        furnitureIds: zone.blockingIds,
        openingIds: [det.openingId],
        requiredValue: config.clearances.windowAccess,
        actualValue: det.floorApproachDepth,
        measurementUnit: 'm',
        title: `${det.label} floor approach occupied below sill`,
        explanation: `Furniture under ${det.label} leaves glazing clear while limiting floor stand-up approach to ${det.floorApproachDepth.toFixed(2)} m (heuristic: ${config.clearances.windowAccess.toFixed(2)} m).`,
        suggestedAction: `Leave ${config.clearances.windowAccess.toFixed(2)} m floor clearance if direct standing access to window hardware is desired.`,
        overlayZones: [zone.obb],
        focusPoint: focus,
      });
    }
  }

  // 5. Furniture-specific clearance shortfalls & unreachable circulation zones
  for (const zone of furnitureZones) {
    const item = project.furniture.find((f) => f.id === zone.sourceId);
    const unreachable =
      circulation.available && circulation.unreachableFurnitureZoneIds.includes(zone.id);

    if (unreachable) {
      violations.push({
        id: `v-unreach-${zone.id}`,
        code: 'UNREACHABLE_FURNITURE',
        category: 'circulation',
        severity: 'warning',
        blocking: false,
        furnitureIds: [zone.sourceId],
        openingIds: [],
        title: `${zone.sourceLabel} access zone unreachable from doors`,
        explanation: `No continuous walkable passage (${circulation.humanDiameter.toFixed(2)} m clearance) connects any doorway to ${zone.sourceLabel}'s ${zone.zoneType} zone.`,
        suggestedAction: `Widen narrow passages between obstacles leading to ${zone.sourceLabel}.`,
        overlayZones: [zone.obb],
        focusPoint: item?.position ?? [zone.obb.center[0], 0.4, zone.obb.center[1]],
      });
    } else if (!zone.satisfied) {
      violations.push({
        id: `v-clear-${zone.id}`,
        code: 'CLEARANCE_SHORTFALL',
        category: 'clearance',
        severity: zone.zoneType === 'wardrobe-front' || zone.zoneType === 'desk-seat' ? 'warning' : 'info',
        blocking: false,
        furnitureIds: [zone.sourceId, ...zone.blockingIds],
        openingIds: [],
        requiredValue: zone.requiredDepth,
        actualValue: zone.actualClearance,
        measurementUnit: 'm',
        title: `Tight clearance: ${zone.sourceLabel} (${zone.zoneType})`,
        explanation: `${zone.sourceLabel} ${zone.zoneType} has ${zone.actualClearance.toFixed(2)} m clear depth vs. ${zone.requiredDepth.toFixed(2)} m heuristic target${zone.clippedByBoundary ? ' (clipped by room wall)' : ''}.`,
        suggestedAction: `Shift ${zone.sourceLabel} or adjacent items to open ${zone.requiredDepth.toFixed(2)} m unobstructed access depth.`,
        overlayZones: [zone.obb],
        focusPoint: item?.position ?? [zone.obb.center[0], 0.4, zone.obb.center[1]],
      });
    }
  }

  // 6. Multi-door connectivity or degenerate circulation diagnostics
  if (!circulation.available) {
    violations.push({
      id: 'v-circ-unavailable',
      code: project.openings.some((o) => o.kind === 'door')
        ? 'ZERO_WALKABLE_FLOOR'
        : 'NO_DOORWAY_CIRCULATION',
      category: 'circulation',
      severity: project.openings.some((o) => o.kind === 'door') ? 'error' : 'info',
      blocking: project.openings.some((o) => o.kind === 'door'),
      furnitureIds: [],
      openingIds: [],
      title: 'Circulation reachability unavailable',
      explanation: circulation.unavailableReason ?? 'Doorway circulation metrics are unavailable.',
      suggestedAction: project.openings.some((o) => o.kind === 'door')
        ? 'Free space inside room to achieve at least 0.44 m navigable width.'
        : 'Add at least one entry door to compute doorway reachability.',
      overlayZones: [],
      focusPoint: [project.dimensions.width * 0.5, 0.5, project.dimensions.length * 0.5],
    });
  } else {
    const disconnectedDoors = circulation.doorConnectivity.filter((p) => !p.connected);
    if (disconnectedDoors.length > 0) {
      violations.push({
        id: 'v-circ-doors-disconnected',
        code: 'DISCONNECTED_DOORWAYS',
        category: 'circulation',
        severity: 'warning',
        blocking: false,
        furnitureIds: [],
        openingIds: Array.from(
          new Set(disconnectedDoors.flatMap((p) => [p.doorIdA, p.doorIdB])),
        ),
        actualValue: disconnectedDoors.length,
        measurementUnit: 'count',
        title: 'Doorways are disconnected inside room',
        explanation: `${disconnectedDoors.length} doorway pair(s) cannot reach one another along a continuous walkable corridor.`,
        suggestedAction: 'Clear a continuous 0.44 m+ path connecting all room doors.',
        overlayZones: [],
        focusPoint: [project.dimensions.width * 0.5, 0.5, project.dimensions.length * 0.5],
      });
    }
  }

  // --- Finalized Deterministic Sub-Scores ---
  const physicalClearance = round3(
    Math.exp(-(boundaryCount * 0.6 + brokenAttachCount * 0.5 + blockingDepthSum / 0.25)),
  );

  const allEvalZones = [...furnitureZones, ...doorwayZones];
  const functionalAccess =
    allEvalZones.length > 0
      ? round3(
          allEvalZones.reduce(
            (sum, z) => sum + clamp01(z.actualClearance / Math.max(0.05, z.requiredDepth)),
            0,
          ) / allEvalZones.length,
        )
      : null;

  let circulationScore: number | null = null;
  if (circulation.available && circulation.accessibleWalkableRatio !== null) {
    const doorCount = project.openings.filter((o) => o.kind === 'door').length;
    const blockedFrac = doorCount > 0 ? circulation.blockedDoorIds.length / doorCount : 0;
    const hasDisconnectedDoors = circulation.doorConnectivity.some((p) => !p.connected);
    const doorFactor = (1 - 0.5 * blockedFrac) * (hasDisconnectedDoors ? 0.8 : 1);
    const zoneTotal =
      circulation.reachableFurnitureZoneIds.length + circulation.unreachableFurnitureZoneIds.length;
    const zoneFactor =
      zoneTotal > 0 ? 0.75 + 0.25 * (circulation.reachableFurnitureZoneIds.length / zoneTotal) : 1;
    circulationScore = round3(clamp01(circulation.accessibleWalkableRatio * doorFactor * zoneFactor));
  }

  // Daylight proximity heuristic (explicitly NOT lux or physical daylight illuminance)
  const windows = project.openings.filter((o) => o.kind === 'window');
  let daylightProximityHeuristic: number | null = null;
  if (windows.length > 0) {
    const keyLivingItems = project.furniture.filter((f) => {
      const cat = getCatalogItem(f.catalogId);
      return (
        cat?.id === 'study_desk' || cat?.id === 'accent_armchair' || cat?.id === 'queen_bed'
      );
    });
    if (keyLivingItems.length > 0) {
      let proxSum = 0;
      for (const item of keyLivingItems) {
        let bestWindowScore = 0;
        for (const win of windows) {
          const wCenter = getOpeningWorldCenter(win, project.dimensions);
          const dist = Math.hypot(item.position[0] - wCenter[0], item.position[2] - wCenter[2]);
          const det = windowDetails.find((wd) => wd.openingId === win.id);
          const obsPenalty = 1 - (det?.physicalObstructionRatio ?? 0) * 0.65;
          const score = (1 / (1 + (dist / 2.2) * (dist / 2.2))) * obsPenalty;
          if (score > bestWindowScore) bestWindowScore = score;
        }
        proxSum += bestWindowScore;
      }
      daylightProximityHeuristic = round3(clamp01(proxSum / keyLivingItems.length));
    }
  }

  const weights = config.weights;
  const activeComponents: { weight: number; value: number }[] = [
    { weight: weights.physicalClearance, value: physicalClearance },
  ];
  if (functionalAccess !== null) {
    activeComponents.push({ weight: weights.functionalAccess, value: functionalAccess });
  }
  if (circulationScore !== null) {
    activeComponents.push({ weight: weights.circulation, value: circulationScore });
  }
  if (daylightProximityHeuristic !== null) {
    activeComponents.push({ weight: weights.daylightProximity, value: daylightProximityHeuristic });
  }

  const coverageWeight = round3(activeComponents.reduce((acc, c) => acc + c.weight, 0));
  const overallScore =
    coverageWeight > 0
      ? Math.round(
          (activeComponents.reduce((acc, c) => acc + c.weight * c.value, 0) / coverageWeight) *
            100,
        )
      : null;

  const physicallyFeasible = !violations.some((v) => v.blocking);
  const notes: string[] = [
    'Thresholds and weights are design heuristics, not certified regulatory codes.',
    'Bounding checks use simplified OBB proxies (not triangle mesh intersection).',
  ];
  if (daylightProximityHeuristic !== null) {
    notes.push('Daylight metric is a geometric window-proximity heuristic, not physical lux/illuminance.');
  } else {
    notes.push('Daylight proximity unavailable (no window opening or key seating/bed/desk present).');
  }
  if (circulationScore === null) {
    notes.push('Circulation sub-score excluded (requires an unobstructed doorway and walkable floor).');
  }

  return {
    violations,
    ergonomics: {
      overallScore,
      isPartialScore: coverageWeight < 0.999,
      availableCoverageWeight: coverageWeight,
      physicallyFeasible,
      subScores: {
        physicalClearance,
        functionalAccess,
        circulation: circulationScore,
        daylightProximityHeuristic,
      },
      weights,
      notes,
    },
  };
}
