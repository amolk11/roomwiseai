import { DEFAULT_ROOM_APPEARANCE, resolveRoomAppearance } from '../domain/appearancePresets';
import { cloneProjectDocument } from '../domain/projectSchema';
import type { ProjectDocument, RoomAppearance } from '../types/room';
import type { CommandResult, EditorCommand } from './types';

let appearanceCmdCounter = 1;

export class UpdateAppearanceCommand implements EditorCommand {
  readonly id = `appearance-${Date.now()}-${appearanceCmdCounter++}`;
  readonly label: string;
  readonly timestamp = Date.now();
  private readonly nextAppearance: RoomAppearance;
  private beforeSnapshot: RoomAppearance | null = null;

  constructor(nextAppearance: Partial<RoomAppearance> | null, current: RoomAppearance, label?: string) {
    this.nextAppearance =
      nextAppearance === null
        ? { ...DEFAULT_ROOM_APPEARANCE }
        : resolveRoomAppearance({ ...current, ...nextAppearance });
    this.label = label ?? 'Update Interior Appearance';
  }

  execute(project: ProjectDocument): CommandResult {
    const prev = resolveRoomAppearance(project.appearance);
    const same =
      prev.floorFinish === this.nextAppearance.floorFinish &&
      prev.wallColor.toLowerCase() === this.nextAppearance.wallColor.toLowerCase() &&
      prev.ceilingColor.toLowerCase() === this.nextAppearance.ceilingColor.toLowerCase() &&
      prev.lightingPreset === this.nextAppearance.lightingPreset &&
      Math.abs(prev.lightIntensity - this.nextAppearance.lightIntensity) < 1e-4 &&
      prev.practicalLampsOn === this.nextAppearance.practicalLampsOn;

    if (!this.beforeSnapshot && same) {
      return { ok: true, noOp: true, nextProject: project };
    }
    this.beforeSnapshot = prev;
    const next = cloneProjectDocument(project);
    next.appearance = { ...this.nextAppearance };
    return { ok: true, nextProject: next };
  }

  undo(project: ProjectDocument): CommandResult {
    if (!this.beforeSnapshot) {
      return { ok: true, noOp: true, nextProject: project };
    }
    const next = cloneProjectDocument(project);
    next.appearance = { ...this.beforeSnapshot };
    return { ok: true, nextProject: next };
  }
}
