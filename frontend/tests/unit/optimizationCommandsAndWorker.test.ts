import { describe, expect, it } from 'vitest';
import { CommandHistory } from '../../src/commands/commandHistory';
import { ApplyOptimizedLayoutCommand } from '../../src/commands/optimizationCommands';
import { DEFAULT_BEDROOM_PROJECT } from '../../src/domain/defaultBedroom';
import { cloneProjectDocument } from '../../src/domain/projectSchema';
import {
  DEFAULT_OPTIMIZATION_CONFIG,
  DEFAULT_OPTIMIZATION_PREFERENCES,
} from '../../src/optimization/config';
import { executeStagedLayoutOptimization } from '../../src/optimization/stagedSearch';
import { OptimizationWorkerClient } from '../../src/services/optimizationWorkerClient';
import { buildSpatialRevisionKey } from '../../src/spatial/analyzeRoom';
import { DEFAULT_SPATIAL_CONFIG } from '../../src/spatial/config';

describe('ApplyOptimizedLayoutCommand & OptimizationWorkerClient', () => {
  it('applies valid optimization atomically, supports exact Undo/Redo, and rejects stale revisions', async () => {
    const doc = cloneProjectDocument(DEFAULT_BEDROOM_PROJECT);
    const rev = buildSpatialRevisionKey(doc, DEFAULT_SPATIAL_CONFIG);

    const optRes = await executeStagedLayoutOptimization({
      requestId: 'cmd-test',
      baseRevisionKey: rev,
      projectSnapshot: doc,
      spatialConfig: DEFAULT_SPATIAL_CONFIG,
      optimizationConfig: {
        ...DEFAULT_OPTIMIZATION_CONFIG,
        budget: {
          ...DEFAULT_OPTIMIZATION_CONFIG.budget,
          mode: 'deterministic-budget',
          maxEvaluations: 160,
          maxFullAnalyses: 12,
          seed: 999,
        },
      },
      preferences: DEFAULT_OPTIMIZATION_PREFERENCES,
      lockedFurnitureIds: [],
    });

    expect(optRes.recommendations.length).toBeGreaterThanOrEqual(1);
    const cand = optRes.recommendations[0]!;

    const history = new CommandHistory(100);
    const cmd = new ApplyOptimizedLayoutCommand({
      candidate: cand,
      expectedRevisionKey: rev,
      lockedFurnitureIds: [],
    });

    const execRes = history.execute(cmd, doc);
    expect(execRes.ok).toBe(true);
    expect(history.canUndo).toBe(true);

    // Undo restores exact original coordinates including surface children
    const undoRes = history.undo(execRes.nextProject);
    expect(undoRes.ok).toBe(true);
    expect(undoRes.nextProject.furniture).toEqual(doc.furniture);

    // Redo restores exact optimized layout
    const redoRes = history.redo(undoRes.nextProject);
    expect(redoRes.ok).toBe(true);
    expect(redoRes.nextProject.furniture).toEqual(execRes.nextProject.furniture);

    // Stale revision rejection preserves project and redo branch
    const modifiedDoc = cloneProjectDocument(doc);
    modifiedDoc.dimensions.width = 6.0;
    const staleCmd = new ApplyOptimizedLayoutCommand({
      candidate: cand,
      expectedRevisionKey: rev,
      lockedFurnitureIds: [],
    });
    const staleExec = history.execute(staleCmd, modifiedDoc);
    expect(staleExec.ok).toBe(false);
    expect(staleExec.error).toContain('stale');

    // Malformed candidate transforms (unknown ID, non-finite, locked tampering, Y tampering) are all rejected cleanly
    const unknownIdCand = structuredClone(cand);
    unknownIdCand.transforms['nonexistent-item'] = { position: [1, 0, 1], rotationY: 0 };
    expect(
      history.execute(
        new ApplyOptimizedLayoutCommand({
          candidate: unknownIdCand,
          expectedRevisionKey: rev,
          lockedFurnitureIds: [],
        }),
        doc,
      ).ok,
    ).toBe(false);

    const nanCand = structuredClone(cand);
    nanCand.transforms['bed-queen-01'] = { position: [Number.NaN, 0, 1.92], rotationY: 0 };
    expect(
      history.execute(
        new ApplyOptimizedLayoutCommand({
          candidate: nanCand,
          expectedRevisionKey: rev,
          lockedFurnitureIds: [],
        }),
        doc,
      ).ok,
    ).toBe(false);

    const lockTamperCand = structuredClone(cand);
    lockTamperCand.transforms['bed-queen-01'] = { position: [2.5, 0, 2.0], rotationY: 0 };
    expect(
      history.execute(
        new ApplyOptimizedLayoutCommand({
          candidate: lockTamperCand,
          expectedRevisionKey: rev,
          lockedFurnitureIds: ['bed-queen-01'],
        }),
        doc,
      ).ok,
    ).toBe(false);

    const elevTamperCand = structuredClone(cand);
    elevTamperCand.transforms['bed-queen-01'] = { position: [1.11, 0.5, 1.92], rotationY: Math.PI / 2 };
    expect(
      history.execute(
        new ApplyOptimizedLayoutCommand({
          candidate: elevTamperCand,
          expectedRevisionKey: rev,
          lockedFurnitureIds: [],
        }),
        doc,
      ).ok,
    ).toBe(false);
  });

  it('supports jsdom worker client lifecycle, progress callbacks, cancellation, and disposal', async () => {
    const client = new OptimizationWorkerClient();
    const doc = cloneProjectDocument(DEFAULT_BEDROOM_PROJECT);
    const rev = buildSpatialRevisionKey(doc, DEFAULT_SPATIAL_CONFIG);

    let progressSeen = 0;
    let cancelledCalled = false;

    const p = new Promise<void>((resolve) => {
      client.start(
        {
          requestId: 'w-cancel-1',
          baseRevisionKey: rev,
          projectSnapshot: doc,
          spatialConfig: DEFAULT_SPATIAL_CONFIG,
          optimizationConfig: {
            ...DEFAULT_OPTIMIZATION_CONFIG,
            budget: {
              ...DEFAULT_OPTIMIZATION_CONFIG.budget,
              mode: 'deterministic-budget',
              maxEvaluations: 500,
              progressIntervalMs: 0,
            },
          },
          preferences: DEFAULT_OPTIMIZATION_PREFERENCES,
          lockedFurnitureIds: [],
        },
        {
          onProgress: () => {
            progressSeen++;
            client.cancel('w-cancel-1');
          },
          onCompleted: () => resolve(),
          onCancelled: () => {
            cancelledCalled = true;
            resolve();
          },
          onError: () => resolve(),
        },
      );
    });

    await p;
    expect(progressSeen).toBeGreaterThanOrEqual(1);
    expect(cancelledCalled).toBe(true);
    client.dispose();
  });
});
