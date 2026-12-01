import { getCatalogItem } from '../catalog/furnitureCatalog';
import { cloneProjectDocument } from '../domain/projectSchema';
import {
  getCatalogFootprint,
  normalizeAngleRad,
  validateAndResolvePlacement,
} from '../geometry/bounds';
import { validateProposedStateAgainstLegacyConflicts } from '../spatial/analyzeRoom';
import { findSpatialDuplicatePlacementPosition } from '../spatial/placementSearch';
import type { FurnitureInstance, ProjectDocument } from '../types/room';
import type { CommandResult, EditorCommand } from './types';

let cmdCounter = 1;
const nextCmdId = (prefix: string) => `${prefix}-${Date.now()}-${cmdCounter++}`;

export function createStableInstanceId(
  catalogId: string,
  existing: FurnitureInstance[],
): string {
  const existingIds = new Set(existing.map((f) => f.id));
  const slug = catalogId.replace(/_/g, '-');
  let index = 1;
  while (existingIds.has(`${slug}-${String(index).padStart(2, '0')}`)) {
    index++;
  }
  return `${slug}-${String(index).padStart(2, '0')}`;
}

/** Computes rigid-body updated transforms for attached surface-mounted children when parent moves/rotates. */
function transformAttachedChildren(
  furniture: FurnitureInstance[],
  parentBefore: FurnitureInstance,
  parentAfter: FurnitureInstance,
): FurnitureInstance[] {
  const dYaw = parentAfter.rotationY - parentBefore.rotationY;
  const cos = Math.cos(dYaw);
  const sin = Math.sin(dYaw);

  return furniture.map((item) => {
    if (item.supportId !== parentBefore.id) return item;
    const relX = item.position[0] - parentBefore.position[0];
    const relZ = item.position[2] - parentBefore.position[2];
    const rotX = relX * cos + relZ * sin;
    const rotZ = -relX * sin + relZ * cos;

    return {
      ...item,
      position: [
        Math.round((parentAfter.position[0] + rotX) * 1e6) / 1e6,
        item.position[1],
        Math.round((parentAfter.position[2] + rotZ) * 1e6) / 1e6,
      ],
      rotationY: normalizeAngleRad(item.rotationY + dYaw),
    };
  });
}

export class AddFurnitureCommand implements EditorCommand {
  readonly id = nextCmdId('add');
  readonly label: string;
  readonly timestamp = Date.now();
  private readonly instance: FurnitureInstance;

  constructor(instance: FurnitureInstance) {
    this.instance = {
      ...instance,
      position: [...instance.position],
      scale: [...instance.scale],
    };
    this.label = `Add ${instance.label}`;
  }

  execute(project: ProjectDocument): CommandResult {
    const cat = getCatalogItem(this.instance.catalogId);
    if (!cat) {
      return { ok: false, error: 'Unknown furniture catalog item.', nextProject: project };
    }
    if (cat.placementType !== 'floor') {
      return {
        ok: false,
        error: `Adding ${cat.placementType}-mounted items is not supported in v0.2.0.`,
        nextProject: project,
      };
    }

    const check = validateAndResolvePlacement({
      dimensions: project.dimensions,
      footprint: getCatalogFootprint(cat, this.instance.scale),
      proposedX: this.instance.position[0],
      proposedZ: this.instance.position[2],
      proposedRotationY: this.instance.rotationY,
      snapEnabled: false,
      policy: 'reject',
    });

    if (!check.valid) {
      return {
        ok: false,
        error: check.reason ?? 'Item cannot fit inside room bounds.',
        nextProject: project,
      };
    }

    const next = cloneProjectDocument(project);
    next.furniture.push({
      ...this.instance,
      position: [check.x, 0, check.z],
      rotationY: check.rotationY,
      scale: [...this.instance.scale],
    });

    const spatialCheck = validateProposedStateAgainstLegacyConflicts({
      beforeProject: project,
      afterProject: next,
    });
    if (!spatialCheck.ok) {
      return {
        ok: false,
        error: spatialCheck.error ?? 'Item collides with existing room furniture.',
        nextProject: project,
      };
    }

    return { ok: true, nextProject: next, nextSelectionId: this.instance.id };
  }

  undo(project: ProjectDocument): CommandResult {
    const next = cloneProjectDocument(project);
    next.furniture = next.furniture.filter((f) => f.id !== this.instance.id);
    return { ok: true, nextProject: next, nextSelectionId: null };
  }
}

export class RemoveFurnitureCommand implements EditorCommand {
  readonly id = nextCmdId('remove');
  readonly label: string;
  readonly timestamp = Date.now();
  private readonly targetId: string;
  private removedEntries: { index: number; item: FurnitureInstance }[] = [];

  constructor(targetId: string, targetLabel = 'Furniture') {
    this.targetId = targetId;
    this.label = `Delete ${targetLabel}`;
  }

  execute(project: ProjectDocument): CommandResult {
    const target = project.furniture.find((f) => f.id === this.targetId);
    if (!target) {
      return { ok: false, error: 'Selected furniture item was not found.', nextProject: project };
    }
    const cat = getCatalogItem(target.catalogId);
    if (!cat || !cat.allowedTransformations.remove) {
      return {
        ok: false,
        error: `${cat?.placementType ?? 'Non-floor'} items cannot be deleted directly in v0.2.0.`,
        nextProject: project,
      };
    }

    // Atomically remove parent and any surface-supported children so nothing floats
    const idsToRemove = new Set<string>([this.targetId]);
    for (const item of project.furniture) {
      if (item.supportId === this.targetId) {
        idsToRemove.add(item.id);
      }
    }

    this.removedEntries = [];
    project.furniture.forEach((item, index) => {
      if (idsToRemove.has(item.id)) {
        this.removedEntries.push({
          index,
          item: { ...item, position: [...item.position], scale: [...item.scale] },
        });
      }
    });

    const next = cloneProjectDocument(project);
    next.furniture = next.furniture.filter((f) => !idsToRemove.has(f.id));
    return { ok: true, nextProject: next, nextSelectionId: null };
  }

  undo(project: ProjectDocument): CommandResult {
    const next = cloneProjectDocument(project);
    const sorted = [...this.removedEntries].sort((a, b) => a.index - b.index);
    for (const entry of sorted) {
      const insertAt = Math.min(entry.index, next.furniture.length);
      next.furniture.splice(insertAt, 0, {
        ...entry.item,
        position: [...entry.item.position],
        scale: [...entry.item.scale],
      });
    }
    return { ok: true, nextProject: next, nextSelectionId: this.targetId };
  }
}

export class DuplicateFurnitureCommand implements EditorCommand {
  readonly id = nextCmdId('dup');
  readonly label: string;
  readonly timestamp = Date.now();
  private readonly sourceId: string;
  private createdItems: FurnitureInstance[] = [];

  constructor(sourceId: string, sourceLabel = 'Furniture') {
    this.sourceId = sourceId;
    this.label = `Duplicate ${sourceLabel}`;
  }

  execute(project: ProjectDocument): CommandResult {
    const source = project.furniture.find((f) => f.id === this.sourceId);
    if (!source) {
      return { ok: false, error: 'Source furniture item was not found.', nextProject: project };
    }
    const cat = getCatalogItem(source.catalogId);
    if (!cat || !cat.allowedTransformations.duplicate) {
      return {
        ok: false,
        error: `${cat?.placementType ?? 'Non-floor'} items cannot be duplicated in v0.2.0.`,
        nextProject: project,
      };
    }

    if (this.createdItems.length === 0) {
      const placement = findSpatialDuplicatePlacementPosition(
        project,
        source,
        cat,
      );
      if (!placement.valid) {
        return {
          ok: false,
          error: placement.reason ?? 'Duplicated item cannot fit within room bounds.',
          nextProject: project,
        };
      }

      const newParentId = createStableInstanceId(source.catalogId, project.furniture);
      const newParent: FurnitureInstance = {
        ...source,
        id: newParentId,
        label: `${source.label} (Copy)`,
        position: [placement.x, source.position[1], placement.z],
        rotationY: placement.rotationY,
        scale: [...source.scale],
      };

      const children = project.furniture.filter((f) => f.supportId === source.id);
      const allPool = [...project.furniture, newParent];
      const newChildren: FurnitureInstance[] = children.map((child) => {
        const childId = createStableInstanceId(child.catalogId, allPool);
        const relX = child.position[0] - source.position[0];
        const relZ = child.position[2] - source.position[2];
        const created: FurnitureInstance = {
          ...child,
          id: childId,
          label: `${child.label} (Copy)`,
          position: [
            Math.round((newParent.position[0] + relX) * 1e6) / 1e6,
            child.position[1],
            Math.round((newParent.position[2] + relZ) * 1e6) / 1e6,
          ],
          scale: [...child.scale],
          supportId: newParentId,
        };
        allPool.push(created);
        return created;
      });

      this.createdItems = [newParent, ...newChildren];
    }

    const next = cloneProjectDocument(project);
    for (const item of this.createdItems) {
      next.furniture.push({
        ...item,
        position: [...item.position],
        scale: [...item.scale],
      });
    }
    return {
      ok: true,
      nextProject: next,
      nextSelectionId: this.createdItems[0]?.id ?? this.sourceId,
    };
  }

  undo(project: ProjectDocument): CommandResult {
    const createdIds = new Set(this.createdItems.map((i) => i.id));
    const next = cloneProjectDocument(project);
    next.furniture = next.furniture.filter((f) => !createdIds.has(f.id));
    return { ok: true, nextProject: next, nextSelectionId: this.sourceId };
  }
}

export class TransformFurnitureCommand implements EditorCommand {
  readonly id = nextCmdId('xform');
  readonly label: string;
  readonly timestamp = Date.now();
  private readonly targetId: string;
  private readonly beforePos: [number, number, number];
  private readonly beforeRotY: number;
  private readonly afterPos: [number, number, number];
  private readonly afterRotY: number;
  private readonly snapEnabled: boolean;
  private readonly policy: 'clamp' | 'reject';
  private childBeforeSnapshots = new Map<
    string,
    { position: [number, number, number]; rotationY: number }
  >();

  constructor(params: {
    targetId: string;
    label: string;
    beforePos: [number, number, number];
    beforeRotY: number;
    afterPos: [number, number, number];
    afterRotY: number;
    snapEnabled?: boolean;
    policy?: 'clamp' | 'reject';
  }) {
    this.targetId = params.targetId;
    this.label = `Move/Rotate ${params.label}`;
    this.beforePos = [...params.beforePos];
    this.beforeRotY = params.beforeRotY;
    this.afterPos = [...params.afterPos];
    this.afterRotY = params.afterRotY;
    this.snapEnabled = params.snapEnabled ?? false;
    this.policy = params.policy ?? 'reject';
  }

  execute(project: ProjectDocument): CommandResult {
    return this.applyTransform(project, this.afterPos, this.afterRotY, true);
  }

  undo(project: ProjectDocument): CommandResult {
    const res = this.applyTransform(project, this.beforePos, this.beforeRotY, false);
    if (!res.ok || this.childBeforeSnapshots.size === 0) {
      return res;
    }
    // Restore exact child positions/rotations with zero floating-point drift across cycles
    const next = cloneProjectDocument(res.nextProject);
    next.furniture = next.furniture.map((item) => {
      const snap = this.childBeforeSnapshots.get(item.id);
      if (!snap) return item;
      return {
        ...item,
        position: [...snap.position],
        rotationY: snap.rotationY,
      };
    });
    return { ...res, nextProject: next };
  }

  private applyTransform(
    project: ProjectDocument,
    targetPos: [number, number, number],
    targetRotY: number,
    validate: boolean,
  ): CommandResult {
    const current = project.furniture.find((f) => f.id === this.targetId);
    if (!current) {
      return { ok: false, error: 'Target furniture item was not found.', nextProject: project };
    }
    const cat = getCatalogItem(current.catalogId);
    if (!cat || (!cat.allowedTransformations.translateXZ && !cat.allowedTransformations.rotateY)) {
      return {
        ok: false,
        error: `${cat?.placementType ?? 'Non-floor'} items cannot be transformed in v0.2.0.`,
        nextProject: project,
      };
    }

    let resolvedX = targetPos[0];
    let resolvedZ = targetPos[2];
    let resolvedRot = normalizeAngleRad(targetRotY);

    if (validate) {
      const check = validateAndResolvePlacement({
        dimensions: project.dimensions,
        footprint: getCatalogFootprint(cat, current.scale),
        proposedX: targetPos[0],
        proposedZ: targetPos[2],
        proposedRotationY: targetRotY,
        snapEnabled: this.snapEnabled,
        policy: this.policy,
      });

      if (!check.valid) {
        return {
          ok: false,
          error: check.reason ?? 'Transform exceeds room bounds.',
          nextProject: project,
        };
      }
      resolvedX = check.x;
      resolvedZ = check.z;
      resolvedRot = check.rotationY;
    }

    // No-op check (when drag ended right where it started or typed same numbers)
    const dx = Math.abs(resolvedX - current.position[0]);
    const dz = Math.abs(resolvedZ - current.position[2]);
    const dr = Math.abs(normalizeAngleRad(resolvedRot - current.rotationY));
    if (validate && dx < 1e-4 && dz < 1e-4 && dr < 1e-4) {
      return { ok: true, noOp: true, nextProject: project, nextSelectionId: current.id };
    }

    if (validate && this.childBeforeSnapshots.size === 0) {
      for (const item of project.furniture) {
        if (item.supportId === current.id) {
          this.childBeforeSnapshots.set(item.id, {
            position: [...item.position],
            rotationY: item.rotationY,
          });
        }
      }
    }

    const next = cloneProjectDocument(project);
    const updatedParent: FurnitureInstance = {
      ...current,
      position: [resolvedX, current.position[1], resolvedZ],
      rotationY: resolvedRot,
      scale: [...current.scale],
    };

    next.furniture = transformAttachedChildren(next.furniture, current, updatedParent).map(
      (item) => (item.id === current.id ? updatedParent : item),
    );

    if (validate) {
      const spatialCheck = validateProposedStateAgainstLegacyConflicts({
        beforeProject: project,
        afterProject: next,
      });
      if (!spatialCheck.ok) {
        return {
          ok: false,
          error: spatialCheck.error ?? 'Placement collides with existing furniture.',
          nextProject: project,
        };
      }
    }

    return { ok: true, nextProject: next, nextSelectionId: current.id };
  }
}

export class RestoreDefaultRoomCommand implements EditorCommand {
  readonly id = nextCmdId('restore');
  readonly label = 'Restore Default Room';
  readonly timestamp = Date.now();
  private readonly defaultRoom: ProjectDocument;
  private previousRoom: ProjectDocument | null = null;
  private previousSelectionId: string | null = null;
  private previousOpeningSelectionId: string | null = null;

  constructor(
    defaultRoom: ProjectDocument,
    previousSelectionId: string | null = null,
    previousOpeningSelectionId: string | null = null,
  ) {
    this.defaultRoom = cloneProjectDocument(defaultRoom);
    this.previousSelectionId = previousSelectionId;
    this.previousOpeningSelectionId = previousOpeningSelectionId;
  }

  execute(project: ProjectDocument): CommandResult {
    this.previousRoom = cloneProjectDocument(project);
    const sameCount =
      project.furniture.length === this.defaultRoom.furniture.length &&
      project.openings.length === this.defaultRoom.openings.length;
    const identical =
      sameCount &&
      JSON.stringify(project.dimensions) === JSON.stringify(this.defaultRoom.dimensions) &&
      JSON.stringify(project.openings) === JSON.stringify(this.defaultRoom.openings) &&
      JSON.stringify(project.furniture) === JSON.stringify(this.defaultRoom.furniture);
    if (identical) {
      return {
        ok: true,
        noOp: true,
        nextProject: project,
        nextSelectionId: null,
        nextOpeningSelectionId: null,
      };
    }

    return {
      ok: true,
      nextProject: cloneProjectDocument(this.defaultRoom),
      nextSelectionId: null,
      nextOpeningSelectionId: null,
    };
  }

  undo(project: ProjectDocument): CommandResult {
    if (!this.previousRoom) {
      return { ok: false, error: 'Previous room snapshot missing.', nextProject: project };
    }
    return {
      ok: true,
      nextProject: cloneProjectDocument(this.previousRoom),
      nextSelectionId: this.previousSelectionId,
      nextOpeningSelectionId: this.previousOpeningSelectionId,
    };
  }
}
