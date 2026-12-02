import { getCatalogItem, getEffectiveDimensions } from '../catalog/furnitureCatalog';
import {
  DEFAULT_POSITION_SNAP,
  getCatalogFootprint,
  snapValue,
  validateAndResolvePlacement,
} from '../geometry/bounds';
import { getWallFrame, wallLocalToWorld } from '../geometry/wallFrame';
import { evaluateCollisionPair } from '../spatial/collisionPolicy';
import { DEFAULT_SPATIAL_CONFIG } from '../spatial/config';
import { getFurnitureOBB, getOpeningAccessOBB } from '../spatial/obb';
import { testOBBSAT } from '../spatial/sat';
import type { CatalogItem, FurnitureInstance, ProjectDocument, WallSide } from '../types/room';
import type { SemanticMoveTarget, SemanticRotationTarget } from './types';

export interface TargetResolutionResult {
  ok: boolean;
  position?: [number, number, number];
  rotationY?: number;
  reason?: string;
}

function getWallAlignedRotationY(wall: WallSide): number {
  switch (wall) {
    case 'north':
      return 0; // Back (-Z) against North wall, front faces South (+Z)
    case 'south':
      return Math.PI; // Back against South wall, front faces North (-Z)
    case 'west':
      return Math.PI / 2; // Front faces East (+X)
    case 'east':
      return -Math.PI / 2; // Front faces West (-X)
  }
}

function isCandidatePoseClear(
  candidate: FurnitureInstance,
  catalogItem: CatalogItem,
  project: ProjectDocument,
): boolean {
  const obbMap = new Map<string, NonNullable<ReturnType<typeof getFurnitureOBB>>>();
  const candOBB = getFurnitureOBB(candidate, catalogItem);
  if (!candOBB) return false;
  obbMap.set(candidate.id, candOBB);

  for (const other of project.furniture) {
    if (other.id === candidate.id || other.supportId === candidate.id) continue;
    const otherOBB = getFurnitureOBB(other);
    if (otherOBB) obbMap.set(other.id, otherOBB);
    const col = evaluateCollisionPair(candidate, other, DEFAULT_SPATIAL_CONFIG, obbMap);
    if (col?.blocking) return false;
  }

  if (!catalogItem.isFloorCover) {
    for (const op of project.openings) {
      if (op.kind !== 'door') continue;
      const doorOBB = getOpeningAccessOBB(
        op,
        project.dimensions,
        DEFAULT_SPATIAL_CONFIG.clearances.doorApproach,
      );
      if (testOBBSAT(candOBB, doorOBB, DEFAULT_SPATIAL_CONFIG.horizontalTolerance).intersects) {
        return false;
      }
    }
  }

  return true;
}

function searchNearAnchor(params: {
  anchorX: number;
  anchorZ: number;
  rotationY: number;
  instance: FurnitureInstance;
  catalogItem: CatalogItem;
  project: ProjectDocument;
  maxRadiusM?: number;
}): [number, number, number] | null {
  const {
    anchorX,
    anchorZ,
    rotationY,
    instance,
    catalogItem,
    project,
    maxRadiusM = 2.0,
  } = params;
  const dims = project.dimensions;
  const footprint = getCatalogFootprint(catalogItem);

  const offsets: [number, number][] = [[0, 0]];
  const steps = Math.ceil(maxRadiusM / 0.2);
  for (let r = 1; r <= steps; r++) {
    const d = r * 0.2;
    offsets.push(
      [d, 0],
      [-d, 0],
      [0, d],
      [0, -d],
      [d, d],
      [-d, d],
      [d, -d],
      [-d, -d],
    );
  }

  for (const [dx, dz] of offsets) {
    const x = snapValue(anchorX + dx, DEFAULT_POSITION_SNAP);
    const z = snapValue(anchorZ + dz, DEFAULT_POSITION_SNAP);
    const resolved = validateAndResolvePlacement({
      dimensions: dims,
      footprint,
      proposedX: x,
      proposedZ: z,
      proposedRotationY: rotationY,
      snapEnabled: true,
      policy: 'clamp',
    });
    if (!resolved.valid) continue;

    // Ensure resolved point stays meaningfully close to semantic anchor
    const dist = Math.hypot(resolved.x - anchorX, resolved.z - anchorZ);
    if (dist > maxRadiusM + 0.35) continue;

    const candidate: FurnitureInstance = {
      ...instance,
      position: [resolved.x, instance.position[1], resolved.z],
      rotationY,
    };
    if (isCandidatePoseClear(candidate, catalogItem, project)) {
      return [resolved.x, instance.position[1], resolved.z];
    }
  }
  return null;
}

export function resolveSemanticMoveTarget(params: {
  project: ProjectDocument;
  instance: FurnitureInstance;
  target: SemanticMoveTarget;
}): TargetResolutionResult {
  const { project, instance, target } = params;
  const catalogItem = getCatalogItem(instance.catalogId);
  if (!catalogItem) {
    return { ok: false, reason: `Unknown catalog item "${instance.catalogId}".` };
  }
  if (catalogItem.placementType !== 'floor') {
    return {
      ok: false,
      reason: `"${instance.label}" is ${catalogItem.placementType}-mounted and cannot be freely moved on the floor.`,
    };
  }

  const effDims = getEffectiveDimensions(catalogItem, instance.scale);
  const footprint = getCatalogFootprint(catalogItem, instance.scale);

  if (target.kind === 'explicit_position') {
    const resolved = validateAndResolvePlacement({
      dimensions: project.dimensions,
      footprint,
      proposedX: target.x,
      proposedZ: target.z,
      proposedRotationY: instance.rotationY,
      snapEnabled: false,
      policy: 'reject',
    });
    if (!resolved.valid) {
      return {
        ok: false,
        reason: resolved.reason ?? 'Requested explicit position is outside room boundaries.',
      };
    }
    const nextPos: [number, number, number] = [resolved.x, instance.position[1], resolved.z];
    const candidate: FurnitureInstance = { ...instance, position: nextPos };
    if (!isCandidatePoseClear(candidate, catalogItem, project)) {
      return {
        ok: false,
        reason: `Explicit position (${target.x.toFixed(2)}, ${target.z.toFixed(2)}) conflicts with existing furniture or a doorway.`,
      };
    }
    return { ok: true, position: nextPos, rotationY: instance.rotationY };
  }

  if (target.kind === 'relative_translation') {
    const resolved = validateAndResolvePlacement({
      dimensions: project.dimensions,
      footprint,
      proposedX: instance.position[0] + target.deltaX,
      proposedZ: instance.position[2] + target.deltaZ,
      proposedRotationY: instance.rotationY,
      snapEnabled: false,
      policy: 'reject',
    });
    if (!resolved.valid) {
      return {
        ok: false,
        reason: resolved.reason ?? 'Relative translation moves furniture outside room bounds.',
      };
    }
    const nextPos: [number, number, number] = [resolved.x, instance.position[1], resolved.z];
    const candidate: FurnitureInstance = { ...instance, position: nextPos };
    if (!isCandidatePoseClear(candidate, catalogItem, project)) {
      return {
        ok: false,
        reason: `Relative translation for "${instance.label}" causes a collision or blocks a doorway.`,
      };
    }
    return { ok: true, position: nextPos, rotationY: instance.rotationY };
  }

  if (target.kind === 'near_opening') {
    const opening = project.openings.find((o) => o.id === target.openingId);
    if (!opening) {
      return { ok: false, reason: `Unknown opening "${target.openingId}".` };
    }
    const frame = getWallFrame(opening.wall, project.dimensions);
    const preferred = target.preferredDistanceM ?? effDims.depth * 0.5 + 0.18;
    const worldPt = wallLocalToWorld(
      frame,
      opening.normalizedPosition * frame.span,
      0,
      preferred,
    );
    const rotY = getWallAlignedRotationY(opening.wall);
    const found = searchNearAnchor({
      anchorX: worldPt[0],
      anchorZ: worldPt[2],
      rotationY: rotY,
      instance,
      catalogItem,
      project,
      maxRadiusM: 1.8,
    });
    if (!found) {
      return {
        ok: false,
        reason: `No collision-free placement found for "${instance.label}" near "${opening.label}".`,
      };
    }
    return { ok: true, position: found, rotationY: rotY };
  }

  if (target.kind === 'against_wall') {
    const frame = getWallFrame(target.wall, project.dimensions);
    const norm = target.normalizedPosition ?? 0.5;
    const offset = effDims.depth * 0.5 + 0.04;
    const worldPt = wallLocalToWorld(frame, norm * frame.span, 0, offset);
    const rotY = getWallAlignedRotationY(target.wall);
    const found = searchNearAnchor({
      anchorX: worldPt[0],
      anchorZ: worldPt[2],
      rotationY: rotY,
      instance,
      catalogItem,
      project,
      maxRadiusM: 1.8,
    });
    if (!found) {
      return {
        ok: false,
        reason: `No collision-free placement found for "${instance.label}" against the ${target.wall} wall.`,
      };
    }
    return { ok: true, position: found, rotationY: rotY };
  }

  if (target.kind === 'near_furniture') {
    const refItem = project.furniture.find((f) => f.id === target.targetFurnitureId);
    if (!refItem) {
      return { ok: false, reason: `Unknown target furniture "${target.targetFurnitureId}".` };
    }
    const refCat = getCatalogItem(refItem.catalogId);
    const refDims = refCat
      ? getEffectiveDimensions(refCat, refItem.scale)
      : { width: 0.5, depth: 0.5, height: 0.5 };
    const gap = 0.25 + effDims.depth * 0.5 + refDims.depth * 0.5;
    const anchorX = refItem.position[0] + (target.preferredSide === 'left' ? -gap : target.preferredSide === 'right' ? gap : 0);
    const anchorZ = refItem.position[2] + (target.preferredSide === 'front' ? gap : target.preferredSide === 'back' ? -gap : 0);
    const found = searchNearAnchor({
      anchorX,
      anchorZ,
      rotationY: instance.rotationY,
      instance,
      catalogItem,
      project,
      maxRadiusM: 1.6,
    });
    if (!found) {
      return {
        ok: false,
        reason: `No collision-free placement found for "${instance.label}" near "${refItem.label}".`,
      };
    }
    return { ok: true, position: found, rotationY: instance.rotationY };
  }

  return { ok: false, reason: 'Unsupported move target.' };
}

export function resolveSemanticRotationTarget(
  currentRotationYRad: number,
  target: SemanticRotationTarget,
): number {
  if (target.kind === 'relative_rotation') {
    return currentRotationYRad + (target.deltaDeg * Math.PI) / 180;
  }
  return (target.rotationYDeg * Math.PI) / 180;
}
