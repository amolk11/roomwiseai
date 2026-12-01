import { describe, expect, it } from 'vitest';
import { getCatalogItem } from '../../src/catalog/furnitureCatalog';
import { ResizeRoomCommand, UpdateOpeningCommand } from '../../src/commands/architecturalCommands';
import { CommandHistory } from '../../src/commands/commandHistory';
import {
  AddFurnitureCommand,
  DuplicateFurnitureCommand,
  TransformFurnitureCommand,
} from '../../src/commands/furnitureCommands';
import { DEFAULT_BEDROOM_PROJECT } from '../../src/domain/defaultBedroom';
import { cloneProjectDocument } from '../../src/domain/projectSchema';
import { analyzeRoomSpatial, validateProposedStateAgainstLegacyConflicts } from '../../src/spatial/analyzeRoom';
import { findSpatialInitialPlacementPosition } from '../../src/spatial/placementSearch';

describe('Transactional Command Integration & Legacy Repair Policy', () => {
  it('rejects newly introduced hard collisions while preserving history, redo stack, and catalog search bounds', () => {
    const history = new CommandHistory(100);
    let project = cloneProjectDocument(DEFAULT_BEDROOM_PROJECT);

    // Adding a huge 2nd queen bed to the already furnished 4.8x4.2 room has no collision-free spot
    const bedCat = getCatalogItem('queen_bed')!;
    const noFit = findSpatialInitialPlacementPosition(project, bedCat);
    expect(noFit.valid).toBe(false);

    // Move chair validly then undo to create a Redo branch
    const chair = project.furniture.find((f) => f.id === 'chair-study-01')!;
    const validMove = new TransformFurnitureCommand({
      targetId: chair.id,
      label: chair.label,
      beforePos: chair.position,
      beforeRotY: chair.rotationY,
      afterPos: [3.26, 0, 3.0],
      afterRotY: 0,
      policy: 'reject',
    });
    project = history.execute(validMove, project).nextProject;
    project = history.undo(project).nextProject;
    expect(history.canRedo).toBe(true);

    // Attempt moving chair straight into bed-queen-01 -> must reject AND preserve redo branch!
    const crashMove = new TransformFurnitureCommand({
      targetId: chair.id,
      label: chair.label,
      beforePos: chair.position,
      beforeRotY: chair.rotationY,
      afterPos: [1.5, 0, 2.0],
      afterRotY: 0,
      policy: 'reject',
    });
    const failRes = history.execute(crashMove, project);
    expect(failRes.ok).toBe(false);
    expect(history.canRedo).toBe(true);

    // Duplicate armchair when plenty of room fits cleanly without colliding with the armchair or bed
    const arm = project.furniture.find((f) => f.id === 'armchair-lounge-01')!;
    const dupRes = history.execute(new DuplicateFurnitureCommand(arm.id, arm.label), project);
    expect(dupRes.ok).toBe(true);
    expect(
      analyzeRoomSpatial(dupRes.nextProject).summary.blockingCollisionCount,
    ).toBe(analyzeRoomSpatial(project).summary.blockingCollisionCount);
  });

  it('allows repairing pre-existing legacy overlaps step by step while blocking new or worsened overlaps', () => {
    // Construct a saved legacy room where Armchair overlaps Potted Plant cleanly away from desk/chair
    const legacy = cloneProjectDocument(DEFAULT_BEDROOM_PROJECT);
    legacy.furniture.find((f) => f.id === 'wardrobe-north-01')!.position[0] = 1.36;
    const arm = legacy.furniture.find((f) => f.id === 'armchair-lounge-01')!;
    arm.position = [3.95, 0, 3.0]; // overlaps plant at [4.38, 0, 3.74] without hitting desk/chair
    arm.rotationY = 0;

    const legacyReport = analyzeRoomSpatial(legacy);
    expect(legacyReport.physicallyFeasible).toBe(false);
    expect(legacyReport.summary.blockingCollisionCount).toBe(1);

    const history = new CommandHistory(100);

    // 1. Worsening overlap deeper into plant must fail
    const worsen = new TransformFurnitureCommand({
      targetId: arm.id,
      label: arm.label,
      beforePos: arm.position,
      beforeRotY: arm.rotationY,
      afterPos: [4.25, 0, 3.3],
      afterRotY: 0,
      policy: 'reject',
    });
    expect(history.execute(worsen, legacy).ok).toBe(false);

    // 2. Reducing overlap partially (sliding South away from plant without hitting chair) must SUCCEED
    const improveStep = new TransformFurnitureCommand({
      targetId: arm.id,
      label: arm.label,
      beforePos: arm.position,
      beforeRotY: arm.rotationY,
      afterPos: [3.95, 0, 2.85],
      afterRotY: 0,
      policy: 'reject',
    });
    const rStep = history.execute(improveStep, legacy);
    expect(rStep.ok).toBe(true);

    // 3. Even while one overlap reduces, introducing a NEW collision with study desk must fail!
    const nextDoc = cloneProjectDocument(legacy);
    const deskArm = nextDoc.furniture.find((f) => f.id === 'armchair-lounge-01')!;
    deskArm.position = [3.6, 0, 3.7];
    const hiddenNewCol = validateProposedStateAgainstLegacyConflicts({
      beforeProject: legacy,
      afterProject: nextDoc,
    });
    expect(hiddenNewCol.ok).toBe(false);

    // 4. Undo back to original overlapping legacy snapshot must work faithfully
    const undoRes = history.undo(rStep.nextProject);
    expect(undoRes.ok).toBe(true);
    expect(analyzeRoomSpatial(undoRes.nextProject).summary.blockingCollisionCount).toBe(1);
  });

  it('recomputes spatial circulation cleanly after architectural resize & opening updates', () => {
    const history = new CommandHistory(100);
    let project = cloneProjectDocument(DEFAULT_BEDROOM_PROJECT);
    const baseReport = analyzeRoomSpatial(project);

    project = history.execute(
      new ResizeRoomCommand({ ...project.dimensions, width: 6.5, length: 5.5 }),
      project,
    ).nextProject;
    const expandedReport = analyzeRoomSpatial(project);
    expect(expandedReport.revisionKey).not.toBe(baseReport.revisionKey);
    expect(expandedReport.circulation.totalFloorAreaM2).toBeCloseTo(35.75, 2);

    // Moving south door onto empty east wall clears partial nightstand approach restriction
    project = history.execute(
      new UpdateOpeningCommand('door-south-entry', { wall: 'east', normalizedPosition: 0.5 }, 'Entry Door'),
      project,
    ).nextProject;
    const movedDoorReport = analyzeRoomSpatial(project);
    expect(movedDoorReport.doorways[0]?.status).toBe('clear');

    // Reject adding overlapping floor lamp directly inside bed
    const badAdd = history.execute(
      new AddFurnitureCommand({
        id: 'armchair-overlap-test',
        catalogId: 'accent_armchair',
        label: 'Bad Chair',
        position: [1.1, 0, 1.9],
        rotationY: 0,
        scale: [1, 1, 1],
      }),
      project,
    );
    expect(badAdd.ok).toBe(false);
  });
});
