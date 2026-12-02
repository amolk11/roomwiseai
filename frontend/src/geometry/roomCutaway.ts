import type {
  RoomDimensions,
  RoomOpening,
  ViewMode,
  WallSide,
} from '../types/room';
import {
  WALL_SIDES,
  getOpeningHorizontalInterval,
  getOpeningVerticalInterval,
  getWallFrame,
  getWallInwardNormal,
} from './wallFrame';

export interface WallVisibilityState {
  west: boolean;
  east: boolean;
  south: boolean;
  north: boolean;
  ceiling: boolean;
}

export interface WallPanelRect {
  centerAlongWall: number; // 0..wallSpan
  centerY: number; // 0..wallHeight
  width: number;
  height: number;
}

export interface BaseboardSegmentRect {
  centerAlongWall: number;
  width: number;
}

export interface CornerColumnBox {
  key: string;
  adjacentWalls: [WallSide, WallSide];
  center: [number, number, number];
  size: [number, number, number];
}

export interface CameraPose {
  position: [number, number, number];
  target: [number, number, number];
}

/**
 * Computes presentation-only wall and ceiling visibility from camera position.
 * Walls situated between the camera and the room interior are hidden in Dollhouse mode
 * while retaining full spatial integrity in domain state.
 */
export function computeWallVisibility(
  cameraPosition: [number, number, number],
  dimensions: RoomDimensions,
  viewMode: ViewMode,
  ceilingOverride: boolean | null = null,
): WallVisibilityState {
  if (viewMode === 'walkthrough') {
    return { west: true, east: true, south: true, north: true, ceiling: true };
  }

  const defaultCeiling = viewMode === 'room';
  const ceiling = ceilingOverride !== null ? ceilingOverride : defaultCeiling;

  if (viewMode === 'room') {
    return { west: true, east: true, south: true, north: true, ceiling };
  }

  if (viewMode === 'top-down') {
    return { west: true, east: true, south: true, north: true, ceiling };
  }

  const result: WallVisibilityState = {
    west: true,
    east: true,
    south: true,
    north: true,
    ceiling,
  };

  for (const wall of WALL_SIDES) {
    const frame = getWallFrame(wall, dimensions);
    const center = [
      frame.origin[0] + frame.tangent[0] * (frame.span * 0.5),
      frame.height * 0.5,
      frame.origin[2] + frame.tangent[2] * (frame.span * 0.5),
    ];
    const normal = getWallInwardNormal(wall);
    const dx = cameraPosition[0] - center[0]!;
    const dz = cameraPosition[2] - center[2]!;
    const dot = dx * normal[0] + dz * normal[2];
    result[wall] = dot >= -0.05;
  }

  return result;
}

/**
 * Deterministically decomposes a rectangular wall span around door/window openings
 * into solid non-overlapping sub-rectangles (piers, headers, and sills).
 * Expects openings already validated to have disjoint horizontal spans.
 */
export function decomposeWallWithOpenings(
  wallSpan: number,
  wallHeight: number,
  openings: Pick<RoomOpening, 'normalizedPosition' | 'width' | 'height' | 'sillHeight'>[],
): WallPanelRect[] {
  if (wallSpan <= 0 || wallHeight <= 0) return [];

  const sorted = [...openings]
    .map((op) => {
      const { start, end } = getOpeningHorizontalInterval(op, wallSpan);
      const { bottom, top } = getOpeningVerticalInterval(op);
      return {
        start: Math.max(0, start),
        end: Math.min(wallSpan, end),
        bottom: Math.max(0, bottom),
        top: Math.min(wallHeight, top),
      };
    })
    .filter((o) => o.end - o.start > 0.001 && o.top - o.bottom > 0.001)
    .sort((a, b) => a.start - b.start);

  const panels: WallPanelRect[] = [];
  let cursor = 0;

  for (const op of sorted) {
    if (op.start > cursor + 0.001) {
      const w = op.start - cursor;
      panels.push({
        centerAlongWall: cursor + w * 0.5,
        centerY: wallHeight * 0.5,
        width: w,
        height: wallHeight,
      });
    }

    const opWidth = op.end - op.start;
    if (op.bottom > 0.001) {
      panels.push({
        centerAlongWall: op.start + opWidth * 0.5,
        centerY: op.bottom * 0.5,
        width: opWidth,
        height: op.bottom,
      });
    }
    if (op.top < wallHeight - 0.001) {
      const headerHeight = wallHeight - op.top;
      panels.push({
        centerAlongWall: op.start + opWidth * 0.5,
        centerY: op.top + headerHeight * 0.5,
        width: opWidth,
        height: headerHeight,
      });
    }

    cursor = Math.max(cursor, op.end);
  }

  if (cursor < wallSpan - 0.001) {
    const w = wallSpan - cursor;
    panels.push({
      centerAlongWall: cursor + w * 0.5,
      centerY: wallHeight * 0.5,
      width: w,
      height: wallHeight,
    });
  }

  return panels;
}

/**
 * Generates baseboard segments exclusively along solid wall intervals touching Y = 0
 * (excluding floor-level door cutouts while preserving window-sill walls).
 */
export function getBaseboardSegments(
  panels: WallPanelRect[],
): BaseboardSegmentRect[] {
  return panels
    .filter((p) => p.centerY - p.height * 0.5 < 0.01 && p.width > 0.02)
    .map((p) => ({
      centerAlongWall: p.centerAlongWall,
      width: p.width,
    }));
}

/**
 * Returns the 4 exterior corner junction prisms (`wallThickness × height × wallThickness`)
 * closing exterior seams between orthogonal perimeter walls without overlapping panels or
 * encroaching on the interior `[0, width] × [0, length]` floor area.
 */
export function getExteriorCornerColumns(dimensions: RoomDimensions): CornerColumnBox[] {
  const { width, length, height, wallThickness } = dimensions;
  const ht = wallThickness * 0.5;
  return [
    {
      key: 'corner-sw',
      adjacentWalls: ['west', 'south'],
      center: [-ht, height * 0.5, -ht],
      size: [wallThickness, height, wallThickness],
    },
    {
      key: 'corner-se',
      adjacentWalls: ['east', 'south'],
      center: [width + ht, height * 0.5, -ht],
      size: [wallThickness, height, wallThickness],
    },
    {
      key: 'corner-nw',
      adjacentWalls: ['west', 'north'],
      center: [-ht, height * 0.5, length + ht],
      size: [wallThickness, height, wallThickness],
    },
    {
      key: 'corner-ne',
      adjacentWalls: ['east', 'north'],
      center: [width + ht, height * 0.5, length + ht],
      size: [wallThickness, height, wallThickness],
    },
  ];
}

/**
 * Returns composed camera preset poses tailored proportionally to room dimensions.
 */
export function computeCameraPresetPose(
  dimensions: RoomDimensions,
  viewMode: ViewMode,
): CameraPose {
  const cx = dimensions.width * 0.5;
  const cz = dimensions.length * 0.5;
  const maxSpan = Math.max(dimensions.width, dimensions.length);

  if (viewMode === 'top-down') {
    return {
      position: [cx, maxSpan * 1.85, cz - 0.001],
      target: [cx, 0, cz],
    };
  }

  if (viewMode === 'room') {
    return {
      position: [
        Math.max(0.45, dimensions.width - 0.45),
        Math.min(dimensions.height - 0.45, 1.38),
        Math.min(lengthClamp(dimensions.length), 0.48),
      ],
      target: [dimensions.width * 0.32, Math.min(dimensions.height * 0.35, 0.95), dimensions.length * 0.56],
    };
  }

  // Proportional Dollhouse 3/4 view scales cleanly from 2.4m to 12.0m rooms
  const scaleFactor = Math.max(1, maxSpan / 4.8);
  return {
    position: [
      dimensions.width + 2.85 * scaleFactor,
      dimensions.height + 2.35 * scaleFactor,
      -2.55 * scaleFactor,
    ],
    target: [cx - 0.1, dimensions.height * 0.25, cz + 0.1],
  };
}

function lengthClamp(len: number): number {
  return Math.max(0.35, len * 0.25);
}
