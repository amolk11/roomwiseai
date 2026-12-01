import { describe, expect, it } from 'vitest';
import {
  buildOBB2D,
  computeVerticalOverlap,
  pointToOBBDistance,
} from '../../src/spatial/obb';
import { testOBBSAT } from '../../src/spatial/sat';

describe('OBB2D & Separating Axis Theorem (SAT)', () => {
  it('detects axis-aligned overlaps, containment, and separation cleanly', () => {
    const a = buildOBB2D({
      posX: 2.0,
      posZ: 2.0,
      rotationY: 0,
      halfWidth: 0.5,
      halfDepth: 0.5,
      yMin: 0,
      yMax: 1,
    });
    const overlapping = buildOBB2D({
      posX: 2.8,
      posZ: 2.0,
      rotationY: 0,
      halfWidth: 0.5,
      halfDepth: 0.5,
      yMin: 0,
      yMax: 1,
    });
    const contained = buildOBB2D({
      posX: 2.0,
      posZ: 2.0,
      rotationY: 0.4,
      halfWidth: 0.2,
      halfDepth: 0.2,
      yMin: 0,
      yMax: 1,
    });
    const disjoint = buildOBB2D({
      posX: 3.5,
      posZ: 2.0,
      rotationY: 0,
      halfWidth: 0.5,
      halfDepth: 0.5,
      yMin: 0,
      yMax: 1,
    });

    const ovRes = testOBBSAT(a, overlapping);
    expect(ovRes.intersects).toBe(true);
    expect(ovRes.penetrationDepth).toBeCloseTo(0.2, 4);
    expect(ovRes.mtvAxis[0]).toBeCloseTo(1, 5);
    expect(ovRes.mtvAxis[1]).toBeCloseTo(0, 5);

    const contRes = testOBBSAT(a, contained);
    expect(contRes.intersects).toBe(true);
    expect(contRes.penetrationDepth).toBeGreaterThan(0.5);

    const disRes = testOBBSAT(a, disjoint);
    expect(disRes.intersects).toBe(false);
    expect(disRes.classification).toBe('separated');
    expect(disRes.separatingGap).toBeCloseTo(0.5, 4);
  });

  it('handles rotated intersections cleanly around corners and identical/coincident boxes', () => {
    const rotA = buildOBB2D({
      posX: 2.0,
      posZ: 2.0,
      rotationY: Math.PI / 4,
      halfWidth: 0.8,
      halfDepth: 0.3,
      yMin: 0,
      yMax: 1,
    });
    const rotB = buildOBB2D({
      posX: 2.5,
      posZ: 2.4,
      rotationY: -Math.PI / 6,
      halfWidth: 0.5,
      halfDepth: 0.4,
      yMin: 0,
      yMax: 1,
    });
    expect(testOBBSAT(rotA, rotB).intersects).toBe(true);

    // Identical boxes / coincident centers must return deterministic unit MTV without NaN
    const identical = buildOBB2D({
      posX: 2.0,
      posZ: 2.0,
      rotationY: Math.PI / 4,
      halfWidth: 0.8,
      halfDepth: 0.3,
      yMin: 0,
      yMax: 1,
    });
    const idRes = testOBBSAT(rotA, identical);
    expect(idRes.intersects).toBe(true);
    expect(idRes.penetrationDepth).toBeCloseTo(0.6, 4);
    expect(Math.hypot(idRes.mtvAxis[0], idRes.mtvAxis[1])).toBeCloseTo(1, 6);
  });

  it('enforces exact-contact vs penetration tolerance boundaries (eps = 1e-4 m)', () => {
    const a = buildOBB2D({
      posX: 1.0,
      posZ: 1.0,
      rotationY: 0,
      halfWidth: 0.5,
      halfDepth: 0.5,
      yMin: 0,
      yMax: 1,
    });
    const flushContact = buildOBB2D({
      posX: 2.0,
      posZ: 1.0,
      rotationY: 0,
      halfWidth: 0.5,
      halfDepth: 0.5,
      yMin: 0,
      yMax: 1,
    });
    const subTolNoise = buildOBB2D({
      posX: 1.99995, // 5e-5 overlap < 1e-4
      posZ: 1.0,
      rotationY: 0,
      halfWidth: 0.5,
      halfDepth: 0.5,
      yMin: 0,
      yMax: 1,
    });
    const realOverlap = buildOBB2D({
      posX: 1.9995, // 5e-4 overlap > 1e-4
      posZ: 1.0,
      rotationY: 0,
      halfWidth: 0.5,
      halfDepth: 0.5,
      yMin: 0,
      yMax: 1,
    });

    const flushRes = testOBBSAT(a, flushContact, 1e-4);
    expect(flushRes.intersects).toBe(false);
    expect(flushRes.exactContact).toBe(true);
    expect(flushRes.classification).toBe('exact-contact');

    const noiseRes = testOBBSAT(a, subTolNoise, 1e-4);
    expect(noiseRes.intersects).toBe(false);
    expect(noiseRes.exactContact).toBe(true);

    const ovRes = testOBBSAT(a, realOverlap, 1e-4);
    expect(ovRes.intersects).toBe(true);
    expect(ovRes.penetrationDepth).toBeCloseTo(5e-4, 5);
  });

  it('supports non-centered centerOffset pivots and exact point-to-OBB distances', () => {
    const offsetBox = buildOBB2D({
      posX: 2.0,
      posZ: 2.0,
      rotationY: Math.PI / 2,
      halfWidth: 0.5,
      halfDepth: 0.25,
      centerOffset: [0.4, 0], // Center moves along +Z? local +X under rotY=+PI/2 maps to (0, -1)!
      yMin: 0,
      yMax: 0.8,
    });

    // local (0.4, 0) -> (2.0 + 0, 2.0 - 0.4) = (2.0, 1.6)
    expect(offsetBox.center[0]).toBeCloseTo(2.0, 5);
    expect(offsetBox.center[1]).toBeCloseTo(1.6, 5);
    expect(pointToOBBDistance(2.0, 1.6, offsetBox)).toBe(0);
    // Point at (2.0 + 0.25 + 0.30 = 2.55, 1.6) is 0.30 m outside the edge
    expect(pointToOBBDistance(2.55, 1.6, offsetBox)).toBeCloseTo(0.3, 5);

    expect(computeVerticalOverlap([0, 0.72], [0.73, 1.5])).toBeCloseTo(-0.01, 5);
    expect(computeVerticalOverlap([0, 2.08], [1.56, 2.51])).toBeCloseTo(0.52, 5);
  });
});
