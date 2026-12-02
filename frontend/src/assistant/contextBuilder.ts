import { FURNITURE_CATALOG, getCatalogItem, getEffectiveDimensions } from '../catalog/furnitureCatalog';
import { expandEffectiveLockedIds } from '../optimization/constraints';
import type { OptimizationCandidate, OptimizationPreferences } from '../optimization/types';
import { buildSpatialRevisionKey } from '../spatial/analyzeRoom';
import { DEFAULT_SPATIAL_CONFIG } from '../spatial/config';
import type { SpatialAnalysisReport } from '../spatial/types';
import type { ProjectDocument } from '../types/room';
import {
  ASSISTANT_CONTRACT_VERSION,
  type RoomContextCandidateSummary,
  type RoomContextSnapshot,
} from './types';

export function buildLockSignature(lockedFurnitureIds: readonly string[]): string {
  return `locks:${[...lockedFurnitureIds].sort().join(',')}`;
}

export function buildSpatialConfigSignature(): string {
  return `spatial:${DEFAULT_SPATIAL_CONFIG.gridCellSize.toFixed(2)}:${DEFAULT_SPATIAL_CONFIG.humanRadius.toFixed(2)}`;
}

export function buildOptimizationConfigSignature(
  preferences: OptimizationPreferences,
  lockedFurnitureIds: readonly string[],
): string {
  const w = preferences.weights;
  return [
    preferences.presetId,
    w.ergonomics.toFixed(3),
    w.spaceUtilization.toFixed(3),
    w.circulation.toFixed(3),
    w.daylightProximity.toFixed(3),
    w.userPreferences.toFixed(3),
    preferences.prioritizeWindowWorkspace ? '1' : '0',
    preferences.requireAllDoorsAccessible ? '1' : '0',
    preferences.displacementToleranceMeters.toFixed(2),
    [...lockedFurnitureIds].sort().join(','),
  ].join('|');
}

export function buildRoomContextSnapshot(params: {
  project: ProjectDocument;
  spatialReport: SpatialAnalysisReport;
  preferences: OptimizationPreferences;
  lockedFurnitureIds: string[];
  candidates?: OptimizationCandidate[];
}): RoomContextSnapshot {
  const { project, spatialReport, preferences, lockedFurnitureIds, candidates = [] } = params;
  const baseRevisionKey = buildSpatialRevisionKey(project);
  const effectiveLocked = expandEffectiveLockedIds(project, lockedFurnitureIds);
  const directLockedSet = new Set(lockedFurnitureIds);

  const recentCandidates: RoomContextCandidateSummary[] = candidates.slice(0, 4).map((c) => ({
    candidateId: c.id,
    rank: c.rank,
    compositeUtility: Number(c.utility.compositeUtility.toFixed(4)),
    ergonomicScore: c.spatialSummary.ergonomicScore,
    accessibleWalkableRatio: c.spatialSummary.accessibleWalkableRatio,
    physicallyFeasible: c.spatialSummary.physicallyFeasible,
    moveSummaries: c.explanations.slice(0, 8),
  }));

  return {
    contractVersion: ASSISTANT_CONTRACT_VERSION,
    baseRevisionKey,
    lockSignature: buildLockSignature(lockedFurnitureIds),
    spatialConfigSignature: buildSpatialConfigSignature(),
    optimizationConfigSignature: buildOptimizationConfigSignature(preferences, lockedFurnitureIds),
    dimensions: {
      width: project.dimensions.width,
      length: project.dimensions.length,
      height: project.dimensions.height,
      wallThickness: project.dimensions.wallThickness,
      floorThickness: project.dimensions.floorThickness,
      floorAreaM2: Number((project.dimensions.width * project.dimensions.length).toFixed(2)),
    },
    openings: project.openings.map((o) => ({
      id: o.id,
      kind: o.kind,
      wall: o.wall,
      normalizedPosition: o.normalizedPosition,
      width: o.width,
      height: o.height,
      sillHeight: o.sillHeight,
      label: o.label,
    })),
    furniture: project.furniture.map((f) => {
      const cat = getCatalogItem(f.catalogId);
      const dims = cat
        ? getEffectiveDimensions(cat, f.scale)
        : { width: 0.5, depth: 0.5, height: 0.5 };
      return {
        id: f.id,
        catalogId: f.catalogId,
        label: f.label,
        placementType: cat?.placementType ?? 'floor',
        position: [
          Number(f.position[0].toFixed(3)),
          Number(f.position[1].toFixed(3)),
          Number(f.position[2].toFixed(3)),
        ],
        rotationYDeg: Number((((f.rotationY * 180) / Math.PI) % 360).toFixed(1)),
        dimensions: {
          width: Number(dims.width.toFixed(3)),
          depth: Number(dims.depth.toFixed(3)),
          height: Number(dims.height.toFixed(3)),
        },
        supportId: f.supportId ?? null,
        attachedWall: f.attachedWall ?? null,
        openingId: f.openingAttachment?.openingId ?? null,
        ceilingMounted: Boolean(f.ceilingMounted),
        locked: directLockedSet.has(f.id),
        effectiveLocked: effectiveLocked.has(f.id),
      };
    }),
    catalogSummary: Object.values(FURNITURE_CATALOG).map((item) => ({
      catalogId: item.id,
      name: item.name,
      category: item.category,
      placementType: item.placementType,
    })),
    spatialReportSummary: {
      physicallyFeasible: spatialReport.physicallyFeasible,
      overallScore: spatialReport.ergonomics.overallScore ?? 0,
      subScores: {
        ergonomics: Math.round((spatialReport.ergonomics.subScores.physicalClearance ?? 0) * 100),
        circulation:
          spatialReport.ergonomics.subScores.circulation !== null
            ? Math.round(spatialReport.ergonomics.subScores.circulation * 100)
            : null,
        daylight:
          spatialReport.ergonomics.subScores.daylightProximityHeuristic !== null
            ? Math.round(spatialReport.ergonomics.subScores.daylightProximityHeuristic * 100)
            : null,
        spaceUtilization: Math.round((spatialReport.ergonomics.subScores.functionalAccess ?? 0) * 100),
      },
      blockingCollisionCount: spatialReport.summary.blockingCollisionCount,
      blockedDoorCount: spatialReport.summary.blockedDoorCount,
      violations: spatialReport.violations.slice(0, 30).map((v) => ({
        id: v.id,
        category: v.category,
        severity: v.severity,
        message: v.explanation,
        objectIds: [...v.furnitureIds, ...v.openingIds].slice(0, 10),
        metricValue:
          typeof v.actualValue === 'number' && Number.isFinite(v.actualValue)
            ? Number(v.actualValue.toFixed(3))
            : null,
        unit: v.measurementUnit ?? null,
      })),
      circulationSummary: {
        accessibleWalkableRatio: spatialReport.circulation.accessibleWalkableRatio,
        connectedDoorCount: spatialReport.circulation.doorConnectivity.filter((d) => d.connected)
          .length,
        totalDoorCount: spatialReport.doorways.length,
      },
      doorways: spatialReport.doorways.map((d) => ({
        openingId: d.openingId,
        label: d.label,
        status: d.status,
        approachClearDepth: Number(d.approachClearDepth.toFixed(3)),
      })),
      windows: spatialReport.windows.map((w) => ({
        openingId: w.openingId,
        label: w.label,
        physicalObstructionRatio: Number(w.physicalObstructionRatio.toFixed(3)),
        physicallyObstructed: w.physicallyObstructed,
      })),
    },
    optimizationState: {
      presetId: preferences.presetId,
      weights: { ...preferences.weights },
      prioritizeWindowWorkspace: preferences.prioritizeWindowWorkspace,
      requireAllDoorsAccessible: preferences.requireAllDoorsAccessible,
      lockedFurnitureIds: [...lockedFurnitureIds],
      recentCandidates,
    },
  };
}
