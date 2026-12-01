import { getCatalogItem } from '../catalog/furnitureCatalog';
import type { CatalogItem, FurnitureInstance } from '../types/room';
import { DEFAULT_SPATIAL_CONFIG } from './config';
import {
  computeVerticalOverlap,
  getFurnitureOBB,
  getLocalSubVolumeOBB,
  localDirectionToWorld,
} from './obb';
import { testOBBSAT } from './sat';
import type {
  CollisionPairResult,
  OBB2D,
  SpatialAnalysisConfig,
} from './types';

export function makePairKey(id1: string, id2: string): string {
  return id1 < id2 ? `${id1}::${id2}` : `${id2}::${id1}`;
}

function evaluateDeskChairNesting(
  desk: FurnitureInstance,
  deskCat: CatalogItem,
  chair: FurnitureInstance,
  chairCat: CatalogItem,
  config: SpatialAnalysisConfig,
): { valid: boolean; depth: number; detail: string } {
  const dc = deskCat.deskClearance;
  const seatH = chairCat.seatHeight;
  if (!dc || seatH === undefined) {
    return {
      valid: false,
      depth: 0,
      detail: 'Missing desk kneehole or chair seat clearance metadata.',
    };
  }

  if (seatH * chair.scale[1] > dc.undersideHeight * desk.scale[1] - config.deskChairMinUndersideMargin) {
    return {
      valid: false,
      depth: 0,
      detail: `${chair.label} seat height exceeds ${desk.label} underside clearance.`,
    };
  }

  // Chair lower seat/legs must avoid all solid desk sub-volumes (pedestal, legs, back panel, desktop)
  // AND upper backrest (y > undersideHeight) must not collide with the desktop itself.
  const chairOBB = getFurnitureOBB(chair, chairCat);
  if (!chairOBB) {
    return { valid: false, depth: 0, detail: 'Invalid chair footprint geometry.' };
  }

  // Upper backrest sub-volume sits on rear half (negative local Z) above desk undersideHeight
  const scaledDeskUndersideY = dc.undersideHeight * desk.scale[1];
  const chairTotalHeight = chairCat.dimensions.height * chair.scale[1];
  const chairBackSub =
    chairTotalHeight > scaledDeskUndersideY + config.verticalOverlapTolerance
      ? {
          minX: -chairCat.footprint.halfWidth * 0.9,
          maxX: chairCat.footprint.halfWidth * 0.9,
          minY: scaledDeskUndersideY / chair.scale[1],
          maxY: chairCat.dimensions.height,
          minZ: -chairCat.footprint.halfDepth,
          maxZ: -chairCat.footprint.halfDepth * 0.25,
        }
      : null;
  const chairBackOBB = chairBackSub ? getLocalSubVolumeOBB(chair, chairBackSub) : null;

  for (const sub of dc.solidSubVolumes) {
    const subOBB = getLocalSubVolumeOBB(desk, sub);
    // Test lower chair seat/frame vs pedestal/back/leg sub-volumes (skip Desktop which sits at >= undersideHeight)
    if (sub.minY < dc.undersideHeight - config.verticalOverlapTolerance) {
      const satLower = testOBBSAT(chairOBB, subOBB, config.horizontalTolerance);
      if (satLower.intersects) {
        return {
          valid: false,
          depth: satLower.penetrationDepth,
          detail: `${chair.label} intersects ${desk.label} (${sub.label}).`,
        };
      }
    } else if (chairBackOBB) {
      // Test tall backrest against desktop slab
      const satBack = testOBBSAT(chairBackOBB, subOBB, config.horizontalTolerance);
      if (satBack.intersects) {
        return {
          valid: false,
          depth: satBack.penetrationDepth,
          detail: `${chair.label} backrest collides with ${desk.label} desktop.`,
        };
      }
    }
  }

  // Verify chair sits on the open front working side relative to desk OBB center and within max tuck depth
  const deskOBB = getFurnitureOBB(desk, deskCat);
  if (!deskOBB) {
    return { valid: false, depth: 0, detail: 'Invalid desk footprint geometry.' };
  }
  const deskFrontWorld = localDirectionToWorld(dc.frontDirection, desk.rotationY);
  const fullSAT = testOBBSAT(deskOBB, chairOBB, config.horizontalTolerance);
  const offsetDot =
    (chairOBB.center[0] - deskOBB.center[0]) * deskFrontWorld[0] +
    (chairOBB.center[1] - deskOBB.center[1]) * deskFrontWorld[1];

  if (offsetDot <= 0 || fullSAT.penetrationDepth > config.deskChairMaxInsertionDepth) {
    return {
      valid: false,
      depth: fullSAT.penetrationDepth,
      detail: `${chair.label} exceeds allowable tuck depth (${config.deskChairMaxInsertionDepth.toFixed(2)} m) beneath ${desk.label}.`,
    };
  }

  return {
    valid: true,
    depth: fullSAT.penetrationDepth,
    detail: `${chair.label} nests cleanly in the open kneehole of ${desk.label}.`,
  };
}

/**
 * Evaluates a single ordered pair of furniture items under the explicit collision policy matrix.
 */
export function evaluateCollisionPair(
  itemA: FurnitureInstance,
  itemB: FurnitureInstance,
  config: SpatialAnalysisConfig = DEFAULT_SPATIAL_CONFIG,
  obbCache?: Map<string, OBB2D>,
): CollisionPairResult | null {
  if (itemA.id === itemB.id) return null;

  const catA = getCatalogItem(itemA.catalogId);
  const catB = getCatalogItem(itemB.catalogId);
  if (!catA || !catB) return null;

  const obbA = obbCache?.get(itemA.id) ?? getFurnitureOBB(itemA, catA);
  const obbB = obbCache?.get(itemB.id) ?? getFurnitureOBB(itemB, catB);
  if (!obbA || !obbB) return null;

  const pairKey = makePairKey(itemA.id, itemB.id);
  const [first, second] = itemA.id < itemB.id ? [itemA, itemB] : [itemB, itemA];
  const [firstOBB, secondOBB] = itemA.id < itemB.id ? [obbA, obbB] : [obbB, obbA];
  const [firstCat, secondCat] = itemA.id < itemB.id ? [catA, catB] : [catB, catA];

  // Check horizontal SAT first
  const sat = testOBBSAT(firstOBB, secondOBB, config.horizontalTolerance);
  if (!sat.intersects) {
    if (sat.exactContact) {
      const vOv = computeVerticalOverlap(firstOBB.yRange, secondOBB.yRange);
      if (vOv > config.verticalOverlapTolerance) {
        return {
          pairKey,
          idA: first.id,
          idB: second.id,
          classification: 'exact-contact',
          blocking: false,
          penetrationDepth: 0,
          verticalOverlap: vOv,
          mtvAxis: sat.mtvAxis,
          detail: `${first.label} and ${second.label} are in flush edge contact.`,
        };
      }
    }
    return null;
  }

  // Horizontal OBBs overlap strictly (> horizontalTolerance): evaluate vertical intervals & relationships
  const vOverlap = computeVerticalOverlap(firstOBB.yRange, secondOBB.yRange);
  const involvesCeilingFixture =
    firstCat.placementType === 'ceiling' || secondCat.placementType === 'ceiling';
  const effectiveVertMinOverlap = involvesCeilingFixture
    ? -0.03 // Require >= 3 cm headroom clearance beneath suspended ceiling fixtures
    : config.verticalOverlapTolerance;

  if (vOverlap <= effectiveVertMinOverlap) {
    // Support-parent check when vertical touch aligns
    if (first.supportId === second.id || second.supportId === first.id) {
      return {
        pairKey,
        idA: first.id,
        idB: second.id,
        classification: 'allowed-support-pair',
        blocking: false,
        penetrationDepth: 0,
        verticalOverlap: Math.max(0, vOverlap),
        mtvAxis: sat.mtvAxis,
        detail: `${first.label} rests cleanly on supporting ${second.label}.`,
      };
    }
    return {
      pairKey,
      idA: first.id,
      idB: second.id,
      classification: 'vertical-clearance',
      blocking: false,
      penetrationDepth: 0,
      verticalOverlap: Math.max(0, vOverlap),
      mtvAxis: sat.mtvAxis,
      detail: `${first.label} and ${second.label} are vertically separated (${Math.abs(vOverlap).toFixed(2)} m clearance).`,
    };
  }

  // Explicit supportId check: only exempt when child center rests near parent's top surface
  if (first.supportId === second.id || second.supportId === first.id) {
    const child = first.supportId === second.id ? first : second;
    const parent = first.supportId === second.id ? second : first;
    const childOBB = first.supportId === second.id ? firstOBB : secondOBB;
    const parentOBB = first.supportId === second.id ? secondOBB : firstOBB;
    const restingGap = Math.abs(childOBB.yRange[0] - parentOBB.yRange[1]);
    if (restingGap <= 0.03) {
      return {
        pairKey,
        idA: first.id,
        idB: second.id,
        classification: 'allowed-support-pair',
        blocking: false,
        penetrationDepth: 0,
        verticalOverlap: vOverlap,
        mtvAxis: sat.mtvAxis,
        detail: `${child.label} rests atop supporting ${parent.label}.`,
      };
    }
  }

  // Rug layering policy: explicitly marked `isFloorCover` rugs allow compatible floor furniture on top,
  // while overlapping two rugs deeply (> 2 cm) remains disallowed as duplicate floor covering conflict.
  if (
    (firstCat.isFloorCover && !secondCat.isFloorCover && secondCat.placementType === 'floor') ||
    (secondCat.isFloorCover && !firstCat.isFloorCover && firstCat.placementType === 'floor')
  ) {
    return {
      pairKey,
      idA: first.id,
      idB: second.id,
      classification: 'allowed-rug-layer',
      blocking: false,
      penetrationDepth: sat.penetrationDepth,
      verticalOverlap: vOverlap,
      mtvAxis: sat.mtvAxis,
      detail: `${first.label} layers cleanly with floor covering ${second.label}.`,
    };
  }

  // Curtain thin fabric policy: opening-mounted linen drapery hem brushing adjacent floor items lightly
  if (
    (firstCat.placementType === 'opening' || secondCat.placementType === 'opening') &&
    sat.penetrationDepth <= config.curtainDepthIgnoreThreshold
  ) {
    return {
      pairKey,
      idA: first.id,
      idB: second.id,
      classification: 'soft-drape-contact',
      blocking: false,
      penetrationDepth: sat.penetrationDepth,
      verticalOverlap: vOverlap,
      mtvAxis: sat.mtvAxis,
      detail: `Sheer drapery hem brushes adjacent ${firstCat.placementType === 'opening' ? second.label : first.label} (${sat.penetrationDepth.toFixed(3)} m).`,
    };
  }

  // Desk-chair verified metadata nesting
  if (
    (firstCat.deskClearance && secondCat.seatHeight !== undefined) ||
    (secondCat.deskClearance && firstCat.seatHeight !== undefined)
  ) {
    const desk = firstCat.deskClearance ? first : second;
    const deskCat = firstCat.deskClearance ? firstCat : secondCat;
    const chair = firstCat.deskClearance ? second : first;
    const chairCat = firstCat.deskClearance ? secondCat : firstCat;
    const nesting = evaluateDeskChairNesting(desk, deskCat, chair, chairCat, config);
    if (nesting.valid) {
      return {
        pairKey,
        idA: first.id,
        idB: second.id,
        classification: 'allowed-desk-chair-nesting',
        blocking: false,
        penetrationDepth: nesting.depth,
        verticalOverlap: vOverlap,
        mtvAxis: sat.mtvAxis,
        detail: nesting.detail,
      };
    }
    return {
      pairKey,
      idA: first.id,
      idB: second.id,
      classification: 'hard-penetration',
      blocking: true,
      penetrationDepth: Math.max(sat.penetrationDepth, nesting.depth),
      verticalOverlap: vOverlap,
      mtvAxis: sat.mtvAxis,
      detail: nesting.detail,
    };
  }

  return {
    pairKey,
    idA: first.id,
    idB: second.id,
    classification: 'hard-penetration',
    blocking: true,
    penetrationDepth: sat.penetrationDepth,
    verticalOverlap: vOverlap,
    mtvAxis: sat.mtvAxis,
    detail: `${first.label} penetrates ${second.label} by ${sat.penetrationDepth.toFixed(2)} m.`,
  };
}

/**
 * Evaluates all unique unordered pairs in `furniture` deterministically.
 */
export function detectAllFurnitureCollisions(
  furniture: FurnitureInstance[],
  config: SpatialAnalysisConfig = DEFAULT_SPATIAL_CONFIG,
): { collisions: CollisionPairResult[]; obbMap: Map<string, OBB2D> } {
  const obbMap = new Map<string, OBB2D>();
  for (const item of furniture) {
    const obb = getFurnitureOBB(item);
    if (obb) obbMap.set(item.id, obb);
  }

  const collisions: CollisionPairResult[] = [];
  for (let i = 0; i < furniture.length; i++) {
    for (let j = i + 1; j < furniture.length; j++) {
      const res = evaluateCollisionPair(furniture[i]!, furniture[j]!, config, obbMap);
      if (res) collisions.push(res);
    }
  }

  return { collisions, obbMap };
}
