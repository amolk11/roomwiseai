import type { RoomDimensions, RoomOpening, WallSide } from '../types/room';

/**
 * Canonical browser-native WallFrame mapping wall-local (u, v, w) coordinates into world (X, Y, Z):
 * - u: horizontal distance along interior wall face [0 .. span]
 * - v: vertical elevation above floor [0 .. height]
 * - w: normal offset where 0 is interior face, negative (-wallThickness..0) extends outward
 *
 * NOTE on Unity Step 7.2 difference:
 * In the accepted browser scene, North runs from (width, 0, length) toward -X (tangent [-1, 0, 0])
 * and West runs from (0, 0, length) toward -Z (tangent [0, 0, -1]), preserving counterclockwise
 * interior traversal around the room perimeter so tangent x up = outward normal.
 */
export interface WallFrame {
  wall: WallSide;
  origin: [number, number, number];
  tangent: [number, number, number];
  up: [number, number, number];
  inwardNormal: [number, number, number];
  outwardNormal: [number, number, number];
  span: number;
  height: number;
  wallThickness: number;
  /** Y-axis Euler rotation (radians) aligning local +X -> tangent and local -Z -> outwardNormal */
  rotationY: number;
}

export const WALL_SIDES: readonly WallSide[] = ['west', 'south', 'east', 'north'];

export function getWallInwardNormal(wall: WallSide): [number, number, number] {
  switch (wall) {
    case 'south':
      return [0, 0, 1];
    case 'north':
      return [0, 0, -1];
    case 'west':
      return [1, 0, 0];
    case 'east':
      return [-1, 0, 0];
  }
}

export function getWallFrame(wall: WallSide, dimensions: RoomDimensions): WallFrame {
  const { width, length, height, wallThickness } = dimensions;
  switch (wall) {
    case 'south':
      return {
        wall,
        origin: [0, 0, 0],
        tangent: [1, 0, 0],
        up: [0, 1, 0],
        inwardNormal: [0, 0, 1],
        outwardNormal: [0, 0, -1],
        span: width,
        height,
        wallThickness,
        rotationY: 0,
      };
    case 'north':
      return {
        wall,
        origin: [width, 0, length],
        tangent: [-1, 0, 0],
        up: [0, 1, 0],
        inwardNormal: [0, 0, -1],
        outwardNormal: [0, 0, 1],
        span: width,
        height,
        wallThickness,
        rotationY: Math.PI,
      };
    case 'west':
      return {
        wall,
        origin: [0, 0, length],
        tangent: [0, 0, -1],
        up: [0, 1, 0],
        inwardNormal: [1, 0, 0],
        outwardNormal: [-1, 0, 0],
        span: length,
        height,
        wallThickness,
        rotationY: Math.PI / 2,
      };
    case 'east':
      return {
        wall,
        origin: [width, 0, 0],
        tangent: [0, 0, 1],
        up: [0, 1, 0],
        inwardNormal: [-1, 0, 0],
        outwardNormal: [1, 0, 0],
        span: length,
        height,
        wallThickness,
        rotationY: -Math.PI / 2,
      };
  }
}

/** Transforms wall-local (u, v, w) meters to canonical world (X, Y, Z). */
export function wallLocalToWorld(
  frame: WallFrame,
  u: number,
  v: number,
  w: number,
): [number, number, number] {
  return [
    frame.origin[0] + frame.tangent[0] * u + frame.inwardNormal[0] * w,
    frame.origin[1] + v,
    frame.origin[2] + frame.tangent[2] * u + frame.inwardNormal[2] * w,
  ];
}

/** Inverse transform from world (X, Y, Z) to wall-local { u, v, w } meters. */
export function worldToWallLocal(
  frame: WallFrame,
  point: readonly [number, number, number],
): { u: number; v: number; w: number } {
  const dx = point[0] - frame.origin[0];
  const dy = point[1] - frame.origin[1];
  const dz = point[2] - frame.origin[2];
  return {
    u: dx * frame.tangent[0] + dz * frame.tangent[2],
    v: dy,
    w: dx * frame.inwardNormal[0] + dz * frame.inwardNormal[2],
  };
}

export function getOpeningHorizontalInterval(
  opening: Pick<RoomOpening, 'normalizedPosition' | 'width'>,
  wallSpan: number,
): { start: number; end: number; center: number } {
  const center = opening.normalizedPosition * wallSpan;
  const half = opening.width * 0.5;
  return {
    start: center - half,
    end: center + half,
    center,
  };
}

export function getOpeningVerticalInterval(
  opening: Pick<RoomOpening, 'sillHeight' | 'height'>,
): { bottom: number; top: number } {
  return {
    bottom: opening.sillHeight,
    top: opening.sillHeight + opening.height,
  };
}

export function getOpeningInwardNormal(
  opening: Pick<RoomOpening, 'wall'>,
): [number, number, number] {
  return getWallInwardNormal(opening.wall);
}

/** Returns world-space center of an opening on the wall centerline (w = -wallThickness * 0.5). */
export function getOpeningWorldCenter(
  opening: Pick<RoomOpening, 'wall' | 'normalizedPosition' | 'height' | 'sillHeight'>,
  dimensions: RoomDimensions,
): [number, number, number] {
  const frame = getWallFrame(opening.wall, dimensions);
  const centerU = opening.normalizedPosition * frame.span;
  const centerV = opening.sillHeight + opening.height * 0.5;
  return wallLocalToWorld(frame, centerU, centerV, -frame.wallThickness * 0.5);
}

export interface OpeningBoundsResult {
  wall: WallSide;
  uStart: number;
  uEnd: number;
  vBottom: number;
  vTop: number;
  minWorld: [number, number, number];
  maxWorld: [number, number, number];
}

export function getOpeningBounds(
  opening: Pick<RoomOpening, 'wall' | 'normalizedPosition' | 'width' | 'height' | 'sillHeight'>,
  dimensions: RoomDimensions,
): OpeningBoundsResult {
  const frame = getWallFrame(opening.wall, dimensions);
  const { start, end } = getOpeningHorizontalInterval(opening, frame.span);
  const { bottom, top } = getOpeningVerticalInterval(opening);
  const p1 = wallLocalToWorld(frame, start, bottom, -frame.wallThickness);
  const p2 = wallLocalToWorld(frame, end, top, 0);
  return {
    wall: opening.wall,
    uStart: start,
    uEnd: end,
    vBottom: bottom,
    vTop: top,
    minWorld: [Math.min(p1[0], p2[0]), Math.min(p1[1], p2[1]), Math.min(p1[2], p2[2])],
    maxWorld: [Math.max(p1[0], p2[0]), Math.max(p1[1], p2[1]), Math.max(p1[2], p2[2])],
  };
}

export function computeValidNormalizedRange(
  wallSpan: number,
  openingWidth: number,
  cornerMargin = 0.15,
): { valid: boolean; min: number; max: number; minCenter: number; maxCenter: number } {
  if (wallSpan <= 0 || openingWidth <= 0) {
    return { valid: false, min: 0.5, max: 0.5, minCenter: 0, maxCenter: 0 };
  }
  const minCenter = cornerMargin + openingWidth * 0.5;
  const maxCenter = wallSpan - cornerMargin - openingWidth * 0.5;
  if (maxCenter < minCenter - 1e-6) {
    return { valid: false, min: 0.5, max: 0.5, minCenter, maxCenter };
  }
  const clampedMax = Math.max(minCenter, maxCenter);
  return {
    valid: true,
    min: minCenter / wallSpan,
    max: clampedMax / wallSpan,
    minCenter,
    maxCenter: clampedMax,
  };
}

export function getWallLabel(wall: WallSide): string {
  switch (wall) {
    case 'north':
      return 'North';
    case 'south':
      return 'South';
    case 'east':
      return 'East';
    case 'west':
      return 'West';
  }
}

export function getWallShortLabel(wall: WallSide): string {
  return wall[0]!.toUpperCase();
}
