/// <reference lib="webworker" />

import { executeStagedLayoutOptimization } from '../optimization/stagedSearch';
import type {
  OptimizerWorkerInMessage,
  OptimizerWorkerOutMessage,
} from '../optimization/types';

const cancelledIds = new Set<string>();
let currentRequestId: string | null = null;

function post(msg: OptimizerWorkerOutMessage) {
  self.postMessage(msg);
}

self.onmessage = async (event: MessageEvent<OptimizerWorkerInMessage>) => {
  const data = event.data;
  if (!data) return;

  if (data.type === 'CANCEL') {
    cancelledIds.add(data.requestId);
    if (currentRequestId === data.requestId) {
      post({ type: 'CANCELLED', requestId: data.requestId });
    }
    return;
  }

  if (data.type === 'START') {
    const req = data.payload;
    currentRequestId = req.requestId;
    cancelledIds.delete(req.requestId);

    try {
      const result = await executeStagedLayoutOptimization(req, {
        isCancelled: () =>
          cancelledIds.has(req.requestId) || currentRequestId !== req.requestId,
        onProgress: (progress) => {
          if (!cancelledIds.has(req.requestId) && currentRequestId === req.requestId) {
            post({ type: 'PROGRESS', payload: progress });
          }
        },
        yieldCooperative: () => new Promise<void>((resolve) => setTimeout(resolve, 0)),
      });

      if (cancelledIds.has(req.requestId) || result.status === 'CANCELLED') {
        post({
          type: 'CANCELLED',
          requestId: req.requestId,
          diagnostics: result.diagnostics,
        });
      } else {
        post({ type: 'COMPLETED', payload: result });
      }
    } catch (err) {
      post({
        type: 'ERROR',
        requestId: req.requestId,
        error: err instanceof Error ? err.message : 'Unexpected optimization worker error.',
      });
    } finally {
      if (currentRequestId === req.requestId) {
        currentRequestId = null;
      }
      cancelledIds.delete(req.requestId);
    }
  }
};
