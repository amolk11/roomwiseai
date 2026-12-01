import { getCatalogItem, getEffectiveDimensions } from '../catalog/furnitureCatalog';
import { getCatalogFootprint, localXZToWorld } from '../geometry/bounds';
import {
  getOpeningHorizontalInterval,
  getWallFrame,
  wallLocalToWorld,
} from '../geometry/wallFrame';
import type {
  CatalogItem,
  FurnitureInstance,
  RoomDimensions,
  RoomOpening,
  SolidSubVolumeLocal,
} from '../types/room';
import type { OBB2D, WorldBounds2D } from './types';

function computeBoundsFromCorners(corners: [number, number][]): WorldBounds2D {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const [x, z] of corners) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return { minX, maxX, minZ, maxZ };
}

/**
 * Constructs an oriented 2D bounding box + vertical Y interval from local center offset,
 * half extents, pivot XZ, and Three.js +Y Euler yaw rotation using canonical `localXZToWorld`.
 */
export function buildOBB2D(params: {
  posX: number;
  posZ: number;
  rotationY: number;
  halfWidth: number;
  halfDepth: number;
  centerOffset?: [number, number];
  yMin: number;
  yMax: number;
}): OBB2D {
  const {
    posX,
    posZ,
    rotationY,
    halfWidth,
    halfDepth,
    centerOffset = [0, 0],
    yMin,
    yMax,
  } = params;

  const cos = Math.cos(rotationY);
  const sin = Math.sin(rotationY);

  const [ox, oz] = centerOffset;
  const center = localXZToWorld(ox, oz, posX, posZ, rotationY);

  // Local +X -> (cos, -sin), Local +Z -> (sin, cos)
  const u0: [number, number] = [cos, -sin];
  const u1: [number, number] = [sin, cos];

  const corners: [number, number][] = [
    localXZToWorld(ox - halfWidth, oz - halfDepth, posX, posZ, rotationY),
    localXZToWorld(ox + halfWidth, oz - halfDepth, posX, posZ, rotationY),
    localXZToWorld(ox + halfWidth, oz + halfDepth, posX, posZ, rotationY),
    localXZToWorld(ox - halfWidth, oz + halfDepth, posX, posZ, rotationY),
  ];

  return {
    center,
    axes: [u0, u1],
    halfExtents: [Math.max(1e-6, halfWidth), Math.max(1e-6, halfDepth)],
    corners,
    bounds: computeBoundsFromCorners(corners),
    yRange: [yMin, yMax],
  };
}

/** Validates finite instance transforms & builds oriented bounding box for a furniture instance. */
export function getFurnitureOBB(
  instance: FurnitureInstance,
  catalogItem?: CatalogItem,
): OBB2D | null {
  const cat = catalogItem ?? getCatalogItem(instance.catalogId);
  if (!cat) return null;
  if (
    !instance.position.every(Number.isFinite) ||
    !instance.scale.every((n) => Number.isFinite(n) && n > 0) ||
    !Number.isFinite(instance.rotationY)
  ) {
    return null;
  }

  const fp = getCatalogFootprint(cat, instance.scale);
  const eff = getEffectiveDimensions(cat, instance.scale);
  const yMin = instance.position[1];
  const yMax = yMin + eff.height;

  return buildOBB2D({
    posX: instance.position[0],
    posZ: instance.position[2],
    rotationY: instance.rotationY,
    halfWidth: fp.width * 0.5,
    halfDepth: fp.depth * 0.5,
    centerOffset: fp.centerOffset,
    yMin,
    yMax,
  });
}

/** Transforms a catalog-local sub-volume (e.g., desk pedestal or upper backrest) to world OBB2D. */
export function getLocalSubVolumeOBB(
  instance: FurnitureInstance,
  sub: Pick<SolidSubVolumeLocal, 'minX' | 'maxX' | 'minY' | 'maxY' | 'minZ' | 'maxZ'>,
): OBB2D {
  const sx = instance.scale[0];
  const sy = instance.scale[1];
  const sz = instance.scale[2];
  const lxCenter = (sub.minX + sub.maxX) * 0.5 * sx;
  const lzCenter = (sub.minZ + sub.maxZ) * 0.5 * sz;
  const halfW = Math.max(1e-5, (sub.maxX - sub.minX) * 0.5 * sx);
  const halfD = Math.max(1e-5, (sub.maxZ - sub.minZ) * 0.5 * sz);
  const yMin = instance.position[1] + sub.minY * sy;
  const yMax = instance.position[1] + sub.maxY * sy;

  return buildOBB2D({
    posX: instance.position[0],
    posZ: instance.position[2],
    rotationY: instance.rotationY,
    halfWidth: halfW,
    halfDepth: halfD,
    centerOffset: [lxCenter, lzCenter],
    yMin,
    yMax,
  });
}

/**
 * Builds an interior clearance / approach OBB projecting inward from a wall opening (`door` / `window`).
 */
export function getOpeningAccessOBB(
  opening: RoomOpening,
  dimensions: RoomDimensions,
  depth: number,
  yMin = 0,
  yMax = dimensions.height,
): OBB2D {
  const frame = getWallFrame(opening.wall, dimensions);
  const { center: centerU } = getOpeningHorizontalInterval(opening, frame.span);
  const worldPivot = wallLocalToWorld(frame, centerU, 0, depth * 0.5);

  return buildOBB2D({
    posX: worldPivot[0],
    posZ: worldPivot[2],
    rotationY: frame.rotationY,
    halfWidth: opening.width * 0.5,
    halfDepth: depth * 0.5,
    centerOffset: [0, 0],
    yMin,
    yMax,
  });
}

/** Transforms a local XZ direction vector into a normalized world XZ direction vector. */
export function localDirectionToWorld(
  localDir: readonly [number, number],
  rotationY: number,
): [number, number] {
  const cos = Math.cos(rotationY);
  const sin = Math.sin(rotationY);
  const wx = localDir[0] * cos + localDir[1] * sin;
  const wz = -localDir[0] * sin + localDir[1] * cos;
  const len = Math.hypot(wx, wz) || 1;
  return [wx / len, wz / len];
}

/** Fast broad-phase AABB overlap predicate with optional padding. */
export function aabbOverlap2D(a: WorldBounds2D, b: WorldBounds2D, pad = 0): boolean {
  return (
    a.minX <= b.maxX + pad &&
    a.maxX + pad >= b.minX &&
    a.minZ <= b.maxZ + pad &&
    a.maxZ + pad >= b.minZ
  );
}

/** Exact Euclidean distance from point (px, pz) to an oriented bounding box (0 when inside). */
export function pointToOBBDistance(px: number, pz: number, obb: OBB2D): number {
  const dx = px - obb.center[0];
  const dz = pz - obb.center[1];
  const proj0 = dx * obb.axes[0][0] + dz * obb.axes[0][1];
  const proj1 = dx * obb.axes[1][0] + dz * obb.axes[1][1];
  const clamp0 = Math.max(-obb.halfExtents[0], Math.min(obb.halfExtents[0], proj0));
  const clamp1 = Math.max(-obb.halfExtents[1], Math.min(obb.halfExtents[1], proj1));
  return Math.hypot(proj0 - clamp0, proj1 - clamp1);
}

/** Vertical Y-interval overlap between two vertical intervals (positive = overlaps in m). */
export function computeVerticalOverlap(a: [number, number], b: [number, number]): number {
  return Math.min(a[1], b[1]) - Math.max(a[0], b[0]);
}

/**
 * Computes exact unobstructed distance inside a directional clearance OBB from its anchor face
 * along `outwardDirection` (`0..requiredDepth`), clipped cleanly to room interior walls
 * and any blocking solid obstacles intersecting the zone rectangle.
 */
export function measureDirectionalClearanceDepth(params: {
  zoneOBB: OBB2D;
  outwardDirection: readonly [number, number];
  requiredDepth: number;
  dimensions: Pick<RoomDimensions, 'width' | 'length'>;
  obstacles: OBB2D[];
  intersectsTest: (a: OBB2D, b: OBB2D) => boolean;
}): { actualClearance: number; clippedByBoundary: boolean } {
  const { zoneOBB, outwardDirection, requiredDepth, dimensions, obstacles, intersectsTest } =
    params;

  const dirX = outwardDirection[0];
  const dirZ = outwardDirection[1];
  const halfDepth = requiredDepth * 0.5;
  // Base line of zone sits at center - outwardDirection * (requiredDepth * 0.5)
  const baseCenterX = zoneOBB.center[0] - dirX * halfDepth;
  const baseCenterZ = zoneOBB.center[1] - dirZ * halfDepth;

  let minDepth = requiredDepth;
  let clippedByBoundary = false;

  // Check interior boundary clipping across the span endpoints on the front corners of zoneOBB
  for (const [cx, cz] of zoneOBB.corners) {
    if (cx < -1e-6 || cx > dimensions.width + 1e-6 || cz < -1e-6 || cz > dimensions.length + 1e-6) {
      // Determine how far from the anchor face the corner hits a room wall along outwardDirection
      const rel = (cx - baseCenterX) * dirX + (cz - baseCenterZ) * dirZ;
      if (rel > 0) {
        let scaleLimit = rel;
        if (Math.abs(dirX) > 1e-6) {
          const wallX = dirX > 0 ? dimensions.width : 0;
          const distX = (wallX - (cx - dirX * rel)) / dirX;
          scaleLimit = Math.min(scaleLimit, Math.max(0, distX));
        }
        if (Math.abs(dirZ) > 1e-6) {
          const wallZ = dirZ > 0 ? dimensions.length : 0;
          const distZ = (wallZ - (cz - dirZ * rel)) / dirZ;
          scaleLimit = Math.min(scaleLimit, Math.max(0, distZ));
        }
        if (scaleLimit < minDepth) {
          minDepth = scaleLimit;
          clippedByBoundary = true;
        }
      }
    }
  }

  // For each blocking obstacle intersecting the clearance zone, measure its minimum projection
  // along `outwardDirection` relative to the zone's anchor base line (exact polygon vertex projection).
  for (const obs of obstacles) {
    if (!intersectsTest(zoneOBB, obs)) continue;
    let obsMinRel = Infinity;
    for (const [ox, oz] of obs.corners) {
      const rel = (ox - baseCenterX) * dirX + (oz - baseCenterZ) * dirZ;
      if (rel < obsMinRel) obsMinRel = rel;
    }
    const clampedObsDepth = Math.max(0, Math.min(requiredDepth, obsMinRel));
    if (clampedObsDepth < minDepth) {
      minDepth = clampedObsDepth;
    }
  }

  return {
    actualClearance: Math.max(0, Math.round(minDepth * 1000) / 1000),
    clippedByBoundary,
  };
}
