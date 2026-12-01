import { describe, expect, it } from 'vitest';
import { DEFAULT_BEDROOM_PROJECT } from '../../src/domain/defaultBedroom';
import {
  WALL_SIDES,
  computeValidNormalizedRange,
  getOpeningBounds,
  getOpeningHorizontalInterval,
  getOpeningInwardNormal,
  getOpeningVerticalInterval,
  getOpeningWorldCenter,
  getWallFrame,
  wallLocalToWorld,
  worldToWallLocal,
} from '../../src/geometry/wallFrame';
import type { RoomDimensions } from '../../src/types/room';

const ROOM: RoomDimensions = {
  width: 4.8,
  length: 4.2,
  height: 2.8,
  wallThickness: 0.15,
  floorThickness: 0.12,
};

describe('WallFrame coordinate abstraction', () => {
  it('defines orthogonal tangent, up, and inward/outward normals for all four walls', () => {
    for (const wall of WALL_SIDES) {
      const f = getWallFrame(wall, ROOM);
      // tangent · inwardNormal === 0
      const dot =
        f.tangent[0] * f.inwardNormal[0] +
        f.tangent[1] * f.inwardNormal[1] +
        f.tangent[2] * f.inwardNormal[2];
      expect(dot).toBe(0);

      // Every interior face spans strictly between X=[0, width] and Z=[0, length]
      const startPt = wallLocalToWorld(f, 0, 0, 0);
      const endPt = wallLocalToWorld(f, f.span, f.height, 0);
      expect(startPt[0]).toBeGreaterThanOrEqual(-1e-6);
      expect(startPt[0]).toBeLessThanOrEqual(ROOM.width + 1e-6);
      expect(startPt[2]).toBeGreaterThanOrEqual(-1e-6);
      expect(startPt[2]).toBeLessThanOrEqual(ROOM.length + 1e-6);
      expect(endPt[0]).toBeGreaterThanOrEqual(-1e-6);
      expect(endPt[0]).toBeLessThanOrEqual(ROOM.width + 1e-6);
      expect(endPt[2]).toBeGreaterThanOrEqual(-1e-6);
      expect(endPt[2]).toBeLessThanOrEqual(ROOM.length + 1e-6);

      // Outward thickness extends strictly outside [0, width] x [0, length] at midpoint
      const outerMid = wallLocalToWorld(f, f.span * 0.5, f.height * 0.5, -f.wallThickness);
      const insideOrOutside =
        outerMid[0] < -0.01 ||
        outerMid[0] > ROOM.width + 0.01 ||
        outerMid[2] < -0.01 ||
        outerMid[2] > ROOM.length + 0.01;
      expect(insideOrOutside).toBe(true);
    }
  });

  it('round-trips wallLocalToWorld <-> worldToWallLocal across all four walls', () => {
    for (const wall of WALL_SIDES) {
      const frame = getWallFrame(wall, ROOM);
      const samples: [number, number, number][] = [
        [0, 0, 0],
        [frame.span * 0.5, 1.3, 0.02],
        [frame.span - 0.25, 2.4, -frame.wallThickness * 0.5],
      ];
      for (const [u, v, w] of samples) {
        const world = wallLocalToWorld(frame, u, v, w);
        const back = worldToWallLocal(frame, world);
        expect(back.u).toBeCloseTo(u, 6);
        expect(back.v).toBeCloseTo(v, 6);
        expect(back.w).toBeCloseTo(w, 6);
      }
    }
  });

  it('preserves default North window position above the study desk (X = 3.264 m)', () => {
    const northWin = DEFAULT_BEDROOM_PROJECT.openings.find((o) => o.id === 'window-north-main')!;
    const center = getOpeningWorldCenter(northWin, DEFAULT_BEDROOM_PROJECT.dimensions);
    expect(center[0]).toBeCloseTo(4.8 - 0.32 * 4.8, 3);
    expect(center[1]).toBeCloseTo(0.85 + 1.35 * 0.5, 3);
    expect(center[2]).toBeCloseTo(4.2 + 0.075, 3);
    expect(getOpeningInwardNormal(northWin)).toEqual([0, 0, -1]);

    const bounds = getOpeningBounds(northWin, DEFAULT_BEDROOM_PROJECT.dimensions);
    expect(bounds.vBottom).toBe(0.85);
    expect(bounds.vTop).toBe(2.2);
    expect(bounds.uEnd - bounds.uStart).toBeCloseTo(1.6, 5);
  });

  it('computes dynamic normalized range and horizontal/vertical opening intervals', () => {
    const range = computeValidNormalizedRange(4.0, 1.0, 0.15);
    expect(range.valid).toBe(true);
    expect(range.minCenter).toBeCloseTo(0.65, 5);
    expect(range.maxCenter).toBeCloseTo(3.35, 5);
    expect(range.min).toBeCloseTo(0.65 / 4.0, 5);
    expect(range.max).toBeCloseTo(3.35 / 4.0, 5);

    const hInt = getOpeningHorizontalInterval({ normalizedPosition: 0.5, width: 1.2 }, 4.0);
    expect(hInt).toEqual({ start: 1.4, end: 2.6, center: 2.0 });
    expect(getOpeningVerticalInterval({ sillHeight: 0.9, height: 1.2 })).toEqual({
      bottom: 0.9,
      top: 2.1,
    });
  });
});
