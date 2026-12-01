import type { ProjectDocument } from '../types/room';
import type { CommandResult, EditorCommand } from './types';

export const DEFAULT_HISTORY_CAPACITY = 100;

export class CommandHistory {
  private undoStack: EditorCommand[] = [];
  private redoStack: EditorCommand[] = [];
  private readonly capacity: number;

  constructor(capacity: number = DEFAULT_HISTORY_CAPACITY) {
    this.capacity = Math.max(1, capacity);
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  get undoCount(): number {
    return this.undoStack.length;
  }

  get redoCount(): number {
    return this.redoStack.length;
  }

  peekUndoLabel(): string | null {
    return this.undoStack[this.undoStack.length - 1]?.label ?? null;
  }

  peekRedoLabel(): string | null {
    return this.redoStack[this.redoStack.length - 1]?.label ?? null;
  }

  execute(command: EditorCommand, project: ProjectDocument): CommandResult {
    const result = command.execute(project);
    if (!result.ok || result.noOp) {
      // Failed and no-op commands never push history and never clear Redo stack
      return result;
    }

    this.undoStack.push(command);
    if (this.undoStack.length > this.capacity) {
      this.undoStack.shift();
    }
    // Successful new edit invalidates redo branch
    this.redoStack = [];
    return result;
  }

  undo(project: ProjectDocument): CommandResult {
    const cmd = this.undoStack[this.undoStack.length - 1];
    if (!cmd) {
      return { ok: false, error: 'Nothing to undo.', nextProject: project };
    }
    const result = cmd.undo(project);
    if (!result.ok) {
      return result;
    }
    this.undoStack.pop();
    this.redoStack.push(cmd);
    return result;
  }

  redo(project: ProjectDocument): CommandResult {
    const cmd = this.redoStack[this.redoStack.length - 1];
    if (!cmd) {
      return { ok: false, error: 'Nothing to redo.', nextProject: project };
    }
    const result = cmd.execute(project);
    if (!result.ok) {
      return result;
    }
    this.redoStack.pop();
    this.undoStack.push(cmd);
    return result;
  }

  clear(): void {
    this.undoStack = [];
    this.redoStack = [];
  }
}
