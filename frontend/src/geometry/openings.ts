import { getCatalogItem, getEffectiveDimensions } from '../catalog/furnitureCatalog';
import type {
  FurnitureInstance,
  OpeningKind,
  RoomDimensions,
  RoomOpening,
  WallSide,
} from '../types/room';
import {
  WALL_SIDES,
  computeValidNormalizedRange,
  getOpeningHorizontalInterval,
  getWallFrame,
  getWallLabel,
} from './wallFrame';

export const ROOM_LIMITS = {
  width: { min: 2.4, max: 12.0 },
  length: { min: 2.4, max: 12.0 },
  height: { min: 2.2, max: 4.5 },
  wallThickness: { min: 0.08, max: 0.4 },
  floorThickness: { min: 0.05, max: 0.5 },
} as const;

export const OPENING_LIMITS = {
  door: {
    minWidth: 0.6,
    maxWidth: 2.4,
    minHeight: 1.8,
    maxHeight: 2.8,
    sillHeight: 0,
  },
  window: {
    minWidth: 0.4,
    maxWidth: 3.6,
    minHeight: 0.4,
    maxHeight: 2.6,
    minSillHeight: 0.25,
  },
  minCornerMargin: 0.15,
  minHeaderMargin: 0.15,
  minOpeningSeparation: 0.12,
} as const;

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

export function validateRoomDimensions(dimensions: RoomDimensions): ValidationResult {
  const errors: string[] = [];
  const checks: {
    key: keyof typeof ROOM_LIMITS;
    label: string;
    value: number;
  }[] = [
    { key: 'width', label: 'Room width', value: dimensions.width },
    { key: 'length', label: 'Room length', value: dimensions.length },
    { key: 'height', label: 'Ceiling height', value: dimensions.height },
    { key: 'wallThickness', label: 'Wall thickness', value: dimensions.wallThickness },
    { key: 'floorThickness', label: 'Floor thickness', value: dimensions.floorThickness },
  ];

  for (const c of checks) {
    const { min, max } = ROOM_LIMITS[c.key];
    if (!Number.isFinite(c.value) || c.value <= 0) {
      errors.push(`${c.label} must be a positive finite number.`);
    } else if (c.value < min || c.value > max) {
      errors.push(`${c.label} (${c.value.toFixed(2)} m) must be within ${min.toFixed(2)}–${max.toFixed(2)} m.`);
    }
  }

  return { valid: errors.length === 0, errors };
}

export function validateOpeningAgainstRoom(
  opening: RoomOpening,
  dimensions: RoomDimensions,
  otherOpeningsOnWall: RoomOpening[],
): ValidationResult {
  const errors: string[] = [];

  if (!opening.id || !opening.id.trim()) {
    errors.push('Opening ID cannot be empty.');
  }
  if (!WALL_SIDES.includes(opening.wall)) {
    errors.push(`Invalid wall orientation "${String(opening.wall)}".`);
    return { valid: false, errors };
  }
  if (opening.kind !== 'door' && opening.kind !== 'window') {
    errors.push(`Invalid opening type "${String(opening.kind)}".`);
    return { valid: false, errors };
  }

  const nums = [
    opening.normalizedPosition,
    opening.width,
    opening.height,
    opening.sillHeight,
  ];
  if (nums.some((n) => !Number.isFinite(n))) {
    errors.push(`${opening.label}: All opening measurements must be finite numbers.`);
    return { valid: false, errors };
  }

  const frame = getWallFrame(opening.wall, dimensions);
  const wallLabel = getWallLabel(opening.wall);

  if (opening.kind === 'door') {
    const limits = OPENING_LIMITS.door;
    if (opening.width < limits.minWidth || opening.width > limits.maxWidth) {
      errors.push(
        `${opening.label}: Door width (${opening.width.toFixed(2)} m) must be ${limits.minWidth.toFixed(2)}–${limits.maxWidth.toFixed(2)} m.`,
      );
    }
    if (opening.height < limits.minHeight || opening.height > limits.maxHeight) {
      errors.push(
        `${opening.label}: Door height (${opening.height.toFixed(2)} m) must be ${limits.minHeight.toFixed(2)}–${limits.maxHeight.toFixed(2)} m.`,
      );
    }
    if (Math.abs(opening.sillHeight) > 1e-4) {
      errors.push(`${opening.label}: Door sill height must be 0.00 m (floor level).`);
    }
  } else {
    const limits = OPENING_LIMITS.window;
    if (opening.width < limits.minWidth || opening.width > limits.maxWidth) {
      errors.push(
        `${opening.label}: Window width (${opening.width.toFixed(2)} m) must be ${limits.minWidth.toFixed(2)}–${limits.maxWidth.toFixed(2)} m.`,
      );
    }
    if (opening.height < limits.minHeight || opening.height > limits.maxHeight) {
      errors.push(
        `${opening.label}: Window height (${opening.height.toFixed(2)} m) must be ${limits.minHeight.toFixed(2)}–${limits.maxHeight.toFixed(2)} m.`,
      );
    }
    if (opening.sillHeight < 0) {
      errors.push(`${opening.label}: Window sill height cannot be negative.`);
    } else if (opening.sillHeight < limits.minSillHeight - 1e-4) {
      errors.push(
        `${opening.label}: Window sill height (${opening.sillHeight.toFixed(2)} m) must be at least ${limits.minSillHeight.toFixed(2)} m.`,
      );
    }
  }

  // Vertical fit + header clearance
  const top = opening.sillHeight + opening.height;
  const maxTop = dimensions.height - OPENING_LIMITS.minHeaderMargin;
  if (top > dimensions.height + 1e-4) {
    errors.push(
      `${opening.label}: Opening top (${top.toFixed(2)} m) exceeds ceiling height (${dimensions.height.toFixed(2)} m).`,
    );
  } else if (top > maxTop + 1e-4) {
    errors.push(
      `${opening.label}: Violates ${OPENING_LIMITS.minHeaderMargin.toFixed(2)} m header margin above opening (top ${top.toFixed(2)} m > max ${maxTop.toFixed(2)} m).`,
    );
  }

  // Horizontal span + corner margins
  const range = computeValidNormalizedRange(
    frame.span,
    opening.width,
    OPENING_LIMITS.minCornerMargin,
  );
  const { start, end, center } = getOpeningHorizontalInterval(opening, frame.span);
  if (!range.valid) {
    errors.push(
      `${opening.label}: Width (${opening.width.toFixed(2)} m) plus corner margins cannot fit on ${wallLabel} wall (${frame.span.toFixed(2)} m).`,
    );
  } else if (
    start < OPENING_LIMITS.minCornerMargin - 1e-4 ||
    end > frame.span - OPENING_LIMITS.minCornerMargin + 1e-4
  ) {
    errors.push(
      `${opening.label}: Position (${center.toFixed(2)} m) violates ${OPENING_LIMITS.minCornerMargin.toFixed(2)} m corner clearance on ${wallLabel} wall (valid center: ${range.minCenter.toFixed(2)}–${range.maxCenter.toFixed(2)} m).`,
    );
  }

  // Deterministic horizontal separation (prohibits overlapping & stacked openings on the same wall)
  for (const other of otherOpeningsOnWall) {
    if (other.id === opening.id) continue;
    if (other.wall !== opening.wall) continue;
    const otherInt = getOpeningHorizontalInterval(other, frame.span);
    const gap = Math.max(start - otherInt.end, otherInt.start - end);
    if (gap < OPENING_LIMITS.minOpeningSeparation - 1e-4) {
      errors.push(
        `${opening.label}: Overlaps or is closer than ${OPENING_LIMITS.minOpeningSeparation.toFixed(2)} m to "${other.label}" on ${wallLabel} wall.`,
      );
    }
  }

  return { valid: errors.length === 0, errors };
}

export function validateAllOpenings(
  openings: RoomOpening[],
  dimensions: RoomDimensions,
): ValidationResult {
  const errors: string[] = [];
  const seenIds = new Set<string>();

  for (const op of openings) {
    if (seenIds.has(op.id)) {
      errors.push(`Duplicate opening ID "${op.id}".`);
    }
    seenIds.add(op.id);

    const others = openings.filter((o) => o.wall === op.wall && o.id !== op.id);
    const res = validateOpeningAgainstRoom(op, dimensions, others);
    for (const err of res.errors) {
      if (!errors.includes(err)) errors.push(err);
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Scans valid horizontal intervals on a wall to find a non-overlapping normalized position
 * for a newly added door or window.
 */
export function findAvailableOpeningPosition(
  wall: WallSide,
  openingWidth: number,
  dimensions: RoomDimensions,
  existingOpenings: RoomOpening[],
  furniture: FurnitureInstance[] = [],
  openingVerticalSpan?: { bottom: number; top: number },
): { ok: boolean; normalizedPosition?: number; centerU?: number; reason?: string } {
  const frame = getWallFrame(wall, dimensions);
  const range = computeValidNormalizedRange(
    frame.span,
    openingWidth,
    OPENING_LIMITS.minCornerMargin,
  );
  if (!range.valid) {
    return {
      ok: false,
      reason: `${getWallLabel(wall)} wall (${frame.span.toFixed(2)} m) is too short for a ${openingWidth.toFixed(2)} m opening with corner margins.`,
    };
  }

  const gap = OPENING_LIMITS.minOpeningSeparation;
  const blocked: { start: number; end: number; pad: number }[] = existingOpenings
    .filter((o) => o.wall === wall)
    .map((o) => {
      const iv = getOpeningHorizontalInterval(o, frame.span);
      return { start: iv.start, end: iv.end, pad: gap };
    });

  // Also avoid wall-anchored artwork that vertically overlaps the proposed opening
  for (const item of furniture) {
    if (!item.wallAnchor || item.wallAnchor.wall !== wall) continue;
    const cat = getCatalogItem(item.catalogId);
    const eff = cat ? getEffectiveDimensions(cat, item.scale) : { width: 0.6, depth: 0.05, height: 0.8 };
    const uCenter = item.wallAnchor.normalizedPosition * frame.span;
    const vBottom = item.wallAnchor.elevationY - eff.height * 0.5;
    const vTop = item.wallAnchor.elevationY + eff.height * 0.5;
    const overlapsVert =
      !openingVerticalSpan ||
      (openingVerticalSpan.bottom < vTop + 0.04 && openingVerticalSpan.top > vBottom - 0.04);
    if (overlapsVert) {
      blocked.push({
        start: uCenter - eff.width * 0.5,
        end: uCenter + eff.width * 0.5,
        pad: 0.08,
      });
    }
  }

  blocked.sort((a, b) => a.start - b.start);

  const halfW = openingWidth * 0.5;
  const freeIntervals: { minCenter: number; maxCenter: number }[] = [];

  let cursorMin = range.minCenter;
  for (const blk of blocked) {
    const blockedStart = blk.start - blk.pad - halfW;
    const blockedEnd = blk.end + blk.pad + halfW;
    if (blockedStart >= cursorMin - 1e-4) {
      freeIntervals.push({
        minCenter: cursorMin,
        maxCenter: Math.min(range.maxCenter, Math.max(cursorMin, blockedStart)),
      });
    }
    cursorMin = Math.max(cursorMin, blockedEnd);
  }
  if (cursorMin <= range.maxCenter + 1e-4) {
    freeIntervals.push({ minCenter: cursorMin, maxCenter: range.maxCenter });
  }

  // Prefer the widest available interval and place centered inside it (near wall midpoint if free)
  const validIntervals = freeIntervals.filter((i) => i.maxCenter >= i.minCenter - 1e-4);
  if (validIntervals.length === 0) {
    return {
      ok: false,
      reason: `No valid horizontal interval remains on ${getWallLabel(wall)} wall for a ${openingWidth.toFixed(2)} m opening.`,
    };
  }

  validIntervals.sort(
    (a, b) => b.maxCenter - b.minCenter - (a.maxCenter - a.minCenter),
  );
  const chosen = validIntervals[0]!;
  const wallMid = frame.span * 0.5;
  const centerU =
    wallMid >= chosen.minCenter && wallMid <= chosen.maxCenter
      ? wallMid
      : (chosen.minCenter + chosen.maxCenter) * 0.5;

  const roundedCenter = Math.round(centerU * 1000) / 1000;
  return {
    ok: true,
    centerU: roundedCenter,
    normalizedPosition: roundedCenter / frame.span,
  };
}

export function createDefaultOpeningSpec(
  kind: OpeningKind,
  wall: WallSide,
  dimensions: RoomDimensions,
  existingOpenings: RoomOpening[],
  furniture: FurnitureInstance[] = [],
): { ok: true; opening: RoomOpening } | { ok: false; error: string } {
  const defaultWidth = kind === 'door' ? 0.92 : 1.3;
  const defaultHeight =
    kind === 'door'
      ? Math.min(2.1, dimensions.height - OPENING_LIMITS.minHeaderMargin)
      : Math.min(1.25, dimensions.height - 0.85 - OPENING_LIMITS.minHeaderMargin);
  const defaultSill = kind === 'door' ? 0 : 0.85;

  const placement = findAvailableOpeningPosition(
    wall,
    defaultWidth,
    dimensions,
    existingOpenings,
    furniture,
    { bottom: defaultSill, top: defaultSill + defaultHeight },
  );
  if (!placement.ok || placement.normalizedPosition === undefined) {
    return { ok: false, error: placement.reason ?? 'Cannot place opening on selected wall.' };
  }

  const slug = `${kind}-${wall}`;
  const existingIds = new Set(existingOpenings.map((o) => o.id));
  let idx = 1;
  while (existingIds.has(`${slug}-${String(idx).padStart(2, '0')}`)) {
    idx++;
  }
  const id = `${slug}-${String(idx).padStart(2, '0')}`;
  const label = `${getWallLabel(wall)} ${kind === 'door' ? 'Door' : 'Window'}${idx > 1 ? ` ${idx}` : ''}`;

  const candidate: RoomOpening = {
    id,
    kind,
    wall,
    normalizedPosition: placement.normalizedPosition,
    width: defaultWidth,
    height: Math.round(defaultHeight * 100) / 100,
    sillHeight: defaultSill,
    label,
  };

  const validation = validateOpeningAgainstRoom(
    candidate,
    dimensions,
    existingOpenings.filter((o) => o.wall === wall),
  );
  if (!validation.valid) {
    return { ok: false, error: validation.errors[0]! };
  }
  return { ok: true, opening: candidate };
}
