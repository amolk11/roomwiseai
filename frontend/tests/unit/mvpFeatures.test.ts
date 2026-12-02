import { beforeEach, describe, expect, it } from 'vitest';
import { UpdateAppearanceCommand } from '../../src/commands/appearanceCommands';
import { DEFAULT_ROOM_APPEARANCE } from '../../src/domain/appearancePresets';
import { DEFAULT_BEDROOM_PROJECT } from '../../src/domain/defaultBedroom';
import { DEMO_SCENARIOS, createNewEmptyProject } from '../../src/domain/demoScenarios';
import { cloneProjectDocument } from '../../src/domain/projectSchema';
import { computeWallVisibility } from '../../src/geometry/roomCutaway';
import {
  getProjectExportFilename,
  parseImportedProjectJson,
  serializeProjectForExport,
} from '../../src/services/projectIO';
import { analyzeRoomSpatial } from '../../src/spatial/analyzeRoom';
import {
  extractWalkthroughObstacles,
  findWalkthroughSpawnPose,
  resolveWalkthroughStep,
} from '../../src/spatial/walkthroughCollision';
import { useStudioStore } from '../../src/state/useStudioStore';

describe('RoomWise AI Final MVP Features (Walkthrough, Appearance, Project I/O, Demos)', () => {
  beforeEach(() => {
    useStudioStore.getState().resetHistoryForTest();
  });

  it('restores all four walls and ceiling in walkthrough mode and blocks solid obstacle penetration', () => {
    const project = cloneProjectDocument(DEFAULT_BEDROOM_PROJECT);
    const vis = computeWallVisibility([2.4, 1.65, 1.0], project.dimensions, 'walkthrough', false);
    expect(vis).toEqual({ west: true, east: true, south: true, north: true, ceiling: true });

    const obstacles = extractWalkthroughObstacles(project);
    // Floor rug and ceiling pendant (above 1.90 m) must NOT block human navigation
    expect(obstacles.some((o) => o.id === 'rug-bedroom-01')).toBe(false);
    expect(obstacles.some((o) => o.id === 'pendant-ceiling-01')).toBe(false);
    // Queen bed and wardrobe MUST block walkthrough
    expect(obstacles.some((o) => o.id === 'bed-queen-01')).toBe(true);
    expect(obstacles.some((o) => o.id === 'wardrobe-north-01')).toBe(true);

    const spawn = findWalkthroughSpawnPose(project);
    expect(spawn.ok).toBe(true);
    expect(spawn.position?.[1]).toBe(1.65);

    // Try walking straight through room walls or across the bed -> clamped and stopped/slid safely
    const [nextX, nextZ] = resolveWalkthroughStep({
      fromX: spawn.position![0],
      fromZ: spawn.position![2],
      deltaX: 0,
      deltaZ: 6.0, // huge step testing anti-tunneling substepping
      project,
      obstacles,
    });
    expect(nextX).toBeGreaterThanOrEqual(0.22);
    expect(nextX).toBeLessThanOrEqual(project.dimensions.width - 0.22);
    expect(nextZ).toBeLessThanOrEqual(project.dimensions.length - 0.22);
  });

  it('transitions smoothly between walkthrough and studio camera modes preserving editor panel state', () => {
    const store = useStudioStore.getState();
    expect(store.enterWalkthrough()).toBe(true);
    expect(useStudioStore.getState().viewMode).toBe('walkthrough');
    expect(useStudioStore.getState().leftSidebarOpen).toBe(false);
    expect(useStudioStore.getState().rightSidebarOpen).toBe(false);

    useStudioStore.getState().exitWalkthrough();
    expect(useStudioStore.getState().viewMode).toBe('dollhouse');
    expect(useStudioStore.getState().leftSidebarOpen).toBe(true);
    expect(useStudioStore.getState().rightSidebarOpen).toBe(true);
  });

  it('executes UpdateAppearanceCommand with exact Undo/Redo restoration', () => {
    const project = cloneProjectDocument(DEFAULT_BEDROOM_PROJECT);
    const cmd = new UpdateAppearanceCommand(
      { floorFinish: 'dark-wood', wallColor: '#c8d6c7', lightingPreset: 'warm-evening', practicalLampsOn: false },
      DEFAULT_ROOM_APPEARANCE,
    );
    const res = cmd.execute(project);
    expect(res.ok).toBe(true);
    expect(res.nextProject.appearance?.floorFinish).toBe('dark-wood');
    expect(res.nextProject.appearance?.wallColor).toBe('#c8d6c7');
    expect(res.nextProject.appearance?.lightingPreset).toBe('warm-evening');
    expect(res.nextProject.appearance?.practicalLampsOn).toBe(false);

    const undoRes = cmd.undo(res.nextProject);
    expect(undoRes.ok).toBe(true);
    expect(undoRes.nextProject.appearance?.floorFinish).toBe('natural-oak');
    expect(undoRes.nextProject.appearance?.practicalLampsOn).toBe(true);
  });

  it('exports clean JSON without secrets and rejects invalid imports without mutating state', () => {
    const project = cloneProjectDocument(DEFAULT_BEDROOM_PROJECT);
    const jsonStr = serializeProjectForExport(project);
    expect(jsonStr).not.toContain('sk-or-v1');
    expect(getProjectExportFilename(project)).toContain('v1.1.0.json');

    const imported = parseImportedProjectJson(jsonStr);
    expect(imported.ok).toBe(true);
    expect(imported.project?.id).toBe(project.id);

    const bad = parseImportedProjectJson('{ "schemaVersion": "9.9.9", "broken": true }');
    expect(bad.ok).toBe(false);
    expect(bad.error).toBeDefined();

    const corrupt = parseImportedProjectJson('not valid json');
    expect(corrupt.ok).toBe(false);
  });

  it('provides three valid demo scenarios plus clean empty room creation', () => {
    expect(DEMO_SCENARIOS).toHaveLength(3);
    const empty = createNewEmptyProject('Test Empty');
    expect(empty.furniture).toHaveLength(0);

    const problemScenario = DEMO_SCENARIOS.find((s) => s.id === 'spatial-problem')!.createProject();
    const report = analyzeRoomSpatial(problemScenario);
    expect(report.physicallyFeasible).toBe(false);
    expect(report.summary.hardErrorCount).toBeGreaterThan(0);

    const suiteScenario = DEMO_SCENARIOS.find((s) => s.id === 'customized-interior')!.createProject();
    expect(suiteScenario.appearance?.wallColor).toBe('#d4947a');
    expect(suiteScenario.openings.length).toBeGreaterThanOrEqual(3);
  });
});
