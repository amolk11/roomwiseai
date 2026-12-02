import {
  evaluateDoorwayZones,
  evaluateFurnitureClearanceZones,
  evaluateWindowZones,
} from '../spatial/clearances';
import type { SpatialAnalysisConfig } from '../spatial/types';
import type { FurnitureInstance, ProjectDocument } from '../types/room';
import {
  applyTransformsToProject,
  validateCandidateFastStages,
} from './constraints';
import { computeLayoutDiversityMetrics } from './diversity';
import { proposeNeighborTransforms, snapTransformsToGrid } from './neighborhood';
import type { SeededPRNG } from './prng';
import type {
  OptimizationBudget,
  OptimizationConfig,
  OptimizationPreferences,
  TransformSnapshot,
} from './types';
import { evaluateFastProxyUtility } from './utility';

export interface EliteArchiveEntry {
  transforms: Record<string, TransformSnapshot>;
  proxyUtility: number;
}

export interface AnnealingStageCounters {
  totalGenerated: number;
  stage1RejectedBoundsOrLocks: number;
  stage2RejectedCollision: number;
  stage3RejectedDoorway: number;
  stage4EvaluatedProxy: number;
  terminationReason:
    | 'evaluation-budget-exhausted'
    | 'time-budget-exhausted'
    | 'cancelled';
}

function insertIntoEliteArchive(
  archive: EliteArchiveEntry[],
  entry: EliteArchiveEntry,
  movableItems: FurnitureInstance[],
  maxSize: number,
): void {
  // Replace nearly identical entry if proxyUtility improved, otherwise add if distinct enough
  for (let i = 0; i < archive.length; i++) {
    const existing = archive[i]!;
    const div = computeLayoutDiversityMetrics({
      transformsA: entry.transforms,
      transformsB: existing.transforms,
      movableItems,
    });
    if (div.rmsdM < 0.22 && div.maxSingleChangeM < 0.25) {
      if (entry.proxyUtility > existing.proxyUtility) {
        archive[i] = entry;
      }
      return;
    }
  }

  archive.push(entry);
  archive.sort((a, b) => b.proxyUtility - a.proxyUtility);
  if (archive.length > maxSize) {
    archive.length = maxSize;
  }
}

/**
 * Multi-start seeded simulated annealing over feasible layouts using fast Stage 1–4
 * filtering and elite diverse archiving. Calls `onStep` every evaluation batch for
 * budget checks, progress events, and cooperative worker yielding.
 */
export async function runSeededAnnealingSearch(params: {
  baselineProject: ProjectDocument;
  initialSeeds: Record<string, TransformSnapshot>[];
  movableItems: FurnitureInstance[];
  movableRootIds: Set<string>;
  effectiveLockedIds: Set<string>;
  spatialConfig: SpatialAnalysisConfig;
  optConfig: OptimizationConfig;
  preferences: OptimizationPreferences;
  prng: SeededPRNG;
  startTimeMs: number;
  isCancelled: () => boolean;
  onProgress?: (evaluated: number, feasibleEliteCount: number, bestProxy: number | null) => void;
  yieldCooperative?: () => Promise<void>;
}): Promise<{ archive: EliteArchiveEntry[]; counters: AnnealingStageCounters }> {
  const {
    baselineProject,
    initialSeeds,
    movableItems,
    movableRootIds,
    effectiveLockedIds,
    spatialConfig,
    optConfig,
    preferences,
    prng,
    startTimeMs,
    isCancelled,
    onProgress,
    yieldCooperative,
  } = params;

  const budget: OptimizationBudget = optConfig.budget;
  const schedule = optConfig.annealing;
  const archive: EliteArchiveEntry[] = [];
  const counters: AnnealingStageCounters = {
    totalGenerated: 0,
    stage1RejectedBoundsOrLocks: 0,
    stage2RejectedCollision: 0,
    stage3RejectedDoorway: 0,
    stage4EvaluatedProxy: 0,
    terminationReason: 'evaluation-budget-exhausted',
  };

  if (initialSeeds.length === 0 || movableItems.length === 0) {
    return { archive, counters };
  }

  const evalSeed = (transforms: Record<string, TransformSnapshot>): number | null => {
    counters.totalGenerated++;
    const candDoc = applyTransformsToProject(baselineProject, transforms, effectiveLockedIds);
    const fast = validateCandidateFastStages({
      candidate: candDoc,
      spatialConfig,
      requireAllDoorsAccessible: preferences.requireAllDoorsAccessible,
    });
    if (!fast.ok) {
      if (fast.failedStage === 1) counters.stage1RejectedBoundsOrLocks++;
      else if (fast.failedStage === 2) counters.stage2RejectedCollision++;
      else if (fast.failedStage === 3) counters.stage3RejectedDoorway++;
      return null;
    }

    const obbMap = fast.obbMap!;
    const furnitureZones = evaluateFurnitureClearanceZones(candDoc, obbMap, spatialConfig);
    const { doorwayZones } = evaluateDoorwayZones(candDoc, obbMap, spatialConfig);
    const { details: windowDetails } = evaluateWindowZones(candDoc, obbMap, spatialConfig);

    counters.stage4EvaluatedProxy++;
    return evaluateFastProxyUtility({
      baselineProject,
      candidateProject: candDoc,
      furnitureZones,
      doorwayZones,
      windowDetails,
      movableRootIds,
      preferences,
    });
  };

  // Seed initial archive from feasible constructive starts
  const evaluatedStarts: EliteArchiveEntry[] = [];
  for (const seedTransforms of initialSeeds) {
    const score = evalSeed(seedTransforms);
    if (score !== null) {
      const entry = { transforms: seedTransforms, proxyUtility: score };
      evaluatedStarts.push(entry);
      insertIntoEliteArchive(archive, entry, movableItems, budget.eliteArchiveSize);
    }
  }

  if (evaluatedStarts.length === 0) {
    return { archive, counters };
  }

  const perRestartBudget = Math.max(
    1,
    Math.floor((budget.maxEvaluations - counters.totalGenerated) / Math.max(1, schedule.restartCount)),
  );
  let lastProgressMs = startTimeMs;

  for (let restart = 0; restart < schedule.restartCount; restart++) {
    const startEntry = evaluatedStarts[restart % evaluatedStarts.length]!;
    let currentTransforms = startEntry.transforms;
    let currentProxy = startEntry.proxyUtility;
    let temperature = schedule.initialTemperature;

    for (let step = 0; step < perRestartBudget; step++) {
      if (isCancelled()) {
        counters.terminationReason = 'cancelled';
        return { archive, counters };
      }
      if (counters.totalGenerated >= budget.maxEvaluations) {
        counters.terminationReason = 'evaluation-budget-exhausted';
        return { archive, counters };
      }
      if (budget.mode === 'interactive-time-budget') {
        const now = performance.now();
        if (now - startTimeMs >= budget.maxDurationMs) {
          counters.terminationReason = 'time-budget-exhausted';
          return { archive, counters };
        }
      }

      const tempRatio = Math.max(
        0,
        Math.min(
          1,
          (temperature - schedule.minTemperature) /
            Math.max(1e-6, schedule.initialTemperature - schedule.minTemperature),
        ),
      );

      const proposed = proposeNeighborTransforms({
        current: currentTransforms,
        movableItems,
        effectiveLockedIds,
        project: baselineProject,
        schedule,
        temperatureRatio: tempRatio,
        prng,
      });

      if (proposed) {
        const proposedScore = evalSeed(proposed);
        if (proposedScore !== null) {
          const deltaU = proposedScore - currentProxy;
          if (deltaU >= 0 || prng.next() < Math.exp(deltaU / Math.max(1e-4, temperature))) {
            currentTransforms = proposed;
            currentProxy = proposedScore;
            insertIntoEliteArchive(
              archive,
              { transforms: proposed, proxyUtility: proposedScore },
              movableItems,
              budget.eliteArchiveSize,
            );
          }
        }
      }

      temperature = Math.max(schedule.minTemperature, temperature * schedule.coolingRate);

      if ((counters.totalGenerated & 15) === 0) {
        const now = performance.now();
        if (onProgress && now - lastProgressMs >= budget.progressIntervalMs) {
          lastProgressMs = now;
          onProgress(
            counters.totalGenerated,
            archive.length,
            archive[0]?.proxyUtility ?? null,
          );
        }
        if (yieldCooperative) {
          await yieldCooperative();
        }
      }
    }
  }

  // Optional final grid-snap polish pass (revalidated strictly through Stage 1–4!)
  if (optConfig.snapFinalCandidatesToGrid && counters.totalGenerated < budget.maxEvaluations) {
    const snapBatch = archive.slice(0, 8);
    for (const entry of snapBatch) {
      if (counters.totalGenerated >= budget.maxEvaluations) break;
      const snapped = snapTransformsToGrid(entry.transforms, movableItems, baselineProject);
      const snapScore = evalSeed(snapped);
      if (snapScore !== null) {
        insertIntoEliteArchive(
          archive,
          { transforms: snapped, proxyUtility: snapScore },
          movableItems,
          budget.eliteArchiveSize,
        );
      }
    }
  }

  return { archive, counters };
}
