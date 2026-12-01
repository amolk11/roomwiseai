import type { CatalogItem, FurnitureInstance, RoomDimensions } from '../types/room';

const EPS = 1e-6;

export interface FootprintRect {
  width: number;
  depth: number;
  centerOffset?: [number, number];
}

export interface WorldBounds2D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface ValidIntervalResult {
  fits: boolean;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  reason?: string;
}

export interface PlacementResolution {
  valid: boolean;
  x: number;
  z: number;
  rotationY: number;
  wasClamped: boolean;
  reason?: string;
  bounds: WorldBounds2D;
}

export const DEFAULT_POSITION_SNAP = 0.1; // meters
export const DEFAULT_ROTATION_SNAP_DEG = 15; // degrees

/** Normalizes any finite angle in radians to [-PI, PI). */
export function normalizeAngleRad(rad: number): number {
  if (!Number.isFinite(rad)) return 0;
  let wrapped = ((rad + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
  if (Math.abs(wrapped - Math.PI) < EPS) wrapped = -Math.PI;
  return Object.is(wrapped, -0) ? 0 : wrapped;
}

/** Normalizes degrees into [0, 360). */
export function normalizeYawDeg(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  const wrapped = ((deg % 360) + 360) % 360;
  const rounded = Math.abs(wrapped - 360) < EPS ? 0 : wrapped;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function radToYawDeg(rad: number): number {
  return normalizeYawDeg((rad * 180) / Math.PI);
}

export function yawDegToRad(deg: number): number {
  return normalizeAngleRad((deg * Math.PI) / 180);
}

/** Snaps a finite numeric value to the nearest step multiple, eliminating -0. */
export function snapValue(value: number, step: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(step) || step <= 0) return value;
  const snapped = Math.round(value / step) * step;
  const clean = Math.round(snapped * 1e6) / 1e6;
  return Object.is(clean, -0) ? 0 : clean;
}

/**
 * Canonical Three.js +Y rotation transform mapping local (lx, lz) around pivot (posX, posZ)
 * to world [X, Z] coordinates:
 *   xWorld = posX + lx * cos(theta) + lz * sin(theta)
 *   zWorld = posZ - lx * sin(theta) + lz * cos(theta)
 */
export function localXZToWorld(
  lx: number,
  lz: number,
  posX: number,
  posZ: number,
  rotationY: number,
): [number, number] {
  const cos = Math.cos(rotationY);
  const sin = Math.sin(rotationY);
  return [posX + lx * cos + lz * sin, posZ - lx * sin + lz * cos];
}

/**
 * Computes the 4 world-space XZ corners of a rectangular footprint rotated by Three.js rotationY
 * around the instance pivot (posX, posZ), supporting centered and non-centered footprint offsets.
 */
export function getWorldFootprintCorners(
  footprint: FootprintRect,
  posX: number,
  posZ: number,
  rotationY: number,
): [number, number][] {
  const hw = footprint.width * 0.5;
  const hd = footprint.depth * 0.5;
  const ox = footprint.centerOffset?.[0] ?? 0;
  const oz = footprint.centerOffset?.[1] ?? 0;

  const localCorners: [number, number][] = [
    [ox - hw, oz - hd],
    [ox + hw, oz - hd],
    [ox + hw, oz + hd],
    [ox - hw, oz + hd],
  ];

  return localCorners.map(([lx, lz]) => localXZToWorld(lx, lz, posX, posZ, rotationY));
}

/** Computes world AABB bounds of the rotated footprint relative to an arbitrary pivot. */
export function getWorldFootprintBounds(
  footprint: FootprintRect,
  posX: number,
  posZ: number,
  rotationY: number,
): WorldBounds2D {
  const corners = getWorldFootprintCorners(footprint, posX, posZ, rotationY);
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (const [cx, cz] of corners) {
    if (cx < minX) minX = cx;
    if (cx > maxX) maxX = cx;
    if (cz < minZ) minZ = cz;
    if (cz > maxZ) maxZ = cz;
  }

  return { minX, maxX, minZ, maxZ };
}

/** Computes valid pivot X and Z center intervals keeping the entire footprint inside [0, width] x [0, length]. */
export function getValidCenterInterval(
  dimensions: Pick<RoomDimensions, 'width' | 'length'>,
  footprint: FootprintRect,
  rotationY: number,
): ValidIntervalResult {
  if (
    !Number.isFinite(dimensions.width) ||
    !Number.isFinite(dimensions.length) ||
    dimensions.width <= 0 ||
    dimensions.length <= 0
  ) {
    return {
      fits: false,
      minX: 0,
      maxX: 0,
      minZ: 0,
      maxZ: 0,
      reason: 'Room dimensions must be positive finite numbers.',
    };
  }

  if (
    !Number.isFinite(footprint.width) ||
    !Number.isFinite(footprint.depth) ||
    footprint.width <= 0 ||
    footprint.depth <= 0
  ) {
    return {
      fits: false,
      minX: 0,
      maxX: 0,
      minZ: 0,
      maxZ: 0,
      reason: 'Furniture dimensions must be positive finite numbers.',
    };
  }

  if (!Number.isFinite(rotationY)) {
    return {
      fits: false,
      minX: 0,
      maxX: 0,
      minZ: 0,
      maxZ: 0,
      reason: 'Rotation angle must be finite.',
    };
  }

  // Evaluate relative bounds around origin (0, 0)
  const rel = getWorldFootprintBounds(footprint, 0, 0, rotationY);
  const minX = -rel.minX;
  const maxX = dimensions.width - rel.maxX;
  const minZ = -rel.minZ;
  const maxZ = dimensions.length - rel.maxZ;

  if (minX > maxX + EPS || minZ > maxZ + EPS) {
    const spanX = rel.maxX - rel.minX;
    const spanZ = rel.maxZ - rel.minZ;
    return {
      fits: false,
      minX,
      maxX,
      minZ,
      maxZ,
      reason: `Item footprint (${spanX.toFixed(2)} × ${spanZ.toFixed(2)} m at current angle) exceeds room bounds (${dimensions.width.toFixed(2)} × ${dimensions.length.toFixed(2)} m).`,
    };
  }

  // Collapse tiny floating-point inversion when exact fit occurs
  const safeMaxX = Math.max(minX, maxX);
  const safeMaxZ = Math.max(minZ, maxZ);

  return {
    fits: true,
    minX: Math.round(minX * 1e6) / 1e6,
    maxX: Math.round(safeMaxX * 1e6) / 1e6,
    minZ: Math.round(minZ * 1e6) / 1e6,
    maxZ: Math.round(safeMaxZ * 1e6) / 1e6,
  };
}

export interface ValidatePlacementInput {
  dimensions: Pick<RoomDimensions, 'width' | 'length'>;
  footprint: FootprintRect;
  proposedX: number;
  proposedZ: number;
  proposedRotationY: number;
  snapEnabled: boolean;
  positionStep?: number;
  rotationStepDeg?: number;
  policy: 'clamp' | 'reject';
}

/**
 * Validates and optionally snaps/clamps a proposed XZ position and Y rotation against room walls.
 * Snapping is ALWAYS applied prior to boundary enforcement so snapped coordinates never exceed walls.
 */
export function validateAndResolvePlacement(
  input: ValidatePlacementInput,
): PlacementResolution {
  const {
    dimensions,
    footprint,
    proposedX,
    proposedZ,
    proposedRotationY,
    snapEnabled,
    positionStep = DEFAULT_POSITION_SNAP,
    rotationStepDeg = DEFAULT_ROTATION_SNAP_DEG,
    policy,
  } = input;

  if (
    !Number.isFinite(proposedX) ||
    !Number.isFinite(proposedZ) ||
    !Number.isFinite(proposedRotationY)
  ) {
    return {
      valid: false,
      x: 0,
      z: 0,
      rotationY: 0,
      wasClamped: false,
      reason: 'Coordinates and rotation must be finite numbers.',
      bounds: { minX: 0, maxX: 0, minZ: 0, maxZ: 0 },
    };
  }

  // Step 1: Snap/normalize rotation first so rotated footprint bounds are exact
  const rawDeg = radToYawDeg(proposedRotationY);
  const resolvedDeg = snapEnabled ? snapValue(rawDeg, rotationStepDeg) : rawDeg;
  const resolvedRot = yawDegToRad(resolvedDeg);

  // Step 2: Check whether item fits in room at this orientation
  const interval = getValidCenterInterval(dimensions, footprint, resolvedRot);
  if (!interval.fits) {
    return {
      valid: false,
      x: proposedX,
      z: proposedZ,
      rotationY: resolvedRot,
      wasClamped: false,
      reason: interval.reason,
      bounds: {
        minX: interval.minX,
        maxX: interval.maxX,
        minZ: interval.minZ,
        maxZ: interval.maxZ,
      },
    };
  }

  // Step 3: Snap position BEFORE boundary check/clamp
  const snappedX = snapEnabled ? snapValue(proposedX, positionStep) : proposedX;
  const snappedZ = snapEnabled ? snapValue(proposedZ, positionStep) : proposedZ;

  const outOfX = snappedX < interval.minX - EPS || snappedX > interval.maxX + EPS;
  const outOfZ = snappedZ < interval.minZ - EPS || snappedZ > interval.maxZ + EPS;

  if (policy === 'reject' && (outOfX || outOfZ)) {
    const msgs: string[] = [];
    if (outOfX) {
      msgs.push(`X must be within [${interval.minX.toFixed(2)}, ${interval.maxX.toFixed(2)}] m`);
    }
    if (outOfZ) {
      msgs.push(`Z must be within [${interval.minZ.toFixed(2)}, ${interval.maxZ.toFixed(2)}] m`);
    }
    return {
      valid: false,
      x: snappedX,
      z: snappedZ,
      rotationY: resolvedRot,
      wasClamped: false,
      reason: `Outside room boundary: ${msgs.join('; ')}.`,
      bounds: getWorldFootprintBounds(footprint, snappedX, snappedZ, resolvedRot),
    };
  }

  const clampedX = Math.min(interval.maxX, Math.max(interval.minX, snappedX));
  const clampedZ = Math.min(interval.maxZ, Math.max(interval.minZ, snappedZ));
  const finalX = Math.round(clampedX * 1e6) / 1e6;
  const finalZ = Math.round(clampedZ * 1e6) / 1e6;

  return {
    valid: true,
    x: Object.is(finalX, -0) ? 0 : finalX,
    z: Object.is(finalZ, -0) ? 0 : finalZ,
    rotationY: resolvedRot,
    wasClamped: outOfX || outOfZ,
    bounds: getWorldFootprintBounds(footprint, finalX, finalZ, resolvedRot),
  };
}

export function getCatalogFootprint(
  catalogItem: CatalogItem,
  scale: [number, number, number] = [1, 1, 1],
): FootprintRect {
  return {
    width: catalogItem.dimensions.width * scale[0],
    depth: catalogItem.dimensions.depth * scale[2],
    centerOffset: [
      catalogItem.footprint.centerOffset[0] * scale[0],
      catalogItem.footprint.centerOffset[1] * scale[2],
    ],
  };
}

function boxesOverlap2D(a: WorldBounds2D, b: WorldBounds2D, margin = 0.05): boolean {
  return (
    a.minX < b.maxX + margin &&
    a.maxX + margin > b.minX &&
    a.minZ < b.maxZ + margin &&
    a.maxZ + margin > b.minZ
  );
}

function getFloorItemBoundsList(
  furniture: FurnitureInstance[],
  catalogLookup: Record<string, CatalogItem>,
  excludeIds: Set<string> = new Set(),
): WorldBounds2D[] {
  const result: WorldBounds2D[] = [];
  for (const item of furniture) {
    if (excludeIds.has(item.id)) continue;
    const cat = catalogLookup[item.catalogId];
    if (!cat || cat.placementType !== 'floor') continue;
    // Rugs lie flat on the floor and shouldn't block placing chairs/beds above them
    if (cat.id === 'area_rug') continue;
    result.push(
      getWorldFootprintBounds(
        getCatalogFootprint(cat, item.scale),
        item.position[0],
        item.position[2],
        item.rotationY,
      ),
    );
  }
  return result;
}

/**
 * Finds a deterministic valid initial placement inside the room when adding from catalog,
 * preferring unoccupied floor spots before falling back to a boundary-valid center position.
 */
export function findInitialPlacementPosition(
  dimensions: Pick<RoomDimensions, 'width' | 'length'>,
  catalogItem: CatalogItem,
  existingFurniture: FurnitureInstance[],
  catalogLookup: Record<string, CatalogItem>,
): PlacementResolution {
  const footprint = getCatalogFootprint(catalogItem);
  const cx = snapValue(dimensions.width * 0.5, DEFAULT_POSITION_SNAP);
  const cz = snapValue(dimensions.length * 0.5, DEFAULT_POSITION_SNAP);
  const occupied = getFloorItemBoundsList(existingFurniture, catalogLookup);

  // Spiral outward from room center in 0.30m increments
  const candidates: [number, number][] = [[cx, cz]];
  for (let ring = 1; ring <= 6; ring++) {
    const step = ring * 0.35;
    candidates.push(
      [cx + step, cz],
      [cx - step, cz],
      [cx, cz + step],
      [cx, cz - step],
      [cx + step, cz + step],
      [cx - step, cz - step],
      [cx + step, cz - step],
      [cx - step, cz + step],
    );
  }

  let firstValid: PlacementResolution | null = null;
  for (const [px, pz] of candidates) {
    const res = validateAndResolvePlacement({
      dimensions,
      footprint,
      proposedX: px,
      proposedZ: pz,
      proposedRotationY: 0,
      snapEnabled: true,
      policy: 'clamp',
    });
    if (!res.valid) continue;
    if (!firstValid) firstValid = res;
    if (!occupied.some((occ) => boxesOverlap2D(res.bounds, occ))) {
      return res;
    }
  }

  return (
    firstValid ??
    validateAndResolvePlacement({
      dimensions,
      footprint,
      proposedX: cx,
      proposedZ: cz,
      proposedRotationY: 0,
      snapEnabled: false,
      policy: 'reject',
    })
  );
}

/**
 * Finds a deterministic boundary-valid offset placement when duplicating an existing item,
 * avoiding direct overlap with the source item whenever space allows.
 */
export function findDuplicatePlacementPosition(
  dimensions: Pick<RoomDimensions, 'width' | 'length'>,
  sourceItem: FurnitureInstance,
  catalogItem: CatalogItem,
  existingFurniture: FurnitureInstance[],
  catalogLookup: Record<string, CatalogItem>,
): PlacementResolution {
  const footprint = getCatalogFootprint(catalogItem, sourceItem.scale);
  const occupied = getFloorItemBoundsList(existingFurniture, catalogLookup);
  const sourceBounds = getWorldFootprintBounds(
    footprint,
    sourceItem.position[0],
    sourceItem.position[2],
    sourceItem.rotationY,
  );

  const offsets: [number, number][] = [
    [0.5, 0.5],
    [-0.5, 0.5],
    [0.5, -0.5],
    [-0.5, -0.5],
    [0.8, 0],
    [-0.8, 0],
    [0, 0.8],
    [0, -0.8],
    [1.1, 0.6],
    [-1.1, 0.6],
    [1.1, -0.6],
    [-1.1, -0.6],
  ];

  let nonOverlappingSource: PlacementResolution | null = null;
  let fallbackValid: PlacementResolution | null = null;

  for (const [dx, dz] of offsets) {
    const res = validateAndResolvePlacement({
      dimensions,
      footprint,
      proposedX: sourceItem.position[0] + dx,
      proposedZ: sourceItem.position[2] + dz,
      proposedRotationY: sourceItem.rotationY,
      snapEnabled: false,
      policy: 'clamp',
    });
    if (!res.valid) continue;
    if (!fallbackValid) fallbackValid = res;

    const hitsAll = occupied.some((occ) => boxesOverlap2D(res.bounds, occ));
    if (!hitsAll) return res;

    if (!nonOverlappingSource && !boxesOverlap2D(res.bounds, sourceBounds)) {
      nonOverlappingSource = res;
    }
  }

  return (
    nonOverlappingSource ??
    fallbackValid ??
    validateAndResolvePlacement({
      dimensions,
      footprint,
      proposedX: sourceItem.position[0],
      proposedZ: sourceItem.position[2],
      proposedRotationY: sourceItem.rotationY,
      snapEnabled: false,
      policy: 'reject',
    })
  );
}
