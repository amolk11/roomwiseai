import {
  DEFAULT_POSITION_SNAP,
  getCatalogFootprint,
  snapValue,
  validateAndResolvePlacement,
  type PlacementResolution,
} from '../geometry/bounds';
import type { CatalogItem, FurnitureInstance, ProjectDocument } from '../types/room';
import { DEFAULT_SPATIAL_CONFIG } from './config';
import { evaluateCollisionPair } from './collisionPolicy';
import { getFurnitureOBB, getOpeningAccessOBB } from './obb';
import { testOBBSAT } from './sat';
import type { SpatialAnalysisConfig } from './types';

function checkCandidateConflicts(
  candidate: FurnitureInstance,
  catalogItem: CatalogItem,
  project: ProjectDocument,
  config: SpatialAnalysisConfig,
): { hasHardCollision: boolean; hitsDoorApproach: boolean; collisionDetail?: string } {
  const obbMap = new Map<string, ReturnType<typeof getFurnitureOBB> & object>();
  const candOBB = getFurnitureOBB(candidate, catalogItem);
  if (!candOBB) {
    return { hasHardCollision: true, hitsDoorApproach: false, collisionDetail: 'Invalid dimensions.' };
  }
  obbMap.set(candidate.id, candOBB);

  for (const existing of project.furniture) {
    if (existing.id === candidate.id) continue;
    const eOBB = getFurnitureOBB(existing);
    if (eOBB) obbMap.set(existing.id, eOBB);
    const col = evaluateCollisionPair(candidate, existing, config, obbMap);
    if (col?.blocking) {
      return {
        hasHardCollision: true,
        hitsDoorApproach: false,
        collisionDetail: col.detail,
      };
    }
  }

  let hitsDoorApproach = false;
  if (!catalogItem.isFloorCover) {
    for (const op of project.openings) {
      if (op.kind !== 'door') continue;
      const doorOBB = getOpeningAccessOBB(op, project.dimensions, config.clearances.doorApproach);
      if (testOBBSAT(candOBB, doorOBB, config.horizontalTolerance).intersects) {
        hitsDoorApproach = true;
        break;
      }
    }
  }

  return { hasHardCollision: false, hitsDoorApproach };
}

/**
 * Deterministic collision-aware & doorway-aware initial placement search when adding from catalog.
 * Prefers room-valid, SAT collision-free spots clear of doorway approaches; rejects when no
 * collision-free placement fits rather than spawning an overlapping object.
 */
export function findSpatialInitialPlacementPosition(
  project: ProjectDocument,
  catalogItem: CatalogItem,
  config: SpatialAnalysisConfig = DEFAULT_SPATIAL_CONFIG,
): PlacementResolution {
  const dimensions = project.dimensions;
  const footprint = getCatalogFootprint(catalogItem);
  const cx = snapValue(dimensions.width * 0.5, DEFAULT_POSITION_SNAP);
  const cz = snapValue(dimensions.length * 0.5, DEFAULT_POSITION_SNAP);

  // Spiral scan + systematic fallback lattice across full room floor
  const candidates: [number, number][] = [[cx, cz]];
  const maxRings = Math.ceil(Math.max(dimensions.width, dimensions.length) / 0.35);
  for (let ring = 1; ring <= maxRings; ring++) {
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
  for (let gx = 0.25; gx <= dimensions.width - 0.25; gx += 0.3) {
    for (let gz = 0.25; gz <= dimensions.length - 0.25; gz += 0.3) {
      candidates.push([snapValue(gx, DEFAULT_POSITION_SNAP), snapValue(gz, DEFAULT_POSITION_SNAP)]);
    }
  }

  const rotations = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
  let fallbackNoCollisionDoorway: PlacementResolution | null = null;
  let lastConflictReason = 'No collision-free space remains inside the room.';

  for (const rotY of rotations) {
    for (const [px, pz] of candidates) {
      const res = validateAndResolvePlacement({
        dimensions,
        footprint,
        proposedX: px,
        proposedZ: pz,
        proposedRotationY: rotY,
        snapEnabled: true,
        policy: 'clamp',
      });
      if (!res.valid) continue;

      const cand: FurnitureInstance = {
        id: '__candidate_add__',
        catalogId: catalogItem.id,
        label: catalogItem.name,
        position: [res.x, 0, res.z],
        rotationY: res.rotationY,
        scale: [1, 1, 1],
      };
      const conflict = checkCandidateConflicts(cand, catalogItem, project, config);
      if (conflict.hasHardCollision) {
        if (conflict.collisionDetail) lastConflictReason = conflict.collisionDetail;
        continue;
      }
      if (!conflict.hitsDoorApproach) {
        return res;
      }
      if (!fallbackNoCollisionDoorway) {
        fallbackNoCollisionDoorway = res;
      }
    }
  }

  if (fallbackNoCollisionDoorway) {
    return fallbackNoCollisionDoorway;
  }

  const boundsOnly = validateAndResolvePlacement({
    dimensions,
    footprint,
    proposedX: cx,
    proposedZ: cz,
    proposedRotationY: 0,
    snapEnabled: false,
    policy: 'reject',
  });

  return {
    valid: false,
    x: cx,
    z: cz,
    rotationY: 0,
    wasClamped: false,
    reason: !boundsOnly.valid
      ? boundsOnly.reason
      : `Cannot add ${catalogItem.name}: no collision-free placement exists (${lastConflictReason})`,
    bounds: boundsOnly.bounds,
  };
}

/**
 * Deterministic collision-aware duplicate placement search preserving orientation and doorway clearance.
 */
export function findSpatialDuplicatePlacementPosition(
  project: ProjectDocument,
  sourceItem: FurnitureInstance,
  catalogItem: CatalogItem,
  config: SpatialAnalysisConfig = DEFAULT_SPATIAL_CONFIG,
): PlacementResolution {
  const dimensions = project.dimensions;
  const footprint = getCatalogFootprint(catalogItem, sourceItem.scale);

  const offsets: [number, number][] = [
    [0.6, 0.0],
    [-0.6, 0.0],
    [0.0, 0.6],
    [0.0, -0.6],
    [0.6, 0.6],
    [-0.6, 0.6],
    [0.6, -0.6],
    [-0.6, -0.6],
    [1.0, 0.0],
    [-1.0, 0.0],
    [0.0, 1.0],
    [0.0, -1.0],
    [1.2, 0.8],
    [-1.2, 0.8],
    [1.2, -0.8],
    [-1.2, -0.8],
    [1.8, 0.0],
    [-1.8, 0.0],
    [0.0, 1.8],
    [0.0, -1.8],
  ];

  let fallbackDoorOverlap: PlacementResolution | null = null;
  let lastConflict = 'No collision-free space nearby for duplicate.';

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

    const cand: FurnitureInstance = {
      ...sourceItem,
      id: '__candidate_dup__',
      position: [res.x, sourceItem.position[1], res.z],
      rotationY: res.rotationY,
    };
    const conflict = checkCandidateConflicts(cand, catalogItem, project, config);
    if (conflict.hasHardCollision) {
      if (conflict.collisionDetail) lastConflict = conflict.collisionDetail;
      continue;
    }
    if (!conflict.hitsDoorApproach) return res;
    if (!fallbackDoorOverlap) fallbackDoorOverlap = res;
  }

  // Systematic fallback search across full room if local offsets are full
  for (let gx = 0.3; gx <= dimensions.width - 0.3; gx += 0.35) {
    for (let gz = 0.3; gz <= dimensions.length - 0.3; gz += 0.35) {
      const res = validateAndResolvePlacement({
        dimensions,
        footprint,
        proposedX: gx,
        proposedZ: gz,
        proposedRotationY: sourceItem.rotationY,
        snapEnabled: true,
        policy: 'clamp',
      });
      if (!res.valid) continue;
      const cand: FurnitureInstance = {
        ...sourceItem,
        id: '__candidate_dup__',
        position: [res.x, sourceItem.position[1], res.z],
        rotationY: res.rotationY,
      };
      const conflict = checkCandidateConflicts(cand, catalogItem, project, config);
      if (!conflict.hasHardCollision && !conflict.hitsDoorApproach) return res;
      if (!conflict.hasHardCollision && !fallbackDoorOverlap) fallbackDoorOverlap = res;
    }
  }

  if (fallbackDoorOverlap) return fallbackDoorOverlap;

  return {
    valid: false,
    x: sourceItem.position[0],
    z: sourceItem.position[2],
    rotationY: sourceItem.rotationY,
    wasClamped: false,
    reason: `Cannot duplicate ${sourceItem.label}: ${lastConflict}`,
    bounds: getFurnitureOBB(sourceItem, catalogItem)?.bounds ?? {
      minX: sourceItem.position[0],
      maxX: sourceItem.position[0],
      minZ: sourceItem.position[2],
      maxZ: sourceItem.position[2],
    },
  };
}
