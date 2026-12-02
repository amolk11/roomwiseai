import type {
  OptimizationBudget,
  OptimizationConfig,
  OptimizationPreferences,
  OptimizationPresetId,
  OptimizationWeights,
} from './types';

export const OPTIMIZATION_PRESETS: Record<
  OptimizationPresetId,
  {
    id: OptimizationPresetId;
    label: string;
    description: string;
    weights: OptimizationWeights;
    prioritizeWindowWorkspace: boolean;
    displacementToleranceMeters: number;
  }
> = {
  balanced: {
    id: 'balanced',
    label: 'Balanced Ergonomics',
    description: 'Balances access clearances, open floor space, circulation, daylight, and stability.',
    weights: {
      ergonomics: 0.3,
      spaceUtilization: 0.25,
      circulation: 0.2,
      daylightProximity: 0.1,
      userPreferences: 0.15,
    },
    prioritizeWindowWorkspace: false,
    displacementToleranceMeters: 1.8,
  },
  'open-space': {
    id: 'open-space',
    label: 'Maximize Open Space',
    description: 'Prioritizes a large contiguous open floor area and wall-aligned storage.',
    weights: {
      ergonomics: 0.22,
      spaceUtilization: 0.42,
      circulation: 0.2,
      daylightProximity: 0.06,
      userPreferences: 0.1,
    },
    prioritizeWindowWorkspace: false,
    displacementToleranceMeters: 2.2,
  },
  circulation: {
    id: 'circulation',
    label: 'Clear Circulation Priority',
    description: 'Prioritizes unobstructed doorway corridors and direct paths to all zones.',
    weights: {
      ergonomics: 0.24,
      spaceUtilization: 0.18,
      circulation: 0.4,
      daylightProximity: 0.08,
      userPreferences: 0.1,
    },
    prioritizeWindowWorkspace: false,
    displacementToleranceMeters: 2.0,
  },
  'daylight-study': {
    id: 'daylight-study',
    label: 'Daylight & Study Focus',
    description: 'Prioritizes desk and seating proximity near clear window glazing.',
    weights: {
      ergonomics: 0.26,
      spaceUtilization: 0.18,
      circulation: 0.18,
      daylightProximity: 0.28,
      userPreferences: 0.1,
    },
    prioritizeWindowWorkspace: true,
    displacementToleranceMeters: 2.0,
  },
  'gentle-refinement': {
    id: 'gentle-refinement',
    label: 'Gentle Refinement',
    description: 'Resolves tightness and improves flow while keeping items close to current spots.',
    weights: {
      ergonomics: 0.28,
      spaceUtilization: 0.18,
      circulation: 0.18,
      daylightProximity: 0.08,
      userPreferences: 0.28,
    },
    prioritizeWindowWorkspace: false,
    displacementToleranceMeters: 0.85,
  },
};

export const DEFAULT_OPTIMIZATION_PREFERENCES: OptimizationPreferences = {
  presetId: 'balanced',
  weights: { ...OPTIMIZATION_PRESETS.balanced.weights },
  prioritizeWindowWorkspace: false,
  displacementToleranceMeters: OPTIMIZATION_PRESETS.balanced.displacementToleranceMeters,
  requireAllDoorsAccessible: true,
};

export const DEFAULT_OPTIMIZATION_BUDGET: OptimizationBudget = {
  mode: 'interactive-time-budget',
  maxEvaluations: 1200,
  maxFullAnalyses: 32,
  maxDurationMs: 1500,
  eliteArchiveSize: 24,
  targetDiversityCount: 4,
  minPairwiseRmsdM: 0.45,
  minSingleItemChangeM: 0.35,
  progressIntervalMs: 100,
  seed: 20260501,
};

export const DEFAULT_OPTIMIZATION_CONFIG: OptimizationConfig = {
  budget: { ...DEFAULT_OPTIMIZATION_BUDGET },
  annealing: {
    initialTemperature: 0.14,
    minTemperature: 0.004,
    coolingRate: 0.992,
    restartCount: 4,
    moveProbabilities: {
      translate: 0.42,
      rotate: 0.18,
      wallAnchor: 0.18,
      swapPair: 0.1,
      ensemble: 0.12,
    },
    fineStepMeters: 0.35,
    coarseStepMeters: 0.85,
  },
  snapFinalCandidatesToGrid: true,
};

export function createPreferencesFromPreset(
  presetId: OptimizationPresetId,
  requireAllDoorsAccessible = true,
): OptimizationPreferences {
  const p = OPTIMIZATION_PRESETS[presetId];
  return {
    presetId,
    weights: { ...p.weights },
    prioritizeWindowWorkspace: p.prioritizeWindowWorkspace,
    displacementToleranceMeters: p.displacementToleranceMeters,
    requireAllDoorsAccessible,
  };
}
