import { aabbOverlap2D } from './obb';
import type { OBB2D, SATResult } from './types';

/**
 * Deterministic 2D Separating Axis Theorem (SAT) test across the 4 normalized local axes
 * of two oriented bounding boxes (`axesA[0..1]`, `axesB[0..1]`).
 *
 * Boundary convention with `horizontalTolerance` (`eps = 1e-4` m by default):
 * - Separating (`separated`): `maxSep > eps`
 * - Exact flush contact (`exact-contact`): `-eps <= maxSep <= eps` (non-blocking)
 * - Overlapping (`penetration`): `maxSep < -eps` with penetration depth `-maxSep > eps`
 *
 * Note: `separatingGap` is the signed separating projection (`maxSep`) along the winning
 * separating axis; do not equate this with exact curved/corner Euclidean distance.
 */
export function testOBBSAT(a: OBB2D, b: OBB2D, eps = 1e-4): SATResult {
  if (!aabbOverlap2D(a.bounds, b.bounds, eps)) {
    // Broad-phase guaranteed disjoint; compute winning axis gap for completeness across X/Z
    const gapX = Math.max(b.bounds.minX - a.bounds.maxX, a.bounds.minX - b.bounds.maxX);
    const gapZ = Math.max(b.bounds.minZ - a.bounds.maxZ, a.bounds.minZ - b.bounds.maxZ);
    const gap = Math.max(gapX, gapZ);
    const dx = b.center[0] - a.center[0];
    const dz = b.center[1] - a.center[1];
    const axis: [number, number] =
      gapX >= gapZ ? [dx >= 0 ? 1 : -1, 0] : [0, dz >= 0 ? 1 : -1];
    return {
      intersects: false,
      exactContact: false,
      classification: 'separated',
      penetrationDepth: 0,
      separatingGap: gap,
      mtvAxis: axis,
      separatingAxisIndex: gapX >= gapZ ? 0 : 1,
    };
  }

  const dX = b.center[0] - a.center[0];
  const dZ = b.center[1] - a.center[1];

  const candidateAxes: [number, number][] = [
    a.axes[0],
    a.axes[1],
    b.axes[0],
    b.axes[1],
  ];

  let maxSep = -Infinity;
  let winIdx = 0;

  for (let i = 0; i < 4; i++) {
    const [nx, nz] = candidateAxes[i]!;
    const centerProj = Math.abs(dX * nx + dZ * nz);

    const rA =
      a.halfExtents[0] * Math.abs(a.axes[0][0] * nx + a.axes[0][1] * nz) +
      a.halfExtents[1] * Math.abs(a.axes[1][0] * nx + a.axes[1][1] * nz);

    const rB =
      b.halfExtents[0] * Math.abs(b.axes[0][0] * nx + b.axes[0][1] * nz) +
      b.halfExtents[1] * Math.abs(b.axes[1][0] * nx + b.axes[1][1] * nz);

    const sep = centerProj - (rA + rB);
    if (sep > maxSep) {
      maxSep = sep;
      winIdx = i;
    }
  }

  // Deterministic MTV axis orientation: always point from A toward B (fallback to A's u0 for coincident centers)
  const rawAxis = candidateAxes[winIdx]!;
  const dotCenter = dX * rawAxis[0] + dZ * rawAxis[1];
  const mtvAxis: [number, number] =
    Math.abs(dotCenter) > 1e-12
      ? dotCenter >= 0
        ? [rawAxis[0], rawAxis[1]]
        : [-rawAxis[0], -rawAxis[1]]
      : [rawAxis[0], rawAxis[1]];

  if (maxSep > eps) {
    return {
      intersects: false,
      exactContact: false,
      classification: 'separated',
      penetrationDepth: 0,
      separatingGap: maxSep,
      mtvAxis,
      separatingAxisIndex: winIdx,
    };
  }

  if (maxSep >= -eps) {
    return {
      intersects: false,
      exactContact: true,
      classification: 'exact-contact',
      penetrationDepth: 0,
      separatingGap: maxSep,
      mtvAxis,
      separatingAxisIndex: winIdx,
    };
  }

  return {
    intersects: true,
    exactContact: false,
    classification: 'penetration',
    penetrationDepth: -maxSep,
    separatingGap: maxSep,
    mtvAxis,
    separatingAxisIndex: winIdx,
  };
}
