import type {
  RoomDimensions,
  RoomOpening,
  ViewMode,
  WallOrientation,
} from '../types/room';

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

export interface CameraPose {
  position: [number, number, number];
  target: [number, number, number];
}

const INWARD_NORMALS: Record<WallOrientation, [number, number, number]> = {
  west: [1, 0, 0],
  east: [-1, 0, 0],
  south: [0, 0, 1],
  north: [0, 0, -1],
};

/**
 * Computes presentation-only wall and ceiling visibility from camera position.
 * Walls situated between the camera and the room interior are hidden in Dollhouse mode
 * while retaining full spatial integrity in domain state.
 */
export function computeWallVisibility(
  cameraPosition: [number, number, number],
  dimensions: RoomDimensions,
  viewMode: ViewMode,
): WallVisibilityState {
  if (viewMode === 'room') {
    return { west: true, east: true, south: true, north: true, ceiling: true };
  }

  if (viewMode === 'top-down') {
    return { west: true, east: true, south: true, north: true, ceiling: false };
  }

  const wallCenters: Record<WallOrientation, [number, number, number]> = {
    west: [0, dimensions.height * 0.5, dimensions.length * 0.5],
    east: [dimensions.width, dimensions.height * 0.5, dimensions.length * 0.5],
    south: [dimensions.width * 0.5, dimensions.height * 0.5, 0],
    north: [dimensions.width * 0.5, dimensions.height * 0.5, dimensions.length],
  };

  const result: WallVisibilityState = {
    west: true,
    east: true,
    south: true,
    north: true,
    ceiling: false,
  };

  (Object.keys(wallCenters) as WallOrientation[]).forEach((wall) => {
    const wc = wallCenters[wall];
    const normal = INWARD_NORMALS[wall];
    const dx = cameraPosition[0] - wc[0];
    const dz = cameraPosition[2] - wc[2];
    const dot = dx * normal[0] + dz * normal[2];
    // Hide wall if camera is outside the interior half-space of that wall
    result[wall] = dot >= -0.05;
  });

  return result;
}

/**
 * Deterministically decomposes a rectangular wall span around door/window openings
 * into solid non-overlapping sub-rectangles (piers, headers, and sills).
 */
export function decomposeWallWithOpenings(
  wallSpan: number,
  wallHeight: number,
  openings: Pick<RoomOpening, 'normalizedPosition' | 'width' | 'height' | 'sillHeight'>[],
): WallPanelRect[] {
  if (wallSpan <= 0 || wallHeight <= 0) return [];

  const sorted = [...openings]
    .map((op) => {
      const center = op.normalizedPosition * wallSpan;
      const start = Math.max(0, center - op.width / 2);
      const end = Math.min(wallSpan, center + op.width / 2);
      const bottom = Math.max(0, op.sillHeight);
      const top = Math.min(wallHeight, bottom + op.height);
      return { start, end, bottom, top };
    })
    .filter((o) => o.end > o.start && o.top > o.bottom)
    .sort((a, b) => a.start - b.start);

  const panels: WallPanelRect[] = [];
  let cursor = 0;

  for (const op of sorted) {
    if (op.start > cursor + 0.001) {
      const w = op.start - cursor;
      panels.push({
        centerAlongWall: cursor + w / 2,
        centerY: wallHeight / 2,
        width: w,
        height: wallHeight,
      });
    }

    const opWidth = op.end - op.start;
    if (op.bottom > 0.001) {
      panels.push({
        centerAlongWall: op.start + opWidth / 2,
        centerY: op.bottom / 2,
        width: opWidth,
        height: op.bottom,
      });
    }
    if (op.top < wallHeight - 0.001) {
      const headerHeight = wallHeight - op.top;
      panels.push({
        centerAlongWall: op.start + opWidth / 2,
        centerY: op.top + headerHeight / 2,
        width: opWidth,
        height: headerHeight,
      });
    }

    cursor = Math.max(cursor, op.end);
  }

  if (cursor < wallSpan - 0.001) {
    const w = wallSpan - cursor;
    panels.push({
      centerAlongWall: cursor + w / 2,
      centerY: wallHeight / 2,
      width: w,
      height: wallHeight,
    });
  }

  return panels;
}

/**
 * Returns composed camera preset poses tailored to room dimensions.
 */
export function computeCameraPresetPose(
  dimensions: RoomDimensions,
  viewMode: ViewMode,
): CameraPose {
  const cx = dimensions.width * 0.5;
  const cz = dimensions.length * 0.5;

  if (viewMode === 'top-down') {
    return {
      position: [cx, Math.max(dimensions.width, dimensions.length) * 1.85, cz - 0.001],
      target: [cx, 0, cz],
    };
  }

  if (viewMode === 'room') {
    // Carefully composed eye-level corner perspective facing the bed & north window
    return {
      position: [dimensions.width - 0.45, 1.38, 0.48],
      target: [1.55, 0.85, 2.35],
    };
  }

  // Default Dollhouse 3/4 view from South-East looking toward North-West (exposes bed, desk, wardrobe, window)
  return {
    position: [dimensions.width + 2.85, dimensions.height + 2.35, -2.55],
    target: [cx - 0.1, 0.72, cz + 0.15],
  };
}
