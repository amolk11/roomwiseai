import { analyzeRoomSpatial } from '../spatial/analyzeRoom';
import type { SpatialAnalysisReport } from '../spatial/types';
import { runSeededAnnealingSearch } from './annealing';
import { buildGreedyFeasibleSeed } from './candidateGenerator';
import {
  applyTransformsToProject,
  expandEffectiveLockedIds,
  extractRootTransforms,
  getMovableRootFurniture,
  preflightConstraintCheck,
  validateCandidateAuthoritative,
} from './constraints';
import {
  buildCandidateExplanations,
  computeLayoutDiversityMetrics,
  selectDiverseCandidates,
} from './diversity';
import { SeededPRNG } from './prng';
import type {
  OptimizationCandidate,
  OptimizationDiagnostics,
  OptimizationOutcomeStatus,
  OptimizationProgress,
  OptimizationRequest,
  OptimizationResult,
  TransformSnapshot,
} from './types';
import { evaluateFullMultiObjectiveUtility, validateAndNormalizeWeights } from './utility';

function round4(v: number): number {
  return Math.round(v * 10000) / 10000;
}

function buildCandidateRecord(params: {
  id: string;
  isBaseline: boolean;
  seed: number;
  baseRevisionKey: string;
  transforms: Record<string, TransformSnapshot>;
  baselineProject: OptimizationRequest['projectSnapshot'];
  baselineReport: SpatialAnalysisReport;
  baselineUtility: ReturnType<typeof evaluateFullMultiObjectiveUtility>;
  candidateProject: OptimizationRequest['projectSnapshot'];
  candidateReport: SpatialAnalysisReport;
  candidateUtility: ReturnType<typeof evaluateFullMultiObjectiveUtility>;
  movableItems: ReturnType<typeof getMovableRootFurniture>;
  effectiveLockedIds: Set<string>;
}): OptimizationCandidate {
  const {
    id,
    isBaseline,
    seed,
    baseRevisionKey,
    transforms,
    baselineProject,
    baselineReport,
    baselineUtility,
    candidateProject,
    candidateReport,
    candidateUtility,
    movableItems,
    effectiveLockedIds,
  } = params;

  const { explanations, moveDetails } = isBaseline
    ? { explanations: ['Current room arrangement baseline.'], moveDetails: [] }
    : buildCandidateExplanations({
        baselineProject,
        baselineReport,
        candidateProject,
        candidateReport,
        movableItems,
        effectiveLockedIds,
      });

  const uDelta = round4(
    candidateUtility.compositeUtility - baselineUtility.compositeUtility,
  );
  const eDelta = round4(
    candidateUtility.subScores.ergonomics - baselineUtility.subScores.ergonomics,
  );
  const sDelta = round4(
    candidateUtility.subScores.spaceUtilization - baselineUtility.subScores.spaceUtilization,
  );
  const cDelta =
    candidateUtility.subScores.circulation !== null &&
    baselineUtility.subScores.circulation !== null
      ? round4(
          candidateUtility.subScores.circulation - baselineUtility.subScores.circulation,
        )
      : null;
  const lDelta =
    candidateUtility.subScores.daylightProximity !== null &&
    baselineUtility.subScores.daylightProximity !== null
      ? round4(
          candidateUtility.subScores.daylightProximity -
            baselineUtility.subScores.daylightProximity,
        )
      : null;
  const pDelta = round4(
    candidateUtility.subScores.userPreferences - baselineUtility.subScores.userPreferences,
  );

  const baseScore = baselineReport.ergonomics.overallScore;
  const candScore = candidateReport.ergonomics.overallScore;
  const baseRatio = baselineReport.circulation.accessibleWalkableRatio;
  const candRatio = candidateReport.circulation.accessibleWalkableRatio;

  let classification: OptimizationCandidate['classification'] = 'tradeoff';
  if (isBaseline) {
    classification = 'baseline';
  } else if (!baselineReport.physicallyFeasible && candidateReport.physicallyFeasible) {
    classification = 'feasilization-repair';
  } else if (uDelta > 0.002) {
    classification = 'improved';
  }

  return {
    id,
    rank: isBaseline ? 0 : 1,
    isBaseline,
    seed,
    baseRevisionKey,
    transforms,
    utility: candidateUtility,
    spatialSummary: {
      physicallyFeasible: candidateReport.physicallyFeasible,
      ergonomicScore: candScore,
      accessibleWalkableRatio: candRatio,
      blockingCollisionCount: candidateReport.summary.blockingCollisionCount,
      blockedDoorCount: candidateReport.summary.blockedDoorCount,
      hardErrorCount: candidateReport.summary.hardErrorCount,
      warningCount: candidateReport.summary.warningCount,
    },
    deltasFromBaseline: {
      utilityDelta: uDelta,
      ergonomicsDelta: eDelta,
      spaceUtilizationDelta: sDelta,
      circulationDelta: cDelta,
      daylightDelta: lDelta,
      userPreferencesDelta: pDelta,
      ergonomicScoreDelta:
        baseScore !== null && candScore !== null ? candScore - baseScore : null,
      accessibleRatioDelta:
        baseRatio !== null && candRatio !== null ? round4(candRatio - baseRatio) : null,
    },
    classification,
    explanations,
    moveDetails,
    diversityFromPreviousMinRmsd: null,
  };
}

/**
 * Orchestrates the complete 7-stage layout optimization pipeline:
 * Preflight -> Multi-start greedy seeding -> Seeded simulated annealing ->
 * Stage 6 authoritative spatial validation -> Stage 7 RMSD diversity ranking.
 */
export async function executeStagedLayoutOptimization(
  request: OptimizationRequest,
  hooks?: {
    isCancelled?: () => boolean;
    onProgress?: (progress: OptimizationProgress) => void;
    yieldCooperative?: () => Promise<void>;
  },
): Promise<OptimizationResult> {
  const startTimeMs = performance.now();
  const isCancelled = hooks?.isCancelled ?? (() => false);
  const {
    requestId,
    baseRevisionKey,
    projectSnapshot,
    spatialConfig,
    optimizationConfig,
    preferences,
    lockedFurnitureIds,
  } = request;

  const budget = optimizationConfig.budget;
  const prng = new SeededPRNG(budget.seed);
  const baselineReport = analyzeRoomSpatial(projectSnapshot, spatialConfig, { computePaths: true });
  const effectiveLockedIds = expandEffectiveLockedIds(projectSnapshot, lockedFurnitureIds);
  const movableItems = getMovableRootFurniture(projectSnapshot, effectiveLockedIds);
  const movableRootIds = new Set(movableItems.map((m) => m.id));
  const baselineTransforms = extractRootTransforms(projectSnapshot);

  const baselineUtility = evaluateFullMultiObjectiveUtility({
    baselineProject: projectSnapshot,
    candidateProject: projectSnapshot,
    report: baselineReport,
    movableRootIds,
    preferences,
  });

  const baselineCandidate = buildCandidateRecord({
    id: 'opt-baseline',
    isBaseline: true,
    seed: budget.seed,
    baseRevisionKey,
    transforms: baselineTransforms,
    baselineProject: projectSnapshot,
    baselineReport,
    baselineUtility,
    candidateProject: projectSnapshot,
    candidateReport: baselineReport,
    candidateUtility: baselineUtility,
    movableItems,
    effectiveLockedIds,
  });

  // Weight validation guard
  const weightCheck = validateAndNormalizeWeights(preferences.weights, {
    ergonomics: true,
    spaceUtilization: true,
    circulation: baselineUtility.subScores.circulation !== null,
    daylightProximity: baselineUtility.subScores.daylightProximity !== null,
    userPreferences: true,
  });
  if (!weightCheck.valid) {
    return {
      requestId,
      baseRevisionKey,
      status: 'ERROR',
      message: 'All applicable objective weights cannot be zero.',
      baselineCandidate,
      baselineReport,
      recommendations: [],
      diagnostics: {
        seed: budget.seed,
        mode: budget.mode,
        terminationReason: 'error',
        totalGenerated: 0,
        stage1RejectedBoundsOrLocks: 0,
        stage2RejectedCollision: 0,
        stage3RejectedDoorway: 0,
        stage4EvaluatedProxy: 0,
        stage5Shortlisted: 0,
        stage6FullAnalyses: 0,
        validatedFeasibleCount: baselineReport.physicallyFeasible ? 1 : 0,
        returnedAlternativeCount: 0,
        elapsedMs: Math.round(performance.now() - startTimeMs),
        timeToFirstFeasibleMs: null,
        infeasibilityReasons: ['Invalid zero objective weights.'],
      },
      error: 'At least one applicable objective weight must be positive.',
    };
  }

  hooks?.onProgress?.({
    requestId,
    baseRevisionKey,
    evaluatedCount: 0,
    maxEvaluations: budget.maxEvaluations,
    feasibleFound: 0,
    bestUtilitySoFar: null,
    elapsedMs: Math.round(performance.now() - startTimeMs),
    phase: 'preflight',
  });

  // 1. Preflight proven constraint conflict check
  const preflight = preflightConstraintCheck({
    project: projectSnapshot,
    effectiveLockedIds,
    spatialConfig,
    requireAllDoorsAccessible: preferences.requireAllDoorsAccessible,
  });
  if (preflight.provenConflict) {
    return {
      requestId,
      baseRevisionKey,
      status: 'PROVEN_CONSTRAINT_CONFLICT',
      message: preflight.reasons[0] ?? 'Immutable architecture or locked furniture conflict.',
      baselineCandidate,
      baselineReport,
      recommendations: [],
      diagnostics: {
        seed: budget.seed,
        mode: budget.mode,
        terminationReason: 'proven-infeasible',
        totalGenerated: 0,
        stage1RejectedBoundsOrLocks: 0,
        stage2RejectedCollision: 0,
        stage3RejectedDoorway: 0,
        stage4EvaluatedProxy: 0,
        stage5Shortlisted: 0,
        stage6FullAnalyses: 0,
        validatedFeasibleCount: 0,
        returnedAlternativeCount: 0,
        elapsedMs: Math.round(performance.now() - startTimeMs),
        timeToFirstFeasibleMs: null,
        infeasibilityReasons: preflight.reasons,
      },
    };
  }

  if (movableItems.length === 0) {
    const feasibleBaseline =
      baselineReport.physicallyFeasible &&
      (!preferences.requireAllDoorsAccessible || baselineReport.circulation.blockedDoorIds.length === 0);
    return {
      requestId,
      baseRevisionKey,
      status: feasibleBaseline ? 'NO_IMPROVEMENT_FOUND' : 'PROVEN_CONSTRAINT_CONFLICT',
      message: feasibleBaseline
        ? 'No better layout was found within the current search budget (all floor furniture is locked).'
        : 'All floor furniture is locked while physical conflicts remain.',
      baselineCandidate,
      baselineReport,
      recommendations: [],
      diagnostics: {
        seed: budget.seed,
        mode: budget.mode,
        terminationReason: feasibleBaseline ? 'evaluation-budget-exhausted' : 'proven-infeasible',
        totalGenerated: 0,
        stage1RejectedBoundsOrLocks: 0,
        stage2RejectedCollision: 0,
        stage3RejectedDoorway: 0,
        stage4EvaluatedProxy: 0,
        stage5Shortlisted: 0,
        stage6FullAnalyses: 0,
        validatedFeasibleCount: feasibleBaseline ? 1 : 0,
        returnedAlternativeCount: 0,
        elapsedMs: Math.round(performance.now() - startTimeMs),
        timeToFirstFeasibleMs: null,
        infeasibilityReasons: feasibleBaseline
          ? []
          : ['All floor furniture items are locked while baseline conflicts exist.'],
      },
    };
  }

  // 2. Constructive greedy multi-start seeding (supports escaping invalid baselines!)
  hooks?.onProgress?.({
    requestId,
    baseRevisionKey,
    evaluatedCount: 0,
    maxEvaluations: budget.maxEvaluations,
    feasibleFound: 0,
    bestUtilitySoFar: null,
    elapsedMs: Math.round(performance.now() - startTimeMs),
    phase: 'seeding',
  });

  const initialSeeds: Record<string, TransformSnapshot>[] = [];
  const baselineAuth = validateCandidateAuthoritative({
    candidate: projectSnapshot,
    spatialConfig,
    requireAllDoorsAccessible: preferences.requireAllDoorsAccessible,
  });
  if (baselineAuth.feasible) {
    initialSeeds.push(baselineTransforms);
  }

  for (let s = 0; s < Math.max(2, optimizationConfig.annealing.restartCount); s++) {
    if (isCancelled()) break;
    const greedy = buildGreedyFeasibleSeed({
      project: projectSnapshot,
      effectiveLockedIds,
      spatialConfig,
      requireAllDoorsAccessible: preferences.requireAllDoorsAccessible,
      prng,
      preferKeepCurrent: s === 0,
    });
    if (greedy.ok) {
      initialSeeds.push(greedy.transforms);
    }
  }

  // 3. Seeded simulated annealing over Stage 1–4 gates
  const { archive, counters } = await runSeededAnnealingSearch({
    baselineProject: projectSnapshot,
    initialSeeds,
    movableItems,
    movableRootIds,
    effectiveLockedIds,
    spatialConfig,
    optConfig: optimizationConfig,
    preferences,
    prng,
    startTimeMs,
    isCancelled,
    yieldCooperative: hooks?.yieldCooperative,
    onProgress: (evaluatedCount, feasibleFound, bestProxy) => {
      hooks?.onProgress?.({
        requestId,
        baseRevisionKey,
        evaluatedCount,
        maxEvaluations: budget.maxEvaluations,
        feasibleFound,
        bestUtilitySoFar: bestProxy,
        elapsedMs: Math.round(performance.now() - startTimeMs),
        phase: 'annealing',
      });
    },
  });

  if (isCancelled() || counters.terminationReason === 'cancelled') {
    return {
      requestId,
      baseRevisionKey,
      status: 'CANCELLED',
      message: 'Optimization cancelled by user.',
      baselineCandidate,
      baselineReport,
      recommendations: [],
      diagnostics: {
        seed: budget.seed,
        mode: budget.mode,
        ...counters,
        terminationReason: 'cancelled',
        stage5Shortlisted: archive.length,
        stage6FullAnalyses: 0,
        validatedFeasibleCount: 0,
        returnedAlternativeCount: 0,
        elapsedMs: Math.round(performance.now() - startTimeMs),
        timeToFirstFeasibleMs: null,
        infeasibilityReasons: [],
      },
    };
  }

  // 4. Stage 6 Authoritative Full Spatial Validation (up to maxFullAnalyses)
  hooks?.onProgress?.({
    requestId,
    baseRevisionKey,
    evaluatedCount: counters.totalGenerated,
    maxEvaluations: budget.maxEvaluations,
    feasibleFound: archive.length,
    bestUtilitySoFar: archive[0]?.proxyUtility ?? null,
    elapsedMs: Math.round(performance.now() - startTimeMs),
    phase: 'validating',
  });

  const validatedCandidates: OptimizationCandidate[] = [];
  let fullAnalyses = 0;
  let timeToFirstFeasibleMs: number | null = null;
  const maxFull = Math.min(budget.maxFullAnalyses, archive.length);

  for (let i = 0; i < maxFull; i++) {
    if (isCancelled()) break;
    const entry = archive[i]!;
    const candDoc = applyTransformsToProject(projectSnapshot, entry.transforms, effectiveLockedIds);
    fullAnalyses++;
    const auth = validateCandidateAuthoritative({
      candidate: candDoc,
      spatialConfig,
      requireAllDoorsAccessible: preferences.requireAllDoorsAccessible,
    });
    if (!auth.feasible) continue;

    if (timeToFirstFeasibleMs === null) {
      timeToFirstFeasibleMs = Math.round(performance.now() - startTimeMs);
    }

    // Skip trivial baseline clone when baseline is already feasible
    if (baselineAuth.feasible) {
      const divFromBase = computeLayoutDiversityMetrics({
        transformsA: entry.transforms,
        transformsB: baselineTransforms,
        movableItems,
      });
      if (
        divFromBase.rmsdM < Math.min(0.18, budget.minPairwiseRmsdM * 0.4) &&
        divFromBase.maxSingleChangeM < 0.2
      ) {
        continue;
      }
    }

    const candUtility = evaluateFullMultiObjectiveUtility({
      baselineProject: projectSnapshot,
      candidateProject: candDoc,
      report: auth.report,
      movableRootIds,
      preferences,
    });

    validatedCandidates.push(
      buildCandidateRecord({
        id: `opt-cand-${budget.seed}-${i + 1}`,
        isBaseline: false,
        seed: budget.seed,
        baseRevisionKey,
        transforms: entry.transforms,
        baselineProject: projectSnapshot,
        baselineReport,
        baselineUtility,
        candidateProject: candDoc,
        candidateReport: auth.report,
        candidateUtility: candUtility,
        movableItems,
        effectiveLockedIds,
      }),
    );
  }

  // 5. Stage 7 RMSD Diversity Selection & Outcome Classification
  const diverse = selectDiverseCandidates({
    validated: validatedCandidates,
    movableItems,
    targetCount: budget.targetDiversityCount,
    minRmsdM: budget.minPairwiseRmsdM,
    minSingleChangeM: budget.minSingleItemChangeM,
  });

  const hasImprovement = diverse.some(
    (c) =>
      c.deltasFromBaseline.utilityDelta > 0.002 ||
      (!baselineReport.physicallyFeasible && c.spatialSummary.physicallyFeasible),
  );

  let status: OptimizationOutcomeStatus;
  let message: string;
  if (diverse.length === 0) {
    if (baselineAuth.feasible) {
      status = 'NO_IMPROVEMENT_FOUND';
      message = 'No better layout was found within the current search budget.';
    } else {
      status = 'NO_FEASIBLE_CANDIDATE_FOUND';
      message =
        'Search budget exhausted without finding a collision-free feasible layout. Try unlocking additional furniture or widening the room.';
    }
  } else if (hasImprovement) {
    status = 'COMPLETED_WITH_IMPROVEMENTS';
    message = `Generated ${diverse.length} feasible layout recommendation${diverse.length === 1 ? '' : 's'} improving room utility.`;
  } else {
    status = 'COMPLETED_WITH_FEASIBLE_ALTERNATIVES';
    message = `Generated ${diverse.length} distinct feasible trade-off arrangement${diverse.length === 1 ? '' : 's'}.`;
  }

  const diagnostics: OptimizationDiagnostics = {
    seed: budget.seed,
    mode: budget.mode,
    ...counters,
    stage5Shortlisted: archive.length,
    stage6FullAnalyses: fullAnalyses,
    validatedFeasibleCount: validatedCandidates.length,
    returnedAlternativeCount: diverse.length,
    elapsedMs: Math.round(performance.now() - startTimeMs),
    timeToFirstFeasibleMs,
    infeasibilityReasons: [],
  };

  return {
    requestId,
    baseRevisionKey,
    status,
    message,
    baselineCandidate,
    baselineReport,
    recommendations: diverse,
    diagnostics,
  };
}
