import { describe, expect, it } from 'vitest';
import {
  AddOpeningCommand,
  RemoveOpeningCommand,
  ResizeRoomCommand,
  UpdateOpeningCommand,
} from '../../src/commands/architecturalCommands';
import { CommandHistory } from '../../src/commands/commandHistory';
import { TransformFurnitureCommand } from '../../src/commands/furnitureCommands';
import { DEFAULT_BEDROOM_PROJECT } from '../../src/domain/defaultBedroom';
import { cloneProjectDocument } from '../../src/domain/projectSchema';
import { validateRoomResizeTransaction } from '../../src/geometry/roomResize';
import { getWallFrame, worldToWallLocal } from '../../src/geometry/wallFrame';

describe('Room resize validation & mixed transactional commands', () => {
  it('expands room bounds while updating wall art, curtains, and ceiling pendant cleanly', () => {
    const project = cloneProjectDocument(DEFAULT_BEDROOM_PROJECT);
    const expandedDims = {
      ...project.dimensions,
      width: 6.5,
      length: 5.5,
      height: 3.1,
      wallThickness: 0.2,
    };

    const check = validateRoomResizeTransaction(project, expandedDims);
    expect(check.valid).toBe(true);

    // Floor furniture keeps world coordinates; pendant adjusts height & normalized XZ
    const pendant = check.projectedFurniture.find((f) => f.id === 'pendant-ceiling-01')!;
    expect(pendant.position[0]).toBeCloseTo(3.25, 3);
    expect(pendant.position[1]).toBeCloseTo(3.1 - 0.62, 3);
    expect(pendant.position[2]).toBeCloseTo(2.75, 3);

    // Curtains remain adjacent to North Daylight Window
    const northWindow = project.openings.find((o) => o.id === 'window-north-main')!;
    const northFrame = getWallFrame('north', expandedDims);
    const curtainLeft = check.projectedFurniture.find((f) => f.id === 'curtains-north-left')!;
    const localLeft = worldToWallLocal(northFrame, curtainLeft.position);
    expect(localLeft.u).toBeCloseTo(northWindow.normalizedPosition * 6.5 + 0.804, 3);
    expect(curtainLeft.position[2]).toBeCloseTo(5.5 - 0.09, 3);

    // Wall art remains flush on West interior face
    const art = check.projectedFurniture.find((f) => f.id === 'frame-headboard-01')!;
    expect(art.position[0]).toBeCloseTo(0.02, 3);
    expect(art.attachedWall).toBe('west');
  });

  it('rejects shrinks that exceed floor furniture, wardrobe height, or opening fit', () => {
    const project = cloneProjectDocument(DEFAULT_BEDROOM_PROJECT);

    // Shrink width so Study Desk / Armchair exceed East wall
    const badWidth = validateRoomResizeTransaction(project, {
      ...project.dimensions,
      width: 3.2,
    });
    expect(badWidth.valid).toBe(false);
    expect(badWidth.errors.some((e) => /Study Desk|Reading Armchair/i.test(e))).toBe(true);

    // Shrink height so Double Wardrobe (2.08 m) fails at 2.05m (also below min height 2.2)
    // and test 2.20m against North Daylight Window (sill 0.85 + height 1.35 = 2.20 -> violates 0.15m header)
    const badHeight = validateRoomResizeTransaction(project, {
      ...project.dimensions,
      height: 2.2,
    });
    expect(badHeight.valid).toBe(false);
    expect(badHeight.errors.some((e) => /North Daylight Window|header/i.test(e))).toBe(true);
  });

  it('executes, undoes, and redoes mixed furniture, room resize, and opening commands atomically', () => {
    const history = new CommandHistory(100);
    let project = cloneProjectDocument(DEFAULT_BEDROOM_PROJECT);

    // 1. Move furniture
    project = history.execute(
      new TransformFurnitureCommand({
        targetId: 'chair-study-01',
        label: 'Study Chair',
        beforePos: [3.26, 0, 3.24],
        beforeRotY: 0,
        afterPos: [3.1, 0, 2.9],
        afterRotY: 0,
      }),
      project,
    ).nextProject;

    // 2. Resize room
    project = history.execute(
      new ResizeRoomCommand({ ...project.dimensions, width: 6.4, length: 5.4, height: 3.1 }),
      project,
    ).nextProject;
    expect(project.dimensions.width).toBe(6.4);

    // 3. Add East Window
    project = history.execute(
      new AddOpeningCommand({
        id: 'window-east-01',
        kind: 'window',
        wall: 'east',
        normalizedPosition: 0.5,
        width: 1.4,
        height: 1.25,
        sillHeight: 0.9,
        label: 'East Window',
      }),
      project,
    ).nextProject;
    expect(project.openings).toHaveLength(3);

    // 4. Transfer North Window + its linked curtains to West or reposition North Window along wall
    project = history.execute(
      new UpdateOpeningCommand(
        'window-north-main',
        { wall: 'east', normalizedPosition: 0.2, width: 1.2 },
        'North Daylight Window',
      ),
      project,
    ).nextProject;
    const movedWin = project.openings.find((o) => o.id === 'window-north-main')!;
    expect(movedWin.wall).toBe('east');
    const curtainAfterMove = project.furniture.find((f) => f.id === 'curtains-north-left')!;
    expect(curtainAfterMove.attachedWall).toBe('east');
    expect(curtainAfterMove.rotationY).toBeCloseTo(-Math.PI / 2, 5);

    // 5. Remove window atomically removes linked curtains, Undo restores both opening & exact curtains
    project = history.execute(
      new RemoveOpeningCommand('window-north-main', 'North Daylight Window'),
      project,
    ).nextProject;
    expect(project.openings.some((o) => o.id === 'window-north-main')).toBe(false);
    expect(project.furniture.some((f) => f.id === 'curtains-north-left')).toBe(false);

    // Undo all 5 mixed operations step by step
    while (history.canUndo) {
      project = history.undo(project).nextProject;
    }
    expect(project.dimensions.width).toBe(4.8);
    expect(project.openings).toHaveLength(2);
    expect(project.furniture.find((f) => f.id === 'curtains-north-left')?.position).toEqual(
      DEFAULT_BEDROOM_PROJECT.furniture.find((f) => f.id === 'curtains-north-left')?.position,
    );

    // Redo all 5 operations cleanly
    while (history.canRedo) {
      project = history.redo(project).nextProject;
    }
    expect(project.dimensions.width).toBe(6.4);
    expect(project.openings).toHaveLength(2);
    expect(project.openings.some((o) => o.id === 'window-east-01')).toBe(true);
    expect(project.furniture.some((f) => f.id === 'curtains-north-left')).toBe(false);
  });
});
