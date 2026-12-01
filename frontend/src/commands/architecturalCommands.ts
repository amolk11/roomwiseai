import { cloneProjectDocument } from '../domain/projectSchema';
import {
  validateAllOpenings,
  validateOpeningAgainstRoom,
} from '../geometry/openings';
import {
  recomputeFixturesForOpeningChange,
  validateAndProjectAttachments,
  validateRoomResizeTransaction,
} from '../geometry/roomResize';
import type {
  FurnitureInstance,
  ProjectDocument,
  RoomDimensions,
  RoomOpening,
} from '../types/room';
import type { CommandResult, EditorCommand } from './types';

let archCmdCounter = 1;
const nextArchCmdId = (prefix: string) => `${prefix}-${Date.now()}-${archCmdCounter++}`;

export class ResizeRoomCommand implements EditorCommand {
  readonly id = nextArchCmdId('resize');
  readonly label: string;
  readonly timestamp = Date.now();
  private readonly targetDimensions: RoomDimensions;
  private beforeSnapshot: {
    dimensions: RoomDimensions;
    furniture: FurnitureInstance[];
  } | null = null;
  private afterSnapshot: {
    dimensions: RoomDimensions;
    furniture: FurnitureInstance[];
  } | null = null;

  constructor(targetDimensions: RoomDimensions) {
    this.targetDimensions = { ...targetDimensions };
    this.label = `Resize Room (${targetDimensions.width.toFixed(2)}×${targetDimensions.length.toFixed(2)} m)`;
  }

  execute(project: ProjectDocument): CommandResult {
    const cur = project.dimensions;
    const d = this.targetDimensions;
    const noOp =
      Math.abs(cur.width - d.width) < 1e-4 &&
      Math.abs(cur.length - d.length) < 1e-4 &&
      Math.abs(cur.height - d.height) < 1e-4 &&
      Math.abs(cur.wallThickness - d.wallThickness) < 1e-4 &&
      Math.abs(cur.floorThickness - d.floorThickness) < 1e-4;

    if (!this.beforeSnapshot && noOp) {
      return { ok: true, noOp: true, nextProject: project };
    }

    if (!this.afterSnapshot) {
      const check = validateRoomResizeTransaction(project, this.targetDimensions);
      if (!check.valid) {
        return {
          ok: false,
          error: check.errors.join(' ') || 'Room resize rejected by constraints.',
          nextProject: project,
        };
      }
      this.beforeSnapshot = {
        dimensions: { ...project.dimensions },
        furniture: cloneProjectDocument(project).furniture,
      };
      this.afterSnapshot = {
        dimensions: { ...this.targetDimensions },
        furniture: check.projectedFurniture.map((f) => ({
          ...f,
          position: [...f.position],
          scale: [...f.scale],
          wallAnchor: f.wallAnchor ? { ...f.wallAnchor } : undefined,
          openingAttachment: f.openingAttachment ? { ...f.openingAttachment } : undefined,
          ceilingAnchor: f.ceilingAnchor ? { ...f.ceilingAnchor } : undefined,
        })),
      };
    }

    const next = cloneProjectDocument(project);
    next.dimensions = { ...this.afterSnapshot.dimensions };
    next.furniture = this.afterSnapshot.furniture.map((f) => ({
      ...f,
      position: [...f.position],
      scale: [...f.scale],
      wallAnchor: f.wallAnchor ? { ...f.wallAnchor } : undefined,
      openingAttachment: f.openingAttachment ? { ...f.openingAttachment } : undefined,
      ceilingAnchor: f.ceilingAnchor ? { ...f.ceilingAnchor } : undefined,
    }));
    return { ok: true, nextProject: next };
  }

  undo(project: ProjectDocument): CommandResult {
    if (!this.beforeSnapshot) {
      return { ok: false, error: 'Missing before snapshot for room resize.', nextProject: project };
    }
    const next = cloneProjectDocument(project);
    next.dimensions = { ...this.beforeSnapshot.dimensions };
    next.furniture = this.beforeSnapshot.furniture.map((f) => ({
      ...f,
      position: [...f.position],
      scale: [...f.scale],
      wallAnchor: f.wallAnchor ? { ...f.wallAnchor } : undefined,
      openingAttachment: f.openingAttachment ? { ...f.openingAttachment } : undefined,
      ceilingAnchor: f.ceilingAnchor ? { ...f.ceilingAnchor } : undefined,
    }));
    return { ok: true, nextProject: next };
  }
}

export class AddOpeningCommand implements EditorCommand {
  readonly id = nextArchCmdId('add-op');
  readonly label: string;
  readonly timestamp = Date.now();
  private readonly opening: RoomOpening;

  constructor(opening: RoomOpening) {
    this.opening = { ...opening };
    this.label = `Add ${opening.label}`;
  }

  execute(project: ProjectDocument): CommandResult {
    if (project.openings.some((o) => o.id === this.opening.id)) {
      return {
        ok: false,
        error: `Opening ID "${this.opening.id}" already exists.`,
        nextProject: project,
      };
    }
    const validation = validateOpeningAgainstRoom(
      this.opening,
      project.dimensions,
      project.openings.filter((o) => o.wall === this.opening.wall),
    );
    if (!validation.valid) {
      return {
        ok: false,
        error: validation.errors[0] ?? 'Cannot place opening.',
        nextProject: project,
      };
    }

    const nextOpenings = [...project.openings.map((o) => ({ ...o })), { ...this.opening }];
    const attCheck = validateAndProjectAttachments(
      project.furniture,
      nextOpenings,
      project.dimensions,
    );
    if (!attCheck.valid) {
      return {
        ok: false,
        error: attCheck.errors[0] ?? 'Opening overlaps attached wall fixture.',
        nextProject: project,
      };
    }

    const next = cloneProjectDocument(project);
    next.openings = nextOpenings;
    next.furniture = attCheck.projectedFurniture;
    return {
      ok: true,
      nextProject: next,
      nextSelectionId: null,
      nextOpeningSelectionId: this.opening.id,
    };
  }

  undo(project: ProjectDocument): CommandResult {
    const next = cloneProjectDocument(project);
    next.openings = next.openings.filter((o) => o.id !== this.opening.id);
    return {
      ok: true,
      nextProject: next,
      nextOpeningSelectionId: null,
    };
  }
}

export class UpdateOpeningCommand implements EditorCommand {
  readonly id = nextArchCmdId('upd-op');
  readonly label: string;
  readonly timestamp = Date.now();
  private readonly openingId: string;
  private readonly patch: Partial<Omit<RoomOpening, 'id' | 'kind'>>;
  private beforeSnapshot: {
    openings: RoomOpening[];
    furniture: FurnitureInstance[];
  } | null = null;
  private afterSnapshot: {
    openings: RoomOpening[];
    furniture: FurnitureInstance[];
  } | null = null;

  constructor(
    openingId: string,
    patch: Partial<Omit<RoomOpening, 'id' | 'kind'>>,
    label = 'Opening',
  ) {
    this.openingId = openingId;
    this.patch = { ...patch };
    this.label = `Update ${label}`;
  }

  execute(project: ProjectDocument): CommandResult {
    if (!this.afterSnapshot) {
      const target = project.openings.find((o) => o.id === this.openingId);
      if (!target) {
        return { ok: false, error: 'Selected opening was not found.', nextProject: project };
      }

      const updated: RoomOpening = {
        ...target,
        ...this.patch,
        sillHeight: target.kind === 'door' ? 0 : (this.patch.sillHeight ?? target.sillHeight),
      };

      const unchanged =
        updated.wall === target.wall &&
        updated.label === target.label &&
        Math.abs(updated.normalizedPosition - target.normalizedPosition) < 1e-5 &&
        Math.abs(updated.width - target.width) < 1e-4 &&
        Math.abs(updated.height - target.height) < 1e-4 &&
        Math.abs(updated.sillHeight - target.sillHeight) < 1e-4;

      if (unchanged) {
        return {
          ok: true,
          noOp: true,
          nextProject: project,
          nextOpeningSelectionId: this.openingId,
        };
      }

      const nextOpenings = project.openings.map((o) =>
        o.id === this.openingId ? updated : { ...o },
      );
      const opRes = validateAllOpenings(nextOpenings, project.dimensions);
      if (!opRes.valid) {
        return {
          ok: false,
          error: opRes.errors[0] ?? 'Updated opening violates room constraints.',
          nextProject: project,
        };
      }

      const fixRes = recomputeFixturesForOpeningChange(
        project.furniture,
        target,
        updated,
        nextOpenings,
        project.dimensions,
      );
      if (!fixRes.valid) {
        return {
          ok: false,
          error: fixRes.errors[0] ?? 'Attached fixtures cannot fit at updated opening.',
          nextProject: project,
        };
      }

      this.beforeSnapshot = {
        openings: project.openings.map((o) => ({ ...o })),
        furniture: cloneProjectDocument(project).furniture,
      };
      this.afterSnapshot = {
        openings: nextOpenings,
        furniture: cloneProjectDocument({ ...project, furniture: fixRes.projectedFurniture }).furniture,
      };
    }

    const next = cloneProjectDocument(project);
    next.openings = this.afterSnapshot.openings.map((o) => ({ ...o }));
    next.furniture = cloneProjectDocument({
      ...project,
      furniture: this.afterSnapshot.furniture,
    }).furniture;
    return {
      ok: true,
      nextProject: next,
      nextSelectionId: null,
      nextOpeningSelectionId: this.openingId,
    };
  }

  undo(project: ProjectDocument): CommandResult {
    if (!this.beforeSnapshot) {
      return { ok: false, error: 'Missing before snapshot for opening update.', nextProject: project };
    }
    const next = cloneProjectDocument(project);
    next.openings = this.beforeSnapshot.openings.map((o) => ({ ...o }));
    next.furniture = cloneProjectDocument({
      ...project,
      furniture: this.beforeSnapshot.furniture,
    }).furniture;
    return {
      ok: true,
      nextProject: next,
      nextSelectionId: null,
      nextOpeningSelectionId: this.openingId,
    };
  }
}

export class RemoveOpeningCommand implements EditorCommand {
  readonly id = nextArchCmdId('rem-op');
  readonly label: string;
  readonly timestamp = Date.now();
  private readonly openingId: string;
  private removedOpening: { index: number; item: RoomOpening } | null = null;
  private removedLinkedFixtures: { index: number; item: FurnitureInstance }[] = [];

  constructor(openingId: string, label = 'Opening') {
    this.openingId = openingId;
    this.label = `Delete ${label}`;
  }

  execute(project: ProjectDocument): CommandResult {
    const idx = project.openings.findIndex((o) => o.id === this.openingId);
    if (idx === -1) {
      return { ok: false, error: 'Selected opening was not found.', nextProject: project };
    }

    if (!this.removedOpening) {
      this.removedOpening = { index: idx, item: { ...project.openings[idx]! } };
      this.removedLinkedFixtures = [];
      project.furniture.forEach((f, fIdx) => {
        if (f.openingAttachment?.openingId === this.openingId) {
          this.removedLinkedFixtures.push({
            index: fIdx,
            item: cloneProjectDocument({ ...project, furniture: [f] }).furniture[0]!,
          });
        }
      });
    }

    const removedIds = new Set(this.removedLinkedFixtures.map((r) => r.item.id));
    const next = cloneProjectDocument(project);
    next.openings = next.openings.filter((o) => o.id !== this.openingId);
    next.furniture = next.furniture.filter((f) => !removedIds.has(f.id));
    return {
      ok: true,
      nextProject: next,
      nextSelectionId: null,
      nextOpeningSelectionId: null,
    };
  }

  undo(project: ProjectDocument): CommandResult {
    if (!this.removedOpening) {
      return { ok: false, error: 'Missing removed opening snapshot.', nextProject: project };
    }
    const next = cloneProjectDocument(project);
    const opInsertAt = Math.min(this.removedOpening.index, next.openings.length);
    next.openings.splice(opInsertAt, 0, { ...this.removedOpening.item });

    const sortedFixtures = [...this.removedLinkedFixtures].sort((a, b) => a.index - b.index);
    for (const entry of sortedFixtures) {
      const fInsertAt = Math.min(entry.index, next.furniture.length);
      next.furniture.splice(fInsertAt, 0, {
        ...entry.item,
        position: [...entry.item.position],
        scale: [...entry.item.scale],
        openingAttachment: entry.item.openingAttachment
          ? { ...entry.item.openingAttachment }
          : undefined,
      });
    }

    return {
      ok: true,
      nextProject: next,
      nextSelectionId: null,
      nextOpeningSelectionId: this.openingId,
    };
  }
}
