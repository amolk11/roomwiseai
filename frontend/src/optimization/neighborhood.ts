import { getCatalogItem } from '../catalog/furnitureCatalog';
import {
  DEFAULT_POSITION_SNAP,
  getCatalogFootprint,
  normalizeAngleRad,
  snapValue,
  validateAndResolvePlacement,
} from '../geometry/bounds';
import { WALL_SIDES, getWallFrame, wallLocalToWorld } from '../geometry/wallFrame';
import type { FurnitureInstance, ProjectDocument } from '../types/room';
import type { SeededPRNG } from './prng';
import type { AnnealingScheduleConfig, TransformSnapshot } from './types';

function cloneTransforms(src: Record<string, TransformSnapshot>): Record<string, TransformSnapshot> {
  const out: Record<string, TransformSnapshot> = {};
  for (const [k, v] of Object.entries(src)) {
    out[k] = { position: [v.position[0], v.position[1], v.position[2]], rotationY: v.rotationY };
  }
  return out;
}

/**
 * Applies one stochastic neighborhood operator from `AnnealingScheduleConfig.moveProbabilities`
 * strictly over unlocked movable root furniture while clamping to valid interior room bounds.
 */
export function proposeNeighborTransforms(params: {
  current: Record<string, TransformSnapshot>;
  movableItems: FurnitureInstance[];
  effectiveLockedIds: Set<string>;
  project: ProjectDocument;
  schedule: AnnealingScheduleConfig;
  temperatureRatio: number;
  prng: SeededPRNG;
}): Record<string, TransformSnapshot> | null {
  const {
    current,
    movableItems,
    effectiveLockedIds,
    project,
    schedule,
    temperatureRatio,
    prng,
  } = params;

  if (movableItems.length === 0) return null;
  const next = cloneTransforms(current);
  const p = schedule.moveProbabilities;
  const r = prng.next();

  const item = prng.pick(movableItems);
  const cat = getCatalogItem(item.catalogId);
  if (!cat) return null;
  const footprint = getCatalogFootprint(cat, item.scale);
  const curPose = next[item.id]!;

  // 1. Translation step (anneals smoothly from coarseStepMeters down to fineStepMeters)
  if (r < p.translate) {
    const maxStep =
      schedule.fineStepMeters +
      (schedule.coarseStepMeters - schedule.fineStepMeters) * temperatureRatio;
    const dx = prng.range(-maxStep, maxStep);
    const dz = prng.range(-maxStep, maxStep);
    const res = validateAndResolvePlacement({
      dimensions: project.dimensions,
      footprint,
      proposedX: curPose.position[0] + dx,
      proposedZ: curPose.position[2] + dz,
      proposedRotationY: curPose.rotationY,
      snapEnabled: false,
      policy: 'clamp',
    });
    if (!res.valid) return null;
    next[item.id] = { position: [res.x, curPose.position[1], res.z], rotationY: res.rotationY };
    return next;
  }

  // 2. Orientation rotation step
  if (r < p.translate + p.rotate && cat.allowedTransformations.rotateY) {
    const deltas =
      item.catalogId === 'accent_armchair' || item.catalogId === 'potted_plant'
        ? [Math.PI / 4, -Math.PI / 4, Math.PI / 2, -Math.PI / 2, Math.PI]
        : [Math.PI / 2, -Math.PI / 2, Math.PI];
    const targetRot = normalizeAngleRad(curPose.rotationY + prng.pick(deltas));
    const res = validateAndResolvePlacement({
      dimensions: project.dimensions,
      footprint,
      proposedX: curPose.position[0],
      proposedZ: curPose.position[2],
      proposedRotationY: targetRot,
      snapEnabled: false,
      policy: 'clamp',
    });
    if (!res.valid) return null;
    next[item.id] = { position: [res.x, curPose.position[1], res.z], rotationY: res.rotationY };
    return next;
  }

  // 3. Wall-anchor jump
  if (r < p.translate + p.rotate + p.wallAnchor) {
    const wall = prng.pick(WALL_SIDES);
    const frame = getWallFrame(wall, project.dimensions);
    const front = cat.localFront ?? [0, 1];
    const baseFrontAngle = Math.atan2(front[0], front[1]);
    const inwardAngle = Math.atan2(frame.inwardNormal[0], frame.inwardNormal[2]);
    const rotY = normalizeAngleRad(inwardAngle - baseFrontAngle);
    const u = prng.range(0.35, Math.max(0.4, frame.span - 0.35));
    const depthOffset =
      (Math.abs(front[0]) > Math.abs(front[1])
        ? cat.dimensions.width * item.scale[0]
        : cat.dimensions.depth * item.scale[2]) * 0.5 + 0.03;
    const wp = wallLocalToWorld(frame, u, 0, depthOffset);
    const res = validateAndResolvePlacement({
      dimensions: project.dimensions,
      footprint,
      proposedX: wp[0],
      proposedZ: wp[2],
      proposedRotationY: rotY,
      snapEnabled: true,
      policy: 'clamp',
    });
    if (!res.valid) return null;
    next[item.id] = { position: [res.x, curPose.position[1], res.z], rotationY: res.rotationY };
    return next;
  }

  // 4. Pairwise swap between two unlocked items
  if (r < p.translate + p.rotate + p.wallAnchor + p.swapPair && movableItems.length >= 2) {
    const other = prng.pick(movableItems);
    if (other.id === item.id) return null;
    const otherCat = getCatalogItem(other.catalogId);
    if (!otherCat) return null;
    const poseA = next[item.id]!;
    const poseB = next[other.id]!;
    const resA = validateAndResolvePlacement({
      dimensions: project.dimensions,
      footprint,
      proposedX: poseB.position[0],
      proposedZ: poseB.position[2],
      proposedRotationY: poseA.rotationY,
      snapEnabled: false,
      policy: 'clamp',
    });
    const resB = validateAndResolvePlacement({
      dimensions: project.dimensions,
      footprint: getCatalogFootprint(otherCat, other.scale),
      proposedX: poseA.position[0],
      proposedZ: poseA.position[2],
      proposedRotationY: poseB.rotationY,
      snapEnabled: false,
      policy: 'clamp',
    });
    if (!resA.valid || !resB.valid) return null;
    next[item.id] = { position: [resA.x, poseA.position[1], resA.z], rotationY: resA.rotationY };
    next[other.id] = { position: [resB.x, poseB.position[1], resB.z], rotationY: resB.rotationY };
    return next;
  }

  // 5. Coordinated ensemble move (bed + rug/nightstands OR desk + chair) respecting locks
  const dx = prng.range(-0.45, 0.45);
  const dz = prng.range(-0.45, 0.45);
  const ensembleGroup: FurnitureInstance[] = [item];
  if (item.catalogId === 'queen_bed') {
    for (const f of movableItems) {
      if (f.catalogId === 'area_rug' || f.catalogId === 'bedside_table') {
        ensembleGroup.push(f);
      }
    }
  } else if (item.catalogId === 'study_desk') {
    for (const f of movableItems) {
      if (f.catalogId === 'study_chair') ensembleGroup.push(f);
    }
  }

  for (const member of ensembleGroup) {
    if (effectiveLockedIds.has(member.id)) continue;
    const mCat = getCatalogItem(member.catalogId);
    if (!mCat) continue;
    const mPose = next[member.id]!;
    const res = validateAndResolvePlacement({
      dimensions: project.dimensions,
      footprint: getCatalogFootprint(mCat, member.scale),
      proposedX: mPose.position[0] + dx,
      proposedZ: mPose.position[2] + dz,
      proposedRotationY: mPose.rotationY,
      snapEnabled: false,
      policy: 'clamp',
    });
    if (!res.valid) return null;
    next[member.id] = { position: [res.x, mPose.position[1], res.z], rotationY: res.rotationY };
  }
  return next;
}

/** Snaps unlocked movable root transforms cleanly to grid without assuming continued feasibility. */
export function snapTransformsToGrid(
  transforms: Record<string, TransformSnapshot>,
  movableItems: FurnitureInstance[],
  project: ProjectDocument,
): Record<string, TransformSnapshot> {
  const snapped = cloneTransforms(transforms);
  for (const item of movableItems) {
    const cat = getCatalogItem(item.catalogId);
    const pose = snapped[item.id];
    if (!cat || !pose) continue;
    const res = validateAndResolvePlacement({
      dimensions: project.dimensions,
      footprint: getCatalogFootprint(cat, item.scale),
      proposedX: snapValue(pose.position[0], DEFAULT_POSITION_SNAP),
      proposedZ: snapValue(pose.position[2], DEFAULT_POSITION_SNAP),
      proposedRotationY: pose.rotationY,
      snapEnabled: true,
      policy: 'clamp',
    });
    if (res.valid) {
      snapped[item.id] = { position: [res.x, pose.position[1], res.z], rotationY: res.rotationY };
    }
  }
  return snapped;
}
