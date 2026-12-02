import type {
  SpatialAnalysisConfig,
  SpatialAnalysisReport,
} from '../spatial/types';
import type { ProjectDocument } from '../types/room';

export type OptimizationPresetId =
  | 'balanced'
  | 'open-space'
  | 'circulation'
  | 'daylight-study'
  | 'gentle-refinement';

export interface OptimizationWeights {
  ergonomics: number; // E (default 0.30)
  spaceUtilization: number; // S (default 0.25)
  circulation: number; // C (default 0.20)
  daylightProximity: number; // L (default 0.10)
  userPreferences: number; // P (default 0.15)
}

export interface OptimizationPreferences {
  presetId: OptimizationPresetId;
  weights: OptimizationWeights;
  prioritizeWindowWorkspace: boolean;
  displacementToleranceMeters: number; // Scale constant tau in exp(-delta / tau)
  requireAllDoorsAccessible: boolean;
}

export type OptimizationExecutionMode = 'deterministic-budget' | 'interactive-time-budget';

export interface OptimizationBudget {
  mode: OptimizationExecutionMode;
  maxEvaluations: number;
  maxFullAnalyses: number;
  maxDurationMs: number;
  eliteArchiveSize: number;
  targetDiversityCount: number;
  minPairwiseRmsdM: number;
  minSingleItemChangeM: number;
  progressIntervalMs: number;
  seed: number;
}

export interface AnnealingScheduleConfig {
  initialTemperature: number;
  minTemperature: number;
  coolingRate: number;
  restartCount: number;
  moveProbabilities: {
    translate: number;
    rotate: number;
    wallAnchor: number;
    swapPair: number;
    ensemble: number;
  };
  fineStepMeters: number;
  coarseStepMeters: number;
}

export interface OptimizationConfig {
  budget: OptimizationBudget;
  annealing: AnnealingScheduleConfig;
  snapFinalCandidatesToGrid: boolean;
}

export interface TransformSnapshot {
  position: [number, number, number];
  rotationY: number;
}

export interface UtilitySubScores {
  ergonomics: number; // E in [0, 1]
  spaceUtilization: number; // S in [0, 1]
  circulation: number | null; // C in [0, 1] or null when unavailable (0 doors)
  daylightProximity: number | null; // L in [0, 1] or null when unavailable (0 windows or no targets)
  userPreferences: number; // P in [0, 1]
}

export interface UtilityEvaluation {
  compositeUtility: number; // Weighted normalized U in [0, 1]
  subScores: UtilitySubScores;
  effectiveWeights: OptimizationWeights;
  availableCoverageWeight: number;
  unavailableObjectives: (keyof UtilitySubScores)[];
}

export interface CandidateMoveExplanation {
  furnitureId: string;
  label: string;
  displacementMeters: number;
  rotationDeltaDeg: number;
  summary: string;
}

export interface OptimizationCandidate {
  id: string;
  rank: number;
  isBaseline: boolean;
  seed: number;
  baseRevisionKey: string;
  transforms: Record<string, TransformSnapshot>;
  utility: UtilityEvaluation;
  spatialSummary: {
    physicallyFeasible: boolean;
    ergonomicScore: number | null;
    accessibleWalkableRatio: number | null;
    blockingCollisionCount: number;
    blockedDoorCount: number;
    hardErrorCount: number;
    warningCount: number;
  };
  deltasFromBaseline: {
    utilityDelta: number;
    ergonomicsDelta: number;
    spaceUtilizationDelta: number;
    circulationDelta: number | null;
    daylightDelta: number | null;
    userPreferencesDelta: number;
    ergonomicScoreDelta: number | null;
    accessibleRatioDelta: number | null;
  };
  classification: 'improved' | 'tradeoff' | 'feasilization-repair' | 'baseline';
  explanations: string[];
  moveDetails: CandidateMoveExplanation[];
  diversityFromPreviousMinRmsd: number | null;
}

export type OptimizationOutcomeStatus =
  | 'COMPLETED_WITH_IMPROVEMENTS'
  | 'COMPLETED_WITH_FEASIBLE_ALTERNATIVES'
  | 'NO_IMPROVEMENT_FOUND'
  | 'NO_FEASIBLE_CANDIDATE_FOUND'
  | 'PROVEN_CONSTRAINT_CONFLICT'
  | 'CANCELLED'
  | 'ERROR';

export interface OptimizationDiagnostics {
  seed: number;
  mode: OptimizationExecutionMode;
  terminationReason:
    | 'evaluation-budget-exhausted'
    | 'time-budget-exhausted'
    | 'full-analysis-budget-exhausted'
    | 'proven-infeasible'
    | 'cancelled'
    | 'error';
  totalGenerated: number;
  stage1RejectedBoundsOrLocks: number;
  stage2RejectedCollision: number;
  stage3RejectedDoorway: number;
  stage4EvaluatedProxy: number;
  stage5Shortlisted: number;
  stage6FullAnalyses: number;
  validatedFeasibleCount: number;
  returnedAlternativeCount: number;
  elapsedMs: number;
  timeToFirstFeasibleMs: number | null;
  proxyRankCorrelationNote?: string;
  infeasibilityReasons: string[];
}

export interface OptimizationRequest {
  requestId: string;
  baseRevisionKey: string;
  projectSnapshot: ProjectDocument;
  spatialConfig: SpatialAnalysisConfig;
  optimizationConfig: OptimizationConfig;
  preferences: OptimizationPreferences;
  lockedFurnitureIds: string[];
}

export interface OptimizationProgress {
  requestId: string;
  baseRevisionKey: string;
  evaluatedCount: number;
  maxEvaluations: number;
  feasibleFound: number;
  bestUtilitySoFar: number | null;
  elapsedMs: number;
  phase: 'preflight' | 'seeding' | 'annealing' | 'validating' | 'ranking';
}

export interface OptimizationResult {
  requestId: string;
  baseRevisionKey: string;
  status: OptimizationOutcomeStatus;
  message: string;
  baselineCandidate: OptimizationCandidate | null;
  baselineReport: SpatialAnalysisReport;
  recommendations: OptimizationCandidate[];
  diagnostics: OptimizationDiagnostics;
  error?: string;
}

export type OptimizerWorkerInMessage =
  | { type: 'START'; payload: OptimizationRequest }
  | { type: 'CANCEL'; requestId: string };

export type OptimizerWorkerOutMessage =
  | { type: 'PROGRESS'; payload: OptimizationProgress }
  | { type: 'COMPLETED'; payload: OptimizationResult }
  | { type: 'CANCELLED'; requestId: string; diagnostics?: OptimizationDiagnostics }
  | { type: 'ERROR'; requestId: string; error: string };
