import { describe, expect, it } from 'vitest';
import {
  computeCameraPresetPose,
  computeWallVisibility,
  decomposeWallWithOpenings,
  getBaseboardSegments,
  getExteriorCornerColumns,
} from '../../src/geometry/roomCutaway';
import type { RoomDimensions } from '../../src/types/room';

const ROOM: RoomDimensions = {
  width: 4.8,
  length: 4.2,
  height: 2.8,
  wallThickness: 0.15,
  floorThickness: 0.12,
};

describe('computeWallVisibility', () => {
  it('hides South and East camera-facing walls from South-East dollhouse camera', () => {
    const vis = computeWallVisibility([7.5, 5.2, -2.5], ROOM, 'dollhouse');
    expect(vis).toEqual({
      west: true,
      east: false,
      south: false,
      north: true,
      ceiling: false,
    });
  });

  it('hides West and North walls when orbiting to North-West', () => {
    const vis = computeWallVisibility([-2.5, 4.5, 6.8], ROOM, 'dollhouse');
    expect(vis).toEqual({
      west: false,
      east: true,
      south: true,
      north: false,
      ceiling: false,
    });
  });

  it('shows all 4 walls and hides ceiling in top-down mode', () => {
    const vis = computeWallVisibility([2.4, 9.0, 2.1], ROOM, 'top-down');
    expect(vis).toEqual({
      west: true,
      east: true,
      south: true,
      north: true,
      ceiling: false,
    });
  });

  it('restores all 4 walls and ceiling in room view', () => {
    const vis = computeWallVisibility([4.2, 1.5, 0.5], ROOM, 'room');
    expect(vis).toEqual({
      west: true,
      east: true,
      south: true,
      north: true,
      ceiling: true,
    });
  });
});

describe('decomposeWallWithOpenings', () => {
  it('returns a single solid rectangle when no openings exist', () => {
    const rects = decomposeWallWithOpenings(4.2, 2.8, []);
    expect(rects).toHaveLength(1);
    expect(rects[0]).toEqual({
      centerAlongWall: 2.1,
      centerY: 1.4,
      width: 4.2,
      height: 2.8,
    });
  });

  it('creates left pier, sill, header, and right pier around a window', () => {
    const rects = decomposeWallWithOpenings(4.8, 2.8, [
      { normalizedPosition: 0.5, width: 1.6, height: 1.35, sillHeight: 0.85 },
    ]);
    expect(rects).toHaveLength(4);
    const totalArea = rects.reduce((acc, r) => acc + r.width * r.height, 0);
    expect(totalArea).toBeCloseTo(4.8 * 2.8 - 1.6 * 1.35, 3);
  });

  it('creates left pier, header, and right pier around a floor-level door', () => {
    const rects = decomposeWallWithOpenings(4.8, 2.8, [
      { normalizedPosition: 0.25, width: 0.96, height: 2.1, sillHeight: 0 },
    ]);
    expect(rects).toHaveLength(3);
    const totalArea = rects.reduce((acc, r) => acc + r.width * r.height, 0);
    expect(totalArea).toBeCloseTo(4.8 * 2.8 - 0.96 * 2.1, 3);
  });

  it('produces identical non-overlapping panels for multiple unordered openings', () => {
    const opsA = [
      { normalizedPosition: 0.2, width: 0.9, height: 2.1, sillHeight: 0 },
      { normalizedPosition: 0.75, width: 1.4, height: 1.2, sillHeight: 0.9 },
    ];
    const opsB = [opsA[1]!, opsA[0]!];
    const panelsA = decomposeWallWithOpenings(6.0, 2.8, opsA);
    const panelsB = decomposeWallWithOpenings(6.0, 2.8, opsB);
    expect(panelsA).toEqual(panelsB);
    for (const p of panelsA) {
      expect(p.width).toBeGreaterThan(0);
      expect(p.height).toBeGreaterThan(0);
    }
    const solidArea = panelsA.reduce((sum, p) => sum + p.width * p.height, 0);
    expect(solidArea).toBeCloseTo(6.0 * 2.8 - 0.9 * 2.1 - 1.4 * 1.2, 3);
    const baseboards = getBaseboardSegments(panelsA);
    // Floor-touching segments exclude door void (left pier + mid pier + window sill + right pier = 4 segments)
    expect(baseboards).toHaveLength(4);
    const totalBaseboardLen = baseboards.reduce((s, b) => s + b.width, 0);
    expect(totalBaseboardLen).toBeCloseTo(6.0 - 0.9, 3);
  });

  it('closes all four exterior wall junctions without overlapping interior floor space', () => {
    const cols = getExteriorCornerColumns(ROOM);
    expect(cols).toHaveLength(4);
    for (const c of cols) {
      expect(c.size).toEqual([ROOM.wallThickness, ROOM.height, ROOM.wallThickness]);
    }
  });
});

describe('computeCameraPresetPose', () => {
  it('places room view inside the bedroom bounds without clipping walls', () => {
    const pose = computeCameraPresetPose(ROOM, 'room');
    expect(pose.position[0]).toBeGreaterThan(0.2);
    expect(pose.position[0]).toBeLessThan(ROOM.width - 0.2);
    expect(pose.position[1]).toBeCloseTo(1.38, 2);
    expect(pose.position[2]).toBeGreaterThan(0.2);
    expect(pose.position[2]).toBeLessThan(ROOM.length - 0.2);
  });
});
