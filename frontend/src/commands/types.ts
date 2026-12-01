import type { ProjectDocument } from '../types/room';

export interface CommandResult {
  ok: boolean;
  noOp?: boolean;
  error?: string;
  nextProject: ProjectDocument;
  nextSelectionId?: string | null;
  nextOpeningSelectionId?: string | null;
}

export interface EditorCommand {
  readonly id: string;
  readonly label: string;
  readonly timestamp: number;
  execute: (project: ProjectDocument) => CommandResult;
  undo: (project: ProjectDocument) => CommandResult;
}
