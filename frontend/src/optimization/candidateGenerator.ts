import { getCatalogItem, getEffectiveDimensions } from '../catalog/furnitureCatalog';
import {
  DEFAULT_POSITION_SNAP,
  getCatalogFootprint,
  normalizeAngleRad,
  snapValue,
  validateAndResolvePlacement,
} from '../geometry/bounds';
import { WALL_SIDES, getWallFrame, wallLocalToWorld } from '../geometry/wallFrame';
import { detectAllFurnitureCollisions } from '../spatial/collisionPolicy';
import { localDirectionToWorld } from '../spatial/obb';
import type { SpatialAnalysisConfig } from '../spatial/types';
import type { FurnitureInstance, ProjectDocument } from '../types/room';
import {
  applyTransformsToProject,
  extractRootTransforms,
  validateCandidateFastStages,
} from './constraints';
import type { SeededPRNG } from './prng';
import type { TransformSnapshot } from './types';

function rolePriority(catalogId: string): number {
  switch (catalogId) {
    case 'queen_bed':
      return 0;
    case 'wardrobe':
      return 1;
    case 'study_desk':
      return 2;
    case 'area_rug':
      return 3;
    case 'bedside_table':
      return 4;
    case 'study_chair':
      return 5;
    case 'accent_armchair':
      return 6;
    default:
      return 7;
  }
}

/**
 * Generates candidate poses (x, z, rotY) for a floor furniture item:
 * wall-flush anchors along all 4 walls plus interior lattice poses.
 */
export function generateAnchorPosesForItem(params: {
  item: FurnitureInstance;
  project: ProjectDocument;
  prng: SeededPRNG;
  maxCandidates?: number;
}): TransformSnapshot[] {
  const { item, project, prng, maxCandidates = 48 } = params;
  const cat = getCatalogItem(item.catalogId);
  if (!cat) return [{ position: [...item.position], rotationY: item.rotationY }];

  const footprint = getCatalogFootprint(cat, item.scale);
  const eff = getEffectiveDimensions(cat, item.scale);
  const poses: TransformSnapshot[] = [];
  const front = cat.localFront ?? [0, 1];
  const baseFrontAngle = Math.atan2(front[0], front[1]);

  // 1. Wall-flush anchors along all 4 walls (facing inward into room)
  for (const wall of WALL_SIDES) {
    const frame = getWallFrame(wall, project.dimensions);
    const inwardAngle = Math.atan2(frame.inwardNormal[0], frame.inwardNormal[2]);
    const rotY = normalizeAngleRad(inwardAngle - baseFrontAngle);
    const localInwardOffset =
      Math.abs(front[0]) > Math.abs(front[1]) ? eff.width * 0.5 : eff.depth * 0.5;

    const steps = 6;
    for (let s = 0; s <= steps; s++) {
      const u = 0.35 + ((frame.span - 0.7) * s) / steps;
      if (u <= 0.2 || u >= frame.span - 0.2) continue;
      const wp = wallLocalToWorld(frame, u, 0, localInwardOffset + 0.02);
      const check = validateAndResolvePlacement({
        dimensions: project.dimensions,
        footprint,
        proposedX: wp[0],
        proposedZ: wp[2],
        proposedRotationY: rotY,
        snapEnabled: true,
        policy: 'clamp',
      });
      if (check.valid) {
        poses.push({ position: [check.x, 0, check.z], rotationY: check.rotationY });
      }
    }
  }

  // 2. Interior & diagonal poses for freestanding seating / rugs / decor
  const rotations =
    item.catalogId === 'accent_armchair' || item.catalogId === 'potted_plant'
      ? [0, Math.PI / 4, Math.PI / 2, (3 * Math.PI) / 4, Math.PI, -Math.PI / 4, -Math.PI / 2, (-3 * Math.PI) / 4]
      : [0, Math.PI / 2, Math.PI, -Math.PI / 2];

  const { width, length } = project.dimensions;
  for (let gx = 0.5; gx <= width - 0.5; gx += Math.max(0.65, width / 5)) {
    for (let gz = 0.5; gz <= length - 0.5; gz += Math.max(0.65, length / 5)) {
      const rotY = prng.pick(rotations);
      const check = validateAndResolvePlacement({
        dimensions: project.dimensions,
        footprint,
        proposedX: snapValue(gx, DEFAULT_POSITION_SNAP),
        proposedZ: snapValue(gz, DEFAULT_POSITION_SNAP),
        proposedRotationY: rotY,
        snapEnabled: true,
        policy: 'clamp',
      });
      if (check.valid) {
        poses.push({ position: [check.x, 0, check.z], rotationY: check.rotationY });
      }
    }
  }

  // Local repair nudges around current position so minor overlaps resolve cleanly without uprooting furniture
  const localRepairOffsets: [number, number][] = [
    [-0.15, 0],
    [0.15, 0],
    [0, -0.15],
    [0, 0.15],
    [-0.3, 0],
    [0.3, 0],
    [0, -0.3],
    [0, 0.3],
  ];
  const localNudges: TransformSnapshot[] = [];
  for (const [dx, dz] of localRepairOffsets) {
    const check = validateAndResolvePlacement({
      dimensions: project.dimensions,
      footprint,
      proposedX: snapValue(item.position[0] + dx, 0.05),
      proposedZ: snapValue(item.position[2] + dz, 0.05),
      proposedRotationY: item.rotationY,
      snapEnabled: false,
      policy: 'clamp',
    });
    if (check.valid) {
      localNudges.push({ position: [check.x, 0, check.z], rotationY: check.rotationY });
    }
  }

  // Shuffle wall anchors separately from interior fallback poses so wall-role items prefer walls first
  const isWallRole =
    cat.accessProfile === 'bed' || cat.accessProfile === 'wardrobe' || cat.accessProfile === 'desk';
  const wallCount = WALL_SIDES.length * 7;
  const wallPoses = prng.shuffled(poses.slice(0, wallCount));
  const interiorPoses = prng.shuffled(poses.slice(wallCount));
  const ordered = isWallRole
    ? [...localNudges, ...wallPoses, ...interiorPoses]
    : [...localNudges, ...prng.shuffled(poses)];
  return [{ position: [...item.position], rotationY: item.rotationY }, ...ordered.slice(0, maxCandidates)];
}

/**
 * Multi-start constructive greedy placement producing feasible seeds even when
 * starting from an invalid overlapping legacy layout.
 */
export function buildGreedyFeasibleSeed(params: {
  project: ProjectDocument;
  effectiveLockedIds: Set<string>;
  spatialConfig: SpatialAnalysisConfig;
  requireAllDoorsAccessible: boolean;
  prng: SeededPRNG;
  preferKeepCurrent?: boolean;
}): { ok: boolean; transforms: Record<string, TransformSnapshot> } {
  const {
    project,
    effectiveLockedIds,
    spatialConfig,
    requireAllDoorsAccessible,
    prng,
    preferKeepCurrent = false,
  } = params;

  const baseTransforms = extractRootTransforms(project);
  const currentWorking: Record<string, TransformSnapshot> = {};
  for (const [id, t] of Object.entries(baseTransforms)) {
    currentWorking[id] = { position: [...t.position], rotationY: t.rotationY };
  }

  // Sort unlocked floor root items largest/most-constrained first
  const movable = project.furniture
    .filter((f) => {
      if (effectiveLockedIds.has(f.id) || f.supportId) return false;
      const cat = getCatalogItem(f.catalogId);
      return cat?.placementType === 'floor';
    })
    .sort((a, b) => rolePriority(a.catalogId) - rolePriority(b.catalogId));

  // Track placed items sequentially starting with immutable/locked items
  const placedIds = new Set<string>(
    project.furniture
      .filter((f) => effectiveLockedIds.has(f.id) || getCatalogItem(f.catalogId)?.placementType !== 'floor')
      .map((f) => f.id),
  );

  for (const item of movable) {
    const poses = generateAnchorPosesForItem({ item, project, prng, maxCandidates: 56 });
    const orderedPoses = preferKeepCurrent
      ? poses
      : [poses[0]!, ...prng.shuffled(poses.slice(1, 20)), ...poses.slice(20)];

    // If a bed already placed, prepend coordinated rug/nightstand spots around it
    if (item.catalogId === 'bedside_table') {
      const bed = project.furniture.find((f) => f.catalogId === 'queen_bed');
      if (bed && currentWorking[bed.id]) {
        const bedPose = currentWorking[bed.id]!;
        const sideDir = localDirectionToWorld([1, 0], bedPose.rotationY);
        const frontDir = localDirectionToWorld([0, 1], bedPose.rotationY);
        for (const sign of [-1, 1]) {
          const candX = bedPose.position[0] + sideDir[0] * (1.28 * sign) - frontDir[0] * 0.72;
          const candZ = bedPose.position[2] + sideDir[1] * (1.28 * sign) - frontDir[1] * 0.72;
          const check = validateAndResolvePlacement({
            dimensions: project.dimensions,
            footprint: getCatalogFootprint(getCatalogItem(item.catalogId)!, item.scale),
            proposedX: candX,
            proposedZ: candZ,
            proposedRotationY: bedPose.rotationY,
            snapEnabled: true,
            policy: 'clamp',
          });
          if (check.valid) {
            orderedPoses.unshift({ position: [check.x, 0, check.z], rotationY: check.rotationY });
          }
        }
      }
    } else if (item.catalogId === 'study_chair') {
      const desk = project.furniture.find((f) => f.catalogId === 'study_desk');
      if (desk && currentWorking[desk.id]) {
        const deskPose = currentWorking[desk.id]!;
        const deskFront = localDirectionToWorld([0, -1], deskPose.rotationY);
        const candX = deskPose.position[0] + deskFront[0] * 0.62;
        const candZ = deskPose.position[2] + deskFront[1] * 0.62;
        const check = validateAndResolvePlacement({
          dimensions: project.dimensions,
          footprint: getCatalogFootprint(getCatalogItem(item.catalogId)!, item.scale),
          proposedX: candX,
          proposedZ: candZ,
          proposedRotationY: deskPose.rotationY,
          snapEnabled: true,
          policy: 'clamp',
        });
        if (check.valid) {
          orderedPoses.unshift({ position: [check.x, 0, check.z], rotationY: check.rotationY });
        }
      }
    }

    let placedOk = false;
    for (const pose of orderedPoses) {
      currentWorking[item.id] = pose;
      const partialDoc = applyTransformsToProject(project, currentWorking, effectiveLockedIds);
      // Filter partialDoc strictly to placedIds + item + its support children for sequential check
      const checkSubset = new Set<string>(placedIds);
      checkSubset.add(item.id);
      for (const f of partialDoc.furniture) {
        if (f.supportId === item.id) checkSubset.add(f.id);
      }
      partialDoc.furniture = partialDoc.furniture.filter((f) => checkSubset.has(f.id));

      const fast = validateCandidateFastStages({
        candidate: partialDoc,
        spatialConfig,
        requireAllDoorsAccessible: placedIds.size > 0 && requireAllDoorsAccessible,
      });
      if (fast.ok) {
        placedIds.add(item.id);
        for (const f of partialDoc.furniture) {
          if (f.supportId === item.id) placedIds.add(f.id);
        }
        placedOk = true;
        break;
      }
    }

    if (!placedOk) {
      return { ok: false, transforms: currentWorking };
    }
  }

  // Final full validation across all items
  const fullDoc = applyTransformsToProject(project, currentWorking, effectiveLockedIds);
  const { collisions } = detectAllFurnitureCollisions(fullDoc.furniture, spatialConfig);
  const hasBlocking = collisions.some((c) => c.blocking);
  return {
    ok:
      !hasBlocking &&
      validateCandidateFastStages({
        candidate: fullDoc,
        spatialConfig,
        requireAllDoorsAccessible,
      }).ok,
    transforms: currentWorking,
  };
}
