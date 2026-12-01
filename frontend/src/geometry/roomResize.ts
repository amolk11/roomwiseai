import { getCatalogItem, getEffectiveDimensions } from '../catalog/furnitureCatalog';
import type {
  FurnitureInstance,
  ProjectDocument,
  RoomDimensions,
  RoomOpening,
} from '../types/room';
import { getCatalogFootprint, validateAndResolvePlacement } from './bounds';
import {
  OPENING_LIMITS,
  validateAllOpenings,
  validateRoomDimensions,
} from './openings';
import {
  getOpeningHorizontalInterval,
  getWallFrame,
  getWallLabel,
  wallLocalToWorld,
} from './wallFrame';

export interface ResizeValidationResult {
  valid: boolean;
  errors: string[];
  projectedFurniture: FurnitureInstance[];
}

/**
 * Computes attached fixture world transform for an opening-mounted curtain.
 */
export function resolveCurtainTransform(
  curtain: FurnitureInstance,
  opening: RoomOpening,
  dimensions: RoomDimensions,
): FurnitureInstance {
  const att = curtain.openingAttachment;
  if (!att) return curtain;
  const frame = getWallFrame(opening.wall, dimensions);
  const centerU = opening.normalizedPosition * frame.span;
  const u = centerU + att.sideOffset;
  const v = Math.max(0.02, opening.sillHeight + att.sillRelativeY);
  const pos = wallLocalToWorld(frame, u, v, att.wallOffset);
  return {
    ...curtain,
    attachedWall: opening.wall,
    position: [
      Math.round(pos[0] * 1e6) / 1e6,
      Math.round(pos[1] * 1e6) / 1e6,
      Math.round(pos[2] * 1e6) / 1e6,
    ],
    rotationY: frame.rotationY,
  };
}

/**
 * Computes attached fixture world transform for a wall-mounted item (e.g., artwork).
 */
export function resolveWallMountedTransform(
  item: FurnitureInstance,
  dimensions: RoomDimensions,
): FurnitureInstance {
  const anchor = item.wallAnchor;
  if (!anchor) return item;
  const frame = getWallFrame(anchor.wall, dimensions);
  const u = anchor.normalizedPosition * frame.span;
  const pos = wallLocalToWorld(frame, u, anchor.elevationY, anchor.wallOffset);
  return {
    ...item,
    attachedWall: anchor.wall,
    position: [
      Math.round(pos[0] * 1e6) / 1e6,
      Math.round(pos[1] * 1e6) / 1e6,
      Math.round(pos[2] * 1e6) / 1e6,
    ],
    rotationY: frame.rotationY,
  };
}

/**
 * Computes attached fixture world transform for a ceiling-mounted item using normalized XY anchors.
 */
export function resolveCeilingMountedTransform(
  item: FurnitureInstance,
  dimensions: RoomDimensions,
): FurnitureInstance {
  const anchor = item.ceilingAnchor;
  if (!anchor) return item;
  return {
    ...item,
    position: [
      Math.round(anchor.normalizedX * dimensions.width * 1e6) / 1e6,
      Math.round((dimensions.height - anchor.dropFromCeiling) * 1e6) / 1e6,
      Math.round(anchor.normalizedZ * dimensions.length * 1e6) / 1e6,
    ],
  };
}

/**
 * Validates all architectural attachments (opening-mounted curtains, wall art, ceiling pendants)
 * against proposed dimensions and openings, returning projected transforms or clear error messages.
 */
export function validateAndProjectAttachments(
  furniture: FurnitureInstance[],
  openings: RoomOpening[],
  dimensions: RoomDimensions,
): ResizeValidationResult {
  const errors: string[] = [];
  const openingMap = new Map(openings.map((o) => [o.id, o]));
  const projected: FurnitureInstance[] = [];

  for (const item of furniture) {
    const cat = getCatalogItem(item.catalogId);
    const dims = cat ? getEffectiveDimensions(cat, item.scale) : { width: 0.4, depth: 0.4, height: 0.4 };

    if (item.openingAttachment) {
      const host = openingMap.get(item.openingAttachment.openingId);
      if (!host) {
        errors.push(`${item.label}: References missing opening "${item.openingAttachment.openingId}".`);
        projected.push(item);
        continue;
      }
      const next = resolveCurtainTransform(item, host, dimensions);
      const frame = getWallFrame(host.wall, dimensions);
      const u = host.normalizedPosition * frame.span + item.openingAttachment.sideOffset;
      const halfSpan = dims.width * 0.5;
      if (u - halfSpan < 0.02 || u + halfSpan > frame.span - 0.02) {
        errors.push(
          `${item.label}: Extends past the ${getWallLabel(host.wall)} wall corners next to "${host.label}".`,
        );
      }
      if (next.position[1] + dims.height > dimensions.height + 0.02) {
        errors.push(
          `${item.label}: Height (${(next.position[1] + dims.height).toFixed(2)} m) exceeds ceiling height (${dimensions.height.toFixed(2)} m).`,
        );
      }
      projected.push(next);
      continue;
    }

    if (item.wallAnchor) {
      const anchor = item.wallAnchor;
      const frame = getWallFrame(anchor.wall, dimensions);
      const next = resolveWallMountedTransform(item, dimensions);
      const u = anchor.normalizedPosition * frame.span;
      const halfW = dims.width * 0.5;
      const halfH = dims.height * 0.5;
      if (u - halfW < 0.05 || u + halfW > frame.span - 0.05) {
        errors.push(
          `${item.label}: Does not fit horizontally on ${getWallLabel(anchor.wall)} wall (${frame.span.toFixed(2)} m).`,
        );
      }
      if (anchor.elevationY - halfH < 0.1 || anchor.elevationY + halfH > dimensions.height - 0.05) {
        errors.push(
          `${item.label}: Elevation (${anchor.elevationY.toFixed(2)} m ± ${halfH.toFixed(2)} m) exceeds ceiling height (${dimensions.height.toFixed(2)} m).`,
        );
      }
      // Prevent wall-mounted artwork from intersecting door or window voids on the same wall
      for (const op of openings) {
        if (op.wall !== anchor.wall) continue;
        const { start, end } = getOpeningHorizontalInterval(op, frame.span);
        const horizOverlap = u + halfW > start - 0.02 && u - halfW < end + 0.02;
        const vertOverlap =
          anchor.elevationY + halfH > op.sillHeight - 0.02 &&
          anchor.elevationY - halfH < op.sillHeight + op.height + 0.02;
        if (horizOverlap && vertOverlap) {
          errors.push(
            `${item.label}: Intersects "${op.label}" on ${getWallLabel(anchor.wall)} wall.`,
          );
        }
      }
      projected.push(next);
      continue;
    }

    if (item.ceilingAnchor) {
      const next = resolveCeilingMountedTransform(item, dimensions);
      const halfW = dims.width * 0.5;
      const halfD = dims.depth * 0.5;
      const [x, y, z] = next.position;
      if (
        x - halfW < 0.1 ||
        x + halfW > dimensions.width - 0.1 ||
        z - halfD < 0.1 ||
        z + halfD > dimensions.length - 0.1
      ) {
        errors.push(`${item.label}: Ceiling fixture bounds exceed the resized ceiling perimeter.`);
      }
      if (y < 1.5) {
        errors.push(
          `${item.label}: Suspended clearance (${y.toFixed(2)} m) would hang too low at ${dimensions.height.toFixed(2)} m ceiling height.`,
        );
      }
      projected.push(next);
      continue;
    }

    projected.push(item);
  }

  return {
    valid: errors.length === 0,
    errors,
    projectedFurniture: projected,
  };
}

/**
 * Full pre-commit transactional validation for resizing a room (reject-by-default policy).
 * Checks dimension bounds, all openings, all floor furniture footprints + heights,
 * surface children heights, and all wall/opening/ceiling architectural attachments.
 */
export function validateRoomResizeTransaction(
  project: ProjectDocument,
  proposedDimensions: RoomDimensions,
): ResizeValidationResult {
  const dimCheck = validateRoomDimensions(proposedDimensions);
  const errors: string[] = [...dimCheck.errors];

  const openingCheck = validateAllOpenings(project.openings, proposedDimensions);
  errors.push(...openingCheck.errors);

  const exceedingFloorItems: string[] = [];
  const heightViolations: string[] = [];

  for (const item of project.furniture) {
    const cat = getCatalogItem(item.catalogId);
    if (!cat) continue;
    const eff = getEffectiveDimensions(cat, item.scale);

    if (cat.placementType === 'floor') {
      const fit = validateAndResolvePlacement({
        dimensions: proposedDimensions,
        footprint: getCatalogFootprint(cat, item.scale),
        proposedX: item.position[0],
        proposedZ: item.position[2],
        proposedRotationY: item.rotationY,
        snapEnabled: false,
        policy: 'reject',
      });
      if (!fit.valid) {
        exceedingFloorItems.push(item.label);
      }
      if (item.position[1] + eff.height > proposedDimensions.height - 0.02) {
        heightViolations.push(`${item.label} (${eff.height.toFixed(2)} m tall)`);
      }
    } else if (cat.placementType === 'surface') {
      if (item.position[1] + eff.height > proposedDimensions.height - 0.02) {
        heightViolations.push(`${item.label} (top ${(item.position[1] + eff.height).toFixed(2)} m)`);
      }
    }
  }

  if (exceedingFloorItems.length > 0) {
    errors.push(
      `Cannot resize to ${proposedDimensions.width.toFixed(2)} × ${proposedDimensions.length.toFixed(2)} m: ${exceedingFloorItems.join(', ')} exceed the proposed room boundary.`,
    );
  }
  if (heightViolations.length > 0) {
    errors.push(
      `Cannot reduce ceiling height to ${proposedDimensions.height.toFixed(2)} m: ${heightViolations.join(', ')} exceed ceiling clearance.`,
    );
  }

  const attRes = validateAndProjectAttachments(
    project.furniture,
    project.openings,
    proposedDimensions,
  );
  errors.push(...attRes.errors);

  return {
    valid: errors.length === 0,
    errors,
    projectedFurniture: attRes.projectedFurniture,
  };
}

/**
 * Recomputes dependent curtain positions when an existing window opening changes position,
 * wall side, sill height, or width. Returns updated furniture list + validation errors if any.
 */
export function recomputeFixturesForOpeningChange(
  furniture: FurnitureInstance[],
  oldOpening: RoomOpening,
  newOpening: RoomOpening,
  allOpenings: RoomOpening[],
  dimensions: RoomDimensions,
): ResizeValidationResult {
  const deltaHalfW = (newOpening.width - oldOpening.width) * 0.5;
  const updatedFurniture = furniture.map((item) => {
    if (item.openingAttachment?.openingId !== newOpening.id) return item;
    const oldSide = item.openingAttachment.sideOffset;
    const adjustedSide = oldSide + (oldSide >= 0 ? deltaHalfW : -deltaHalfW);
    return {
      ...item,
      openingAttachment: {
        ...item.openingAttachment,
        sideOffset: Math.round(adjustedSide * 1e6) / 1e6,
      },
    };
  });

  // Validate only when all openings pass basic limits + check wall art doesn't collide with moved opening
  if (
    newOpening.sillHeight + newOpening.height >
    dimensions.height - OPENING_LIMITS.minHeaderMargin + 1e-4
  ) {
    return {
      valid: false,
      errors: ['Updated opening exceeds header clearance.'],
      projectedFurniture: furniture,
    };
  }

  return validateAndProjectAttachments(updatedFurniture, allOpenings, dimensions);
}
