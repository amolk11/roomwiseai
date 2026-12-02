import { describe, expect, it } from 'vitest';
import { DEFAULT_BEDROOM_PROJECT } from '../../src/domain/defaultBedroom';
import { cloneProjectDocument } from '../../src/domain/projectSchema';
import { DEFAULT_OPTIMIZATION_PREFERENCES } from '../../src/optimization/config';
import { getMovableRootFurniture } from '../../src/optimization/constraints';
import {
  evaluateFullMultiObjectiveUtility,
  validateAndNormalizeWeights,
  wrappedAngularDifferenceRad,
} from '../../src/optimization/utility';
import { analyzeRoomSpatial } from '../../src/spatial/analyzeRoom';

describe('Optimization Utility Mathematical Specification', () => {
  it('validates nonnegative weights and normalizes cleanly across available metrics', () => {
    const neg = validateAndNormalizeWeights(
      {
        ergonomics: -0.1,
        spaceUtilization: 0.5,
        circulation: 0.2,
        daylightProximity: 0.1,
        userPreferences: 0.2,
      },
      {
        ergonomics: true,
        spaceUtilization: true,
        circulation: true,
        daylightProximity: true,
        userPreferences: true,
      },
    );
    expect(neg.valid).toBe(false);

    const zero = validateAndNormalizeWeights(
      {
        ergonomics: 0,
        spaceUtilization: 0,
        circulation: 0.5,
        daylightProximity: 0.5,
        userPreferences: 0,
      },
      {
        ergonomics: true,
        spaceUtilization: true,
        circulation: false,
        daylightProximity: false,
        userPreferences: true,
      },
    );
    expect(zero.valid).toBe(false);

    const normNoDoors = validateAndNormalizeWeights(
      DEFAULT_OPTIMIZATION_PREFERENCES.weights,
      {
        ergonomics: true,
        spaceUtilization: true,
        circulation: false,
        daylightProximity: true,
        userPreferences: true,
      },
    );
    expect(normNoDoors.valid).toBe(true);
    expect(normNoDoors.effective.circulation).toBe(0);
    const sum =
      normNoDoors.effective.ergonomics +
      normNoDoors.effective.spaceUtilization +
      normNoDoors.effective.daylightProximity +
      normNoDoors.effective.userPreferences;
    expect(sum).toBeCloseTo(1, 3);
  });

  it('computes wrapped yaw difference accurately across +-PI boundaries', () => {
    expect(wrappedAngularDifferenceRad(0, 2 * Math.PI)).toBeCloseTo(0, 6);
    expect(wrappedAngularDifferenceRad(-Math.PI + 0.05, Math.PI - 0.05)).toBeCloseTo(0.1, 5);
    expect(wrappedAngularDifferenceRad(0, Math.PI)).toBeCloseTo(Math.PI, 6);
  });

  it('returns null for unavailable circulation (no doors) and daylight (no windows or targets)', () => {
    const noOpenings = cloneProjectDocument(DEFAULT_BEDROOM_PROJECT);
    noOpenings.openings = [];
    const rep = analyzeRoomSpatial(noOpenings);
    const movableIds = new Set(getMovableRootFurniture(noOpenings, new Set()).map((m) => m.id));
    const u = evaluateFullMultiObjectiveUtility({
      baselineProject: noOpenings,
      candidateProject: noOpenings,
      report: rep,
      movableRootIds: movableIds,
      preferences: DEFAULT_OPTIMIZATION_PREFERENCES,
    });
    expect(u.subScores.circulation).toBeNull();
    expect(u.subScores.daylightProximity).toBeNull();
    expect(u.unavailableObjectives).toContain('circulation');
    expect(u.unavailableObjectives).toContain('daylightProximity');
    expect(u.compositeUtility).toBeGreaterThan(0);
    expect(u.compositeUtility).toBeLessThanOrEqual(1);
  });

  it('does not reward packing extra furniture into space utilization S or double-count surface children in P', () => {
    const base = cloneProjectDocument(DEFAULT_BEDROOM_PROJECT);
    const baseRep = analyzeRoomSpatial(base);
    const movableBase = new Set(getMovableRootFurniture(base, new Set()).map((m) => m.id));
    const uBase = evaluateFullMultiObjectiveUtility({
      baselineProject: base,
      candidateProject: base,
      report: baseRep,
      movableRootIds: movableBase,
      preferences: DEFAULT_OPTIMIZATION_PREFERENCES,
    });

    // Adding an extra bulky armchair reduces contiguous open space S
    const packed = cloneProjectDocument(base);
    packed.furniture.push({
      id: 'extra-armchair',
      catalogId: 'accent_armchair',
      label: 'Extra Chair',
      position: [2.4, 0, 2.2],
      rotationY: 0,
      scale: [1, 1, 1],
    });
    const packedRep = analyzeRoomSpatial(packed);
    const uPacked = evaluateFullMultiObjectiveUtility({
      baselineProject: base,
      candidateProject: packed,
      report: packedRep,
      movableRootIds: movableBase,
      preferences: DEFAULT_OPTIMIZATION_PREFERENCES,
    });
    expect(uPacked.subScores.spaceUtilization).toBeLessThan(uBase.subScores.spaceUtilization);
    // Adding an unrelated item doesn't penalize P stability of original movable roots
    expect(uPacked.subScores.userPreferences).toBe(uBase.subScores.userPreferences);
  });
});
