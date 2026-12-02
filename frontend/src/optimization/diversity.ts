import { getCatalogItem } from '../catalog/furnitureCatalog';
import type { SpatialAnalysisReport } from '../spatial/types';
import type { FurnitureInstance, ProjectDocument } from '../types/room';
import type {
  CandidateMoveExplanation,
  OptimizationCandidate,
  TransformSnapshot,
} from './types';
import { wrappedAngularDifferenceRad } from './utility';

function isOrientationSymmetricPi(catalogId: string): boolean {
  return catalogId === 'area_rug' || catalogId === 'potted_plant' || catalogId === 'table_lamp';
}

/**
 * Computes pairwise layout diversity between two root transform maps over movable root
 * furniture only, combining translation displacement and symmetry-aware yaw difference:
 * returns both RMSD across movable items and max single-item change so averaging across
 * large inventories never conceals a distinct single-item change.
 */
export function computeLayoutDiversityMetrics(params: {
  transformsA: Record<string, TransformSnapshot>;
  transformsB: Record<string, TransformSnapshot>;
  movableItems: FurnitureInstance[];
}): { rmsdM: number; maxSingleChangeM: number } {
  const { transformsA, transformsB, movableItems } = params;
  if (movableItems.length === 0) return { rmsdM: 0, maxSingleChangeM: 0 };

  let sumSq = 0;
  let maxSingleChangeM = 0;

  for (const item of movableItems) {
    const a = transformsA[item.id];
    const b = transformsB[item.id];
    if (!a || !b) continue;
    const dist = Math.hypot(a.position[0] - b.position[0], a.position[2] - b.position[2]);
    let ang = wrappedAngularDifferenceRad(a.rotationY, b.rotationY);
    if (isOrientationSymmetricPi(item.catalogId)) {
      ang = Math.min(ang, Math.abs(Math.PI - ang));
    }
    const equiv = Math.hypot(dist, 0.35 * ang);
    sumSq += equiv * equiv;
    if (equiv > maxSingleChangeM) maxSingleChangeM = equiv;
  }

  return {
    rmsdM: Math.round(Math.sqrt(sumSq / movableItems.length) * 1000) / 1000,
    maxSingleChangeM: Math.round(maxSingleChangeM * 1000) / 1000,
  };
}

/**
 * Selects up to `targetCount` diverse, strictly feasible candidates without duplicating
 * near-identical arrangements.
 */
export function selectDiverseCandidates(params: {
  validated: OptimizationCandidate[];
  movableItems: FurnitureInstance[];
  targetCount: number;
  minRmsdM: number;
  minSingleChangeM: number;
}): OptimizationCandidate[] {
  const { validated, movableItems, targetCount, minRmsdM, minSingleChangeM } = params;
  const sorted = [...validated].sort(
    (a, b) => b.utility.compositeUtility - a.utility.compositeUtility,
  );

  const selected: OptimizationCandidate[] = [];
  for (const cand of sorted) {
    if (selected.length >= targetCount) break;
    let minDist = Infinity;
    let distinctFromAll = true;

    for (const prev of selected) {
      const div = computeLayoutDiversityMetrics({
        transformsA: cand.transforms,
        transformsB: prev.transforms,
        movableItems,
      });
      if (div.rmsdM < minDist) minDist = div.rmsdM;
      if (div.rmsdM < minRmsdM && div.maxSingleChangeM < minSingleChangeM) {
        distinctFromAll = false;
        break;
      }
    }

    if (distinctFromAll) {
      selected.push({
        ...cand,
        rank: selected.length + 1,
        diversityFromPreviousMinRmsd:
          selected.length === 0 ? null : Math.round(minDist * 1000) / 1000,
      });
    }
  }

  return selected;
}

/**
 * Generates factual deterministic explanations strictly from measured geometry deltas
 * and before/after spatial reports (never fabricating unsupported claims).
 */
export function buildCandidateExplanations(params: {
  baselineProject: ProjectDocument;
  baselineReport: SpatialAnalysisReport;
  candidateProject: ProjectDocument;
  candidateReport: SpatialAnalysisReport;
  movableItems: FurnitureInstance[];
  effectiveLockedIds: Set<string>;
}): { explanations: string[]; moveDetails: CandidateMoveExplanation[] } {
  const {
    baselineProject,
    baselineReport,
    candidateProject,
    candidateReport,
    movableItems,
    effectiveLockedIds,
  } = params;

  const baseById = new Map(baselineProject.furniture.map((f) => [f.id, f]));
  const candById = new Map(candidateProject.furniture.map((f) => [f.id, f]));
  const moveDetails: CandidateMoveExplanation[] = [];

  for (const item of movableItems) {
    const b = baseById.get(item.id);
    const c = candById.get(item.id);
    if (!b || !c) continue;
    const dist = Math.hypot(c.position[0] - b.position[0], c.position[2] - b.position[2]);
    const angDeg = Math.round((wrappedAngularDifferenceRad(c.rotationY, b.rotationY) * 180) / Math.PI);
    if (dist < 0.03 && angDeg < 5) continue;

    const parts: string[] = [];
    if (dist >= 0.03) parts.push(`moved ${dist.toFixed(2)} m`);
    if (angDeg >= 5) parts.push(`rotated ${angDeg}°`);
    moveDetails.push({
      furnitureId: item.id,
      label: item.label,
      displacementMeters: Math.round(dist * 100) / 100,
      rotationDeltaDeg: angDeg,
      summary: `${item.label} ${parts.join(' and ')}`,
    });
  }

  moveDetails.sort((a, b) => b.displacementMeters - a.displacementMeters);

  const explanations: string[] = [];
  if (!baselineReport.physicallyFeasible && candidateReport.physicallyFeasible) {
    explanations.push(
      `Resolves ${baselineReport.summary.blockingCollisionCount} hard physical conflict(s) cleanly.`,
    );
  }
  const baseRatio = baselineReport.circulation.accessibleWalkableRatio;
  const candRatio = candidateReport.circulation.accessibleWalkableRatio;
  if (baseRatio !== null && candRatio !== null) {
    const diffPct = Math.round((candRatio - baseRatio) * 100);
    if (diffPct >= 2) {
      explanations.push(
        `Accessible walkable floor increased by +${diffPct}% (${Math.round(candRatio * 100)}% total).`,
      );
    } else if (diffPct <= -2) {
      explanations.push(
        `Trade-off: accessible walkable floor changed by ${diffPct}% (${Math.round(candRatio * 100)}%).`,
      );
    }
  }
  if (
    baselineReport.circulation.blockedDoorIds.length >
    candidateReport.circulation.blockedDoorIds.length
  ) {
    explanations.push('Cleared doorway approach obstruction for unobstructed room entry.');
  }
  if (effectiveLockedIds.size > 0) {
    const lockedLabels = baselineProject.furniture
      .filter((f) => effectiveLockedIds.has(f.id) && getCatalogItem(f.catalogId)?.placementType === 'floor' && !f.supportId)
      .map((f) => f.label);
    if (lockedLabels.length > 0) {
      explanations.push(`Preserved locked item(s): ${lockedLabels.slice(0, 3).join(', ')}.`);
    }
  }
  for (const m of moveDetails.slice(0, 3)) {
    explanations.push(`${m.summary}.`);
  }

  return { explanations, moveDetails };
}
