import { describe, expect, it } from 'vitest';
import {
  DEFAULT_BEDROOM_PROJECT,
  LEGACY_DEFAULT_BEDROOM_CONFLICT_FIXTURE,
} from '../../src/domain/defaultBedroom';
import { cloneProjectDocument } from '../../src/domain/projectSchema';
import {
  DEFAULT_OPTIMIZATION_CONFIG,
  DEFAULT_OPTIMIZATION_PREFERENCES,
} from '../../src/optimization/config';
import {
  applyTransformsToProject,
  expandEffectiveLockedIds,
} from '../../src/optimization/constraints';
import { computeLayoutDiversityMetrics } from '../../src/optimization/diversity';
import { executeStagedLayoutOptimization } from '../../src/optimization/stagedSearch';
import { analyzeRoomSpatial, buildSpatialRevisionKey } from '../../src/spatial/analyzeRoom';
import { DEFAULT_SPATIAL_CONFIG } from '../../src/spatial/config';

describe('Optimization Constraints, Reproducibility & Staged Search', () => {
  it('propagates locked surface children to protect their supporting parent furniture', () => {
    // Locking lamp-bedside-01 must also protect nightstand-south-01 from moving
    const locks = expandEffectiveLockedIds(DEFAULT_BEDROOM_PROJECT, ['lamp-bedside-01']);
    expect(locks.has('lamp-bedside-01')).toBe(true);
    expect(locks.has('nightstand-south-01')).toBe(true);
  });

  it('produces bit-identical recommendations in deterministic-budget mode with identical seeds', async () => {
    const doc = cloneProjectDocument(DEFAULT_BEDROOM_PROJECT);
    const rev = buildSpatialRevisionKey(doc, DEFAULT_SPATIAL_CONFIG);
    const req = {
      requestId: 'det-1',
      baseRevisionKey: rev,
      projectSnapshot: doc,
      spatialConfig: DEFAULT_SPATIAL_CONFIG,
      optimizationConfig: {
        ...DEFAULT_OPTIMIZATION_CONFIG,
        budget: {
          ...DEFAULT_OPTIMIZATION_CONFIG.budget,
          mode: 'deterministic-budget' as const,
          maxEvaluations: 160,
          maxFullAnalyses: 12,
          seed: 424242,
        },
      },
      preferences: DEFAULT_OPTIMIZATION_PREFERENCES,
      lockedFurnitureIds: ['bed-queen-01'],
    };

    const runA = await executeStagedLayoutOptimization(req);
    const runB = await executeStagedLayoutOptimization({ ...req, requestId: 'det-2' });

    expect(runA.status).toBe(runB.status);
    expect(runA.recommendations.length).toBe(runB.recommendations.length);
    expect(runA.diagnostics.totalGenerated).toBe(runB.diagnostics.totalGenerated);
    for (let i = 0; i < runA.recommendations.length; i++) {
      expect(runA.recommendations[i]!.utility.compositeUtility).toBe(
        runB.recommendations[i]!.utility.compositeUtility,
      );
      expect(runA.recommendations[i]!.transforms['bed-queen-01']).toEqual(
        runA.baselineCandidate!.transforms['bed-queen-01'],
      );
      // Every recommendation must be strictly physically feasible
      expect(runA.recommendations[i]!.spatialSummary.physicallyFeasible).toBe(true);
    }
  });

  it('detects proven constraint conflicts when locked items collide or doors are too narrow', async () => {
    const narrowDoorDoc = cloneProjectDocument(DEFAULT_BEDROOM_PROJECT);
    narrowDoorDoc.openings[1]!.width = 0.36;
    const rev = buildSpatialRevisionKey(narrowDoorDoc, DEFAULT_SPATIAL_CONFIG);

    const res = await executeStagedLayoutOptimization({
      requestId: 'proven-narrow',
      baseRevisionKey: rev,
      projectSnapshot: narrowDoorDoc,
      spatialConfig: DEFAULT_SPATIAL_CONFIG,
      optimizationConfig: {
        ...DEFAULT_OPTIMIZATION_CONFIG,
        budget: {
          ...DEFAULT_OPTIMIZATION_CONFIG.budget,
          mode: 'deterministic-budget',
          maxEvaluations: 80,
        },
      },
      preferences: { ...DEFAULT_OPTIMIZATION_PREFERENCES, requireAllDoorsAccessible: true },
      lockedFurnitureIds: [],
    });

    expect(res.status).toBe('PROVEN_CONSTRAINT_CONFLICT');
    expect(res.recommendations).toHaveLength(0);
    expect(res.diagnostics.infeasibilityReasons.length).toBeGreaterThan(0);

    // Legacy conflicting fixture with wardrobe locked must also fail preflight cleanly
    const legacyLocked = await executeStagedLayoutOptimization({
      requestId: 'proven-lock',
      baseRevisionKey: buildSpatialRevisionKey(
        LEGACY_DEFAULT_BEDROOM_CONFLICT_FIXTURE,
        DEFAULT_SPATIAL_CONFIG,
      ),
      projectSnapshot: LEGACY_DEFAULT_BEDROOM_CONFLICT_FIXTURE,
      spatialConfig: DEFAULT_SPATIAL_CONFIG,
      optimizationConfig: DEFAULT_OPTIMIZATION_CONFIG,
      preferences: DEFAULT_OPTIMIZATION_PREFERENCES,
      lockedFurnitureIds: ['wardrobe-north-01'],
    });
    expect(legacyLocked.status).toBe('PROVEN_CONSTRAINT_CONFLICT');
  });

  it('repairs an overlapping poor-quality starting layout cleanly via constructive seeding + SA', async () => {
    const scrambled = cloneProjectDocument(LEGACY_DEFAULT_BEDROOM_CONFLICT_FIXTURE);
    // Also overlap Reading Armchair over Queen Bed & block South Entry Door
    const armchair = scrambled.furniture.find((f) => f.id === 'armchair-lounge-01')!;
    armchair.position = [1.5, 0, 1.9];
    const rev = buildSpatialRevisionKey(scrambled, DEFAULT_SPATIAL_CONFIG);

    const res = await executeStagedLayoutOptimization({
      requestId: 'repair-1',
      baseRevisionKey: rev,
      projectSnapshot: scrambled,
      spatialConfig: DEFAULT_SPATIAL_CONFIG,
      optimizationConfig: {
        ...DEFAULT_OPTIMIZATION_CONFIG,
        budget: {
          ...DEFAULT_OPTIMIZATION_CONFIG.budget,
          mode: 'deterministic-budget',
          maxEvaluations: 260,
          maxFullAnalyses: 16,
          seed: 777,
        },
      },
      preferences: DEFAULT_OPTIMIZATION_PREFERENCES,
      lockedFurnitureIds: [],
    });

    expect(res.baselineReport.physicallyFeasible).toBe(false);
    expect(res.recommendations.length).toBeGreaterThanOrEqual(1);
    const best = res.recommendations[0]!;
    expect(best.spatialSummary.physicallyFeasible).toBe(true);
    expect(best.spatialSummary.blockingCollisionCount).toBe(0);
    expect(best.classification).toBe('feasilization-repair');

    // Verify independent spatial check matches and pairwise diversity holds across recommendations
    const appliedDoc = applyTransformsToProject(scrambled, best.transforms, new Set());
    expect(analyzeRoomSpatial(appliedDoc).physicallyFeasible).toBe(true);
    if (res.recommendations.length >= 2) {
      const div = computeLayoutDiversityMetrics({
        transformsA: res.recommendations[0]!.transforms,
        transformsB: res.recommendations[1]!.transforms,
        movableItems: scrambled.furniture.filter((f) => !f.supportId),
      });
      expect(div.rmsdM >= 0.45 || div.maxSingleChangeM >= 0.35).toBe(true);
    }

    // Catalog-aware rotational symmetry: Queen Bed 180 deg flip counts full PI difference; Area Rug 180 deg flip counts 0
    const bed = scrambled.furniture.find((f) => f.id === 'bed-queen-01')!;
    const rug = scrambled.furniture.find((f) => f.id === 'rug-bedroom-01')!;
    const bedDiv = computeLayoutDiversityMetrics({
      transformsA: { [bed.id]: { position: [1, 0, 1], rotationY: 0 } },
      transformsB: { [bed.id]: { position: [1, 0, 1], rotationY: Math.PI } },
      movableItems: [bed],
    });
    expect(bedDiv.maxSingleChangeM).toBeGreaterThan(1.0);

    const rugDiv = computeLayoutDiversityMetrics({
      transformsA: { [rug.id]: { position: [1, 0, 1], rotationY: 0 } },
      transformsB: { [rug.id]: { position: [1, 0, 1], rotationY: Math.PI } },
      movableItems: [rug],
    });
    expect(rugDiv.maxSingleChangeM).toBeCloseTo(0, 4);
  });
});
