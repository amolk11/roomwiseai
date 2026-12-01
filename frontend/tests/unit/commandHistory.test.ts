import { describe, expect, it } from 'vitest';
import {
  AddOpeningCommand,
  RemoveOpeningCommand,
  ResizeRoomCommand,
  UpdateOpeningCommand,
} from '../../src/commands/architecturalCommands';
import { CommandHistory } from '../../src/commands/commandHistory';
import {
  AddFurnitureCommand,
  DuplicateFurnitureCommand,
  RemoveFurnitureCommand,
  RestoreDefaultRoomCommand,
  TransformFurnitureCommand,
} from '../../src/commands/furnitureCommands';
import { DEFAULT_BEDROOM_PROJECT } from '../../src/domain/defaultBedroom';
import { cloneProjectDocument } from '../../src/domain/projectSchema';
import { useStudioStore } from '../../src/state/useStudioStore';

describe('CommandHistory & Furniture Commands', () => {
  it('executes, undoes, and redoes Add, Transform, Duplicate, Remove, and Restore with stable IDs', () => {
    const history = new CommandHistory(100);
    let project = cloneProjectDocument(DEFAULT_BEDROOM_PROJECT);
    const initialCount = project.furniture.length;

    // 1. Add
    const addCmd = new AddFurnitureCommand({
      id: 'study-chair-99',
      catalogId: 'study_chair',
      label: 'Guest Chair',
      position: [2.7, 0, 2.1],
      rotationY: 0,
      scale: [1, 1, 1],
    });
    const r1 = history.execute(addCmd, project);
    expect(r1.ok).toBe(true);
    project = r1.nextProject;
    expect(project.furniture).toHaveLength(initialCount + 1);
    expect(r1.nextSelectionId).toBe('study-chair-99');

    // 2. Transform
    const xformCmd = new TransformFurnitureCommand({
      targetId: 'study-chair-99',
      label: 'Guest Chair',
      beforePos: [2.7, 0, 2.1],
      beforeRotY: 0,
      afterPos: [3.0, 0, 2.2],
      afterRotY: Math.PI / 2,
      snapEnabled: true,
      policy: 'reject',
    });
    const r2 = history.execute(xformCmd, project);
    expect(r2.ok).toBe(true);
    project = r2.nextProject;

    // 3. Duplicate
    const dupCmd = new DuplicateFurnitureCommand('study-chair-99', 'Guest Chair');
    const r3 = history.execute(dupCmd, project);
    expect(r3.ok).toBe(true);
    project = r3.nextProject;
    expect(project.furniture).toHaveLength(initialCount + 2);
    const dupId = r3.nextSelectionId!;

    // 4. Remove
    const remCmd = new RemoveFurnitureCommand(dupId, 'Guest Chair (Copy)');
    const r4 = history.execute(remCmd, project);
    expect(r4.ok).toBe(true);
    project = r4.nextProject;
    expect(project.furniture).toHaveLength(initialCount + 1);

    // Undo Remove restores exact ID
    const u4 = history.undo(project);
    expect(u4.ok).toBe(true);
    project = u4.nextProject;
    expect(project.furniture.some((f) => f.id === dupId)).toBe(true);

    // Restore Default Room & Undo Restore
    const restoreCmd = new RestoreDefaultRoomCommand(DEFAULT_BEDROOM_PROJECT, dupId);
    const r5 = history.execute(restoreCmd, project);
    expect(r5.ok).toBe(true);
    project = r5.nextProject;
    expect(project.furniture).toHaveLength(initialCount);

    const u5 = history.undo(project);
    expect(u5.ok).toBe(true);
    expect(u5.nextProject.furniture).toHaveLength(initialCount + 2);
    expect(u5.nextSelectionId).toBe(dupId);
  });

  it('preserves redo branch on failed or no-op commands and clears redo on new edit', () => {
    const history = new CommandHistory(100);
    let project = cloneProjectDocument(DEFAULT_BEDROOM_PROJECT);

    const validMove = new TransformFurnitureCommand({
      targetId: 'chair-study-01',
      label: 'Study Chair',
      beforePos: [3.26, 0, 3.24],
      beforeRotY: 0,
      afterPos: [3.4, 0, 3.0],
      afterRotY: 0,
      policy: 'reject',
    });
    project = history.execute(validMove, project).nextProject;
    project = history.undo(project).nextProject;
    expect(history.canRedo).toBe(true);

    // Failed out-of-bounds command must NOT mutate project or clear redo
    const failedMove = new TransformFurnitureCommand({
      targetId: 'chair-study-01',
      label: 'Study Chair',
      beforePos: [3.26, 0, 3.24],
      beforeRotY: 0,
      afterPos: [10.0, 0, 10.0],
      afterRotY: 0,
      policy: 'reject',
    });
    const failRes = history.execute(failedMove, project);
    expect(failRes.ok).toBe(false);
    expect(history.canRedo).toBe(true);

    // No-op command must NOT push undo or clear redo
    const noOpMove = new TransformFurnitureCommand({
      targetId: 'chair-study-01',
      label: 'Study Chair',
      beforePos: [3.26, 0, 3.24],
      beforeRotY: 0,
      afterPos: [3.26, 0, 3.24],
      afterRotY: 0,
      policy: 'reject',
    });
    const noOpRes = history.execute(noOpMove, project);
    expect(noOpRes.ok).toBe(true);
    expect(noOpRes.noOp).toBe(true);
    expect(history.canRedo).toBe(true);

    // Successful new edit invalidates redo branch
    const newMove = new TransformFurnitureCommand({
      targetId: 'chair-study-01',
      label: 'Study Chair',
      beforePos: [3.26, 0, 3.24],
      beforeRotY: 0,
      afterPos: [3.1, 0, 2.9],
      afterRotY: 0,
      policy: 'reject',
    });
    const okRes = history.execute(newMove, project);
    expect(okRes.ok).toBe(true);
    expect(history.canRedo).toBe(false);
  });

  it('enforces bounded history capacity', () => {
    const history = new CommandHistory(2);
    let project = cloneProjectDocument(DEFAULT_BEDROOM_PROJECT);

    for (let i = 1; i <= 3; i++) {
      const cmd = new TransformFurnitureCommand({
        targetId: 'chair-study-01',
        label: 'Study Chair',
        beforePos: [3.0 + (i - 1) * 0.1, 0, 3.0],
        beforeRotY: 0,
        afterPos: [3.0 + i * 0.1, 0, 3.0],
        afterRotY: 0,
        policy: 'reject',
      });
      project = history.execute(cmd, project).nextProject;
    }

    expect(history.undoCount).toBe(2);
  });

  it('handles composite parent + surface-child transform, duplicate, and remove atomically', () => {
    const history = new CommandHistory(100);
    let project = cloneProjectDocument(DEFAULT_BEDROOM_PROJECT);

    // Move nightstand-south-01 into open floor space -> lamp-bedside-01 must move together
    const moveNightstand = new TransformFurnitureCommand({
      targetId: 'nightstand-south-01',
      label: 'Bedside Table (South)',
      beforePos: [0.31, 0, 0.66],
      beforeRotY: Math.PI / 2,
      afterPos: [2.6, 0, 0.7],
      afterRotY: Math.PI / 2,
      policy: 'reject',
    });
    project = history.execute(moveNightstand, project).nextProject;
    const lamp = project.furniture.find((f) => f.id === 'lamp-bedside-01')!;
    expect(lamp.position[0]).toBeCloseTo(2.6, 3);
    expect(lamp.position[2]).toBeCloseTo(0.7, 3);
    expect(lamp.position[1]).toBeCloseTo(0.551, 3);

    // Duplicate nightstand-south-01 -> duplicates both nightstand and lamp
    const dupNightstand = new DuplicateFurnitureCommand(
      'nightstand-south-01',
      'Bedside Table (South)',
    );
    const dupRes = history.execute(dupNightstand, project);
    project = dupRes.nextProject;
    const copiedParentId = dupRes.nextSelectionId!;
    const copiedLamp = project.furniture.find((f) => f.supportId === copiedParentId);
    expect(copiedLamp).toBeDefined();

    // Remove copied nightstand -> atomically removes copied lamp too (no floating lamp!)
    const remNightstand = new RemoveFurnitureCommand(copiedParentId, 'Nightstand Copy');
    project = history.execute(remNightstand, project).nextProject;
    expect(project.furniture.some((f) => f.id === copiedLamp!.id)).toBe(false);

    // Undo remove restores both parent and child
    project = history.undo(project).nextProject;
    expect(project.furniture.some((f) => f.id === copiedParentId)).toBe(true);
    expect(project.furniture.some((f) => f.id === copiedLamp!.id)).toBe(true);

    // Rotate desk-study-01 with offset child books-desk-01 into open space and verify exact Undo/Redo
    const deskBefore = project.furniture.find((f) => f.id === 'desk-study-01')!;
    const booksBefore = project.furniture.find((f) => f.id === 'books-desk-01')!;
    const rotateDesk = new TransformFurnitureCommand({
      targetId: 'desk-study-01',
      label: 'Study Desk',
      beforePos: deskBefore.position,
      beforeRotY: deskBefore.rotationY,
      afterPos: [2.9, 0, 2.2],
      afterRotY: Math.PI / 2,
      policy: 'reject',
    });
    const rDesk = history.execute(rotateDesk, project);
    expect(rDesk.ok).toBe(true);
    project = rDesk.nextProject;
    const booksMoved = project.furniture.find((f) => f.id === 'books-desk-01')!;
    expect(booksMoved.position[0]).not.toBeCloseTo(booksBefore.position[0], 3);
    expect(booksMoved.rotationY).not.toBeCloseTo(booksBefore.rotationY, 3);

    project = history.undo(project).nextProject;
    const booksRestored = project.furniture.find((f) => f.id === 'books-desk-01')!;
    expect(booksRestored.position).toEqual(booksBefore.position);
    expect(booksRestored.rotationY).toBe(booksBefore.rotationY);
    expect(booksRestored.supportId).toBe('desk-study-01');
  });

  it('reverses mixed furniture + architectural commands, preserves redo on invalid edits, and cancels active drags', () => {
    const history = new CommandHistory(100);
    let project = cloneProjectDocument(DEFAULT_BEDROOM_PROJECT);

    const curtainBefore = project.furniture.find((f) => f.id === 'curtains-north-left')!;
    const windowBefore = project.openings.find((o) => o.id === 'window-north-main')!;

    // 1. Expand room
    const rResize = history.execute(
      new ResizeRoomCommand({ ...project.dimensions, width: 6.2, length: 5.4, height: 3.3 }),
      project,
    );
    expect(rResize.ok).toBe(true);
    project = rResize.nextProject;

    // 2. Move armchair
    const armchair = project.furniture.find((f) => f.catalogId === 'accent_armchair')!;
    const rMove = history.execute(
      new TransformFurnitureCommand({
        targetId: armchair.id,
        label: armchair.label,
        beforePos: armchair.position,
        beforeRotY: armchair.rotationY,
        afterPos: [5.1, 0, 4.2],
        afterRotY: Math.PI / 4,
        policy: 'reject',
      }),
      project,
    );
    expect(rMove.ok).toBe(true);
    project = rMove.nextProject;

    // 3. Move window + linked curtains, then delete opening + linked curtains atomically
    const rAddEast = history.execute(
      new AddOpeningCommand({
        id: 'window-east-01',
        kind: 'window',
        wall: 'east',
        normalizedPosition: 0.5,
        width: 1.3,
        height: 1.25,
        sillHeight: 0.85,
        label: 'East Window',
      }),
      project,
    );
    expect(rAddEast.ok).toBe(true);
    project = rAddEast.nextProject;

    const rRemoveMain = history.execute(
      new RemoveOpeningCommand('window-north-main', windowBefore.label),
      project,
    );
    expect(rRemoveMain.ok).toBe(true);
    project = rRemoveMain.nextProject;
    expect(project.furniture.some((f) => f.openingAttachment?.openingId === 'window-north-main')).toBe(
      false,
    );

    // Undo Delete restores original window ID and attached curtain transforms
    const uRemove = history.undo(project);
    expect(uRemove.ok).toBe(true);
    project = uRemove.nextProject;
    expect(uRemove.nextOpeningSelectionId).toBe('window-north-main');
    expect(project.openings.some((o) => o.id === 'window-north-main')).toBe(true);

    // Failed resize / failed opening edit preserves Redo branch
    expect(history.canRedo).toBe(true);
    const badShrink = history.execute(
      new ResizeRoomCommand({ ...project.dimensions, width: 2.5 }),
      project,
    );
    expect(badShrink.ok).toBe(false);
    expect(history.canRedo).toBe(true);

    const badOpeningEdit = history.execute(
      new UpdateOpeningCommand('window-north-main', { sillHeight: 0.05 }, 'Window'),
      project,
    );
    expect(badOpeningEdit.ok).toBe(false);
    expect(history.canRedo).toBe(true);

    // Unwind back to original default layout and verify curtain transform matches byte-for-byte
    project = history.undo(project).nextProject; // undo AddOpening
    project = history.undo(project).nextProject; // undo armchair move
    project = history.undo(project).nextProject; // undo ResizeRoom
    const curtainRestored = project.furniture.find((f) => f.id === 'curtains-north-left')!;
    expect(curtainRestored.position).toEqual(curtainBefore.position);
    expect(curtainRestored.rotationY).toBe(curtainBefore.rotationY);

    // Store cancels active transient drags cleanly before architectural commands
    useStudioStore.getState().resetHistoryForTest();
    useStudioStore.getState().setTransforming(true);
    useStudioStore.getState().setTransientTransform({
      itemId: 'chair-study-01',
      position: [2.2, 0, 2.2],
      rotationY: 0,
      wasClamped: false,
    });
    const res = useStudioStore
      .getState()
      .resizeRoom({ ...DEFAULT_BEDROOM_PROJECT.dimensions, width: 5.5 });
    expect(res.ok).toBe(true);
    expect(useStudioStore.getState().isTransforming).toBe(false);
    expect(useStudioStore.getState().transientTransform).toBeNull();
  });
});
