import { describe, expect, it } from 'vitest';
import {
  getValidCenterInterval,
  getWorldFootprintBounds,
  normalizeAngleRad,
  normalizeYawDeg,
  snapValue,
  validateAndResolvePlacement,
  yawDegToRad,
} from '../../src/geometry/bounds';

const ROOM = { width: 4.8, length: 4.2 };

describe('bounds geometry utilities', () => {
  it('computes exact bounds at 0°, 45°, 90°, 180°, and 270° for centered footprints', () => {
    const fp = { width: 2.0, depth: 1.0 };

    const b0 = getWorldFootprintBounds(fp, 2.0, 2.0, yawDegToRad(0));
    expect(b0.minX).toBeCloseTo(1.0, 5);
    expect(b0.maxX).toBeCloseTo(3.0, 5);
    expect(b0.minZ).toBeCloseTo(1.5, 5);
    expect(b0.maxZ).toBeCloseTo(2.5, 5);

    const b90 = getWorldFootprintBounds(fp, 2.0, 2.0, yawDegToRad(90));
    expect(b90.maxX - b90.minX).toBeCloseTo(1.0, 5);
    expect(b90.maxZ - b90.minZ).toBeCloseTo(2.0, 5);

    const b180 = getWorldFootprintBounds(fp, 2.0, 2.0, yawDegToRad(180));
    expect(b180.maxX - b180.minX).toBeCloseTo(2.0, 5);
    expect(b180.maxZ - b180.minZ).toBeCloseTo(1.0, 5);

    const b270 = getWorldFootprintBounds(fp, 2.0, 2.0, yawDegToRad(270));
    expect(b270.maxX - b270.minX).toBeCloseTo(1.0, 5);
    expect(b270.maxZ - b270.minZ).toBeCloseTo(2.0, 5);

    const b45 = getWorldFootprintBounds(fp, 2.0, 2.0, yawDegToRad(45));
    const expectedSpan = (2.0 + 1.0) * Math.SQRT1_2;
    expect(b45.maxX - b45.minX).toBeCloseTo(expectedSpan, 5);
    expect(b45.maxZ - b45.minZ).toBeCloseTo(expectedSpan, 5);
  });

  it('supports non-centered offset pivots accurately', () => {
    // Pivot sits 0.5m from left edge of a 2.0m x 1.0m footprint (centerOffset = [+0.5, 0])
    const fp = { width: 2.0, depth: 1.0, centerOffset: [0.5, 0] as [number, number] };
    const interval0 = getValidCenterInterval(ROOM, fp, 0);
    // At 0°, local X spans [-0.5, +1.5], so pivot X must be in [0.5, 4.8 - 1.5 = 3.3]
    expect(interval0.fits).toBe(true);
    expect(interval0.minX).toBeCloseTo(0.5, 5);
    expect(interval0.maxX).toBeCloseTo(3.3, 5);

    // At 180°, local X [-0.5, +1.5] flips to [-1.5, +0.5], so pivot X must be in [1.5, 4.3]
    const interval180 = getValidCenterInterval(ROOM, fp, Math.PI);
    expect(interval180.minX).toBeCloseTo(1.5, 5);
    expect(interval180.maxX).toBeCloseTo(4.3, 5);
  });

  it('handles exact wall contact and corner placement', () => {
    const fp = { width: 1.0, depth: 0.6 };
    const res = validateAndResolvePlacement({
      dimensions: ROOM,
      footprint: fp,
      proposedX: 0.5,
      proposedZ: 0.3,
      proposedRotationY: 0,
      snapEnabled: false,
      policy: 'reject',
    });
    expect(res.valid).toBe(true);
    expect(res.bounds.minX).toBeCloseTo(0, 5);
    expect(res.bounds.minZ).toBeCloseTo(0, 5);
  });

  it('rejects oversized furniture and rotations that cannot fit', () => {
    const tooWide = getValidCenterInterval(ROOM, { width: 5.2, depth: 1.0 }, 0);
    expect(tooWide.fits).toBe(false);

    // Fits along X (4.6 <= 4.8) at 0°, but exceeds Z (4.6 > 4.2) at 90°!
    const longBench = { width: 4.6, depth: 0.5 };
    expect(getValidCenterInterval(ROOM, longBench, 0).fits).toBe(true);
    expect(getValidCenterInterval(ROOM, longBench, Math.PI / 2).fits).toBe(false);
  });

  it('rejects NaN, Infinity, and invalid dimensions', () => {
    expect(getValidCenterInterval({ width: 0, length: 4 }, { width: 1, depth: 1 }, 0).fits).toBe(false);
    expect(getValidCenterInterval(ROOM, { width: -1, depth: 1 }, 0).fits).toBe(false);
    expect(getValidCenterInterval(ROOM, { width: 1, depth: 1 }, Number.NaN).fits).toBe(false);

    const nanRes = validateAndResolvePlacement({
      dimensions: ROOM,
      footprint: { width: 1, depth: 1 },
      proposedX: Number.POSITIVE_INFINITY,
      proposedZ: 2,
      proposedRotationY: 0,
      snapEnabled: true,
      policy: 'clamp',
    });
    expect(nanRes.valid).toBe(false);
  });

  it('normalizes negative and wrapped angles consistently', () => {
    expect(normalizeYawDeg(-90)).toBe(270);
    expect(normalizeYawDeg(450)).toBe(90);
    expect(normalizeYawDeg(360)).toBe(0);
    expect(normalizeAngleRad(Math.PI * 3)).toBeCloseTo(-Math.PI, 5);
  });

  it('applies snapping before boundary clamping so snapped coordinates never exceed walls', () => {
    // 1.89m wide bed -> minX = 0.945m. Proposed X = 0.91m snaps to 0.90m (out of bounds!)
    const bedFp = { width: 1.89, depth: 2.17 };

    const clamped = validateAndResolvePlacement({
      dimensions: ROOM,
      footprint: bedFp,
      proposedX: 0.91,
      proposedZ: 2.02,
      proposedRotationY: yawDegToRad(5), // Snaps to 0° -> minX = 0.945m
      snapEnabled: true,
      policy: 'clamp',
    });
    expect(clamped.valid).toBe(true);
    expect(clamped.wasClamped).toBe(true);
    expect(clamped.x).toBeCloseTo(0.945, 3);
    expect(clamped.bounds.minX).toBeGreaterThanOrEqual(-1e-6);

    const rejected = validateAndResolvePlacement({
      dimensions: ROOM,
      footprint: bedFp,
      proposedX: 0.91,
      proposedZ: 2.0,
      proposedRotationY: 0,
      snapEnabled: true,
      policy: 'reject',
    });
    expect(rejected.valid).toBe(false);
    expect(rejected.reason).toContain('Outside room boundary');
  });

  it('snaps cleanly without -0', () => {
    expect(Object.is(snapValue(-0.02, 0.1), 0)).toBe(true);
    expect(snapValue(1.24, 0.1)).toBe(1.2);
  });
});
