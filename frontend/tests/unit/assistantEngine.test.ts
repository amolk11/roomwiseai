import { beforeEach, describe, expect, it } from 'vitest';
import goldenFixtures from '../../../contracts/assistant/golden-fixtures.json';
import { buildRoomContextSnapshot } from '../../src/assistant/contextBuilder';
import { runBrowserOfflineAssistant } from '../../src/assistant/offlineDemo';
import {
  AssistantRequestSchema,
  AssistantResponseSchema,
  ProposedActionSchema,
  RoomContextSnapshotSchema,
} from '../../src/assistant/schemas';
import { resolveSemanticMoveTarget } from '../../src/assistant/targetResolver';
import { simulateAssistantProposal } from '../../src/assistant/toolExecutor';
import { ASSISTANT_CONTRACT_VERSION } from '../../src/assistant/types';
import { ApplyAssistantBatchCommand } from '../../src/commands/assistantCommands';
import { DEFAULT_BEDROOM_PROJECT } from '../../src/domain/defaultBedroom';
import { cloneProjectDocument } from '../../src/domain/projectSchema';
import { DEFAULT_OPTIMIZATION_PREFERENCES } from '../../src/optimization/config';
import { analyzeRoomSpatial, buildSpatialRevisionKey } from '../../src/spatial/analyzeRoom';
import { useStudioStore } from '../../src/state/useStudioStore';

describe('v0.6.0 Conversational AI Assistant Engine', () => {
  beforeEach(() => {
    useStudioStore.getState().resetHistoryForTest();
  });

  it('validates shared golden contract fixtures and rejects invalid payloads', () => {
    expect(AssistantRequestSchema.safeParse(goldenFixtures.validRequest).success).toBe(true);
    expect(AssistantResponseSchema.safeParse(goldenFixtures.validResponse).success).toBe(true);

    // Regression: DEFAULT_BEDROOM_PROJECT contains curtains ('opening'), surface, wall, ceiling, floor
    const defaultCtx = buildRoomContextSnapshot({
      project: DEFAULT_BEDROOM_PROJECT,
      spatialReport: analyzeRoomSpatial(DEFAULT_BEDROOM_PROJECT),
      preferences: DEFAULT_OPTIMIZATION_PREFERENCES,
      lockedFurnitureIds: [],
    });
    expect(defaultCtx.furniture.some((f) => f.placementType === 'opening')).toBe(true);
    expect(RoomContextSnapshotSchema.safeParse(defaultCtx).success).toBe(true);

    for (const invalid of goldenFixtures.invalidRequests as Array<{
      name: string;
      payload: unknown;
    }>) {
      if (invalid.name === 'unknown_action_type' || invalid.name === 'non_finite_coordinate') {
        expect(ProposedActionSchema.safeParse(invalid.payload).success).toBe(false);
      } else {
        expect(AssistantRequestSchema.safeParse(invalid.payload).success).toBe(false);
      }
    }
  });

  it('resolves semantic targets (near_opening, against_wall, relative_translation) and rejects infeasible positions', () => {
    const project = cloneProjectDocument(DEFAULT_BEDROOM_PROJECT);
    const desk = project.furniture.find((f) => f.catalogId === 'study_desk')!;
    const win = project.openings.find((o) => o.kind === 'window')!;

    const nearWin = resolveSemanticMoveTarget({
      project,
      instance: desk,
      target: { kind: 'near_opening', openingId: win.id },
    });
    expect(nearWin.ok).toBe(true);
    expect(nearWin.position).toBeDefined();

    const againstEast = resolveSemanticMoveTarget({
      project,
      instance: desk,
      target: { kind: 'against_wall', wall: 'east', normalizedPosition: 0.5 },
    });
    expect(againstEast.ok).toBe(true);

    const outOfBounds = resolveSemanticMoveTarget({
      project,
      instance: desk,
      target: { kind: 'explicit_position', x: 22.0, z: 22.0 },
    });
    expect(outOfBounds.ok).toBe(false);
  });

  it('enforces furniture locks and parent-child support protection', () => {
    const project = cloneProjectDocument(DEFAULT_BEDROOM_PROJECT);
    const report = analyzeRoomSpatial(project);
    const ctx = buildRoomContextSnapshot({
      project,
      spatialReport: report,
      preferences: DEFAULT_OPTIMIZATION_PREFERENCES,
      lockedFurnitureIds: ['lamp-bedside-01'], // child on nightstand-south-01
    });

    const bedsideInCtx = ctx.furniture.find((f) => f.id === 'nightstand-south-01');
    expect(bedsideInCtx?.effectiveLocked).toBe(true);

    const sim = simulateAssistantProposal({
      proposal: {
        proposalId: 'prop-lock-test',
        requestId: 'req-lock-test',
        contractVersion: ASSISTANT_CONTRACT_VERSION,
        baseRevisionKey: ctx.baseRevisionKey,
        lockSignature: ctx.lockSignature,
        spatialConfigSignature: ctx.spatialConfigSignature,
        title: 'Move Locked Nightstand',
        summary: 'Attempt move',
        actions: [
          {
            type: 'move_furniture',
            furnitureId: 'nightstand-south-01',
            target: { kind: 'relative_translation', deltaX: 0.2, deltaZ: 0 },
          },
        ],
      },
      project,
      beforeReport: report,
      preferences: DEFAULT_OPTIMIZATION_PREFERENCES,
      lockedFurnitureIds: ['lamp-bedside-01'],
      appliedProposalIds: new Set(),
    });
    expect(sim.valid).toBe(false);
    expect(sim.error).toContain('locked');
  });

  it('executes ApplyAssistantBatchCommand atomically with exact Undo/Redo and stale/replay rejection', () => {
    const project = cloneProjectDocument(DEFAULT_BEDROOM_PROJECT);
    const report = analyzeRoomSpatial(project);
    const ctx = buildRoomContextSnapshot({
      project,
      spatialReport: report,
      preferences: DEFAULT_OPTIMIZATION_PREFERENCES,
      lockedFurnitureIds: [],
    });

    const proposal = {
      proposalId: 'prop-resize-01',
      requestId: 'req-resize-01',
      contractVersion: ASSISTANT_CONTRACT_VERSION,
      baseRevisionKey: ctx.baseRevisionKey,
      lockSignature: ctx.lockSignature,
      spatialConfigSignature: ctx.spatialConfigSignature,
      title: 'Resize Room Length to 5.0 m',
      summary: 'Expand length to 5.0 m',
      actions: [{ type: 'resize_room' as const, length: 5.0 }],
    };

    const applied = new Set<string>();
    const cmd = new ApplyAssistantBatchCommand({
      proposal,
      beforeReport: report,
      preferences: DEFAULT_OPTIMIZATION_PREFERENCES,
      lockedFurnitureIds: [],
      appliedProposalIds: applied,
    });

    const execRes = cmd.execute(project);
    expect(execRes.error).toBeUndefined();
    expect(execRes.ok).toBe(true);
    expect(execRes.nextProject.dimensions.length).toBe(5.0);

    const undoRes = cmd.undo(execRes.nextProject);
    expect(undoRes.ok).toBe(true);
    expect(undoRes.nextProject.dimensions.length).toBe(project.dimensions.length);
    expect(buildSpatialRevisionKey(undoRes.nextProject)).toBe(ctx.baseRevisionKey);

    // Duplicate proposal ID rejected
    applied.add('prop-resize-01');
    const replaySim = simulateAssistantProposal({
      proposal,
      project,
      beforeReport: report,
      preferences: DEFAULT_OPTIMIZATION_PREFERENCES,
      lockedFurnitureIds: [],
      appliedProposalIds: applied,
    });
    expect(replaySim.valid).toBe(false);

    // Stale revision rejected
    const staleSim = simulateAssistantProposal({
      proposal: { ...proposal, proposalId: 'prop-resize-02' },
      project: execRes.nextProject,
      beforeReport: analyzeRoomSpatial(execRes.nextProject),
      preferences: DEFAULT_OPTIMIZATION_PREFERENCES,
      lockedFurnitureIds: [],
      appliedProposalIds: new Set(),
    });
    expect(staleSim.valid).toBe(false);
    expect(staleSim.stale).toBe(true);
  });

  it('supports deterministic browser-local offline workflows and capability limits', () => {
    const project = cloneProjectDocument(DEFAULT_BEDROOM_PROJECT);
    const report = analyzeRoomSpatial(project);
    const ctx = buildRoomContextSnapshot({
      project,
      spatialReport: report,
      preferences: DEFAULT_OPTIMIZATION_PREFERENCES,
      lockedFurnitureIds: [],
    });

    const explainResp = runBrowserOfflineAssistant({
      requestId: 'off-1',
      contractVersion: ASSISTANT_CONTRACT_VERSION,
      message: 'Explain the spatial problems in my room.',
      mode: 'offline-demo',
      history: [],
      roomContext: ctx,
    });
    expect(explainResp.modeUsed).toBe('offline-demo');
    expect(explainResp.citedMetrics.length).toBeGreaterThan(0);

    const optResp = runBrowserOfflineAssistant({
      requestId: 'off-2',
      contractVersion: ASSISTANT_CONTRACT_VERSION,
      message: 'Improve circulation without moving my bed.',
      mode: 'offline-demo',
      history: [],
      roomContext: ctx,
    });
    expect(optResp.proposals[0]?.actions[0]?.type).toBe('run_optimization');

    const unsupportedResp = runBrowserOfflineAssistant({
      requestId: 'off-3',
      contractVersion: ASSISTANT_CONTRACT_VERSION,
      message: 'Paint the walls chartreuse with gold trim.',
      mode: 'offline-demo',
      history: [],
      roomContext: ctx,
    });
    expect(unsupportedResp.proposals).toHaveLength(0);
    expect(unsupportedResp.assistantMessage).toContain('Offline Demo Mode');
  });
});
