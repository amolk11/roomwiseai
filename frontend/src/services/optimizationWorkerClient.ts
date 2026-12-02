import { executeStagedLayoutOptimization } from '../optimization/stagedSearch';
import type {
  OptimizationProgress,
  OptimizationRequest,
  OptimizationResult,
  OptimizerWorkerInMessage,
  OptimizerWorkerOutMessage,
} from '../optimization/types';

export interface OptimizationClientCallbacks {
  onProgress: (progress: OptimizationProgress) => void;
  onCompleted: (result: OptimizationResult) => void;
  onCancelled: (requestId: string) => void;
  onError: (requestId: string, error: string) => void;
}

/**
 * Manages the dedicated Vite Web Worker lifecycle for off-thread layout optimization,
 * enforcing single-flight request tracking, stale-response rejection, cooperative +
 * hard-termination cancellation, and clean jsdom fallback for unit tests.
 */
export class OptimizationWorkerClient {
  private worker: Worker | null = null;
  private activeRequestId: string | null = null;
  private activeRevisionKey: string | null = null;
  private fallbackCancelledIds = new Set<string>();
  private terminateTimer: ReturnType<typeof setTimeout> | null = null;

  start(request: OptimizationRequest, callbacks: OptimizationClientCallbacks): void {
    // Cancel any existing overlapping run first cleanly
    if (this.activeRequestId) {
      this.cancel(this.activeRequestId);
    }

    this.activeRequestId = request.requestId;
    this.activeRevisionKey = request.baseRevisionKey;

    if (typeof Worker === 'undefined') {
      // Test environment fallback (jsdom) without native Web Worker
      void executeStagedLayoutOptimization(request, {
        isCancelled: () =>
          this.fallbackCancelledIds.has(request.requestId) ||
          this.activeRequestId !== request.requestId,
        onProgress: (p) => {
          if (this.activeRequestId === request.requestId) callbacks.onProgress(p);
        },
        yieldCooperative: () => new Promise<void>((resolve) => setTimeout(resolve, 0)),
      })
        .then((res) => {
          if (this.fallbackCancelledIds.has(request.requestId)) {
            this.fallbackCancelledIds.delete(request.requestId);
            if (this.activeRequestId === request.requestId) {
              this.activeRequestId = null;
            }
            callbacks.onCancelled(request.requestId);
            return;
          }
          if (this.activeRequestId !== request.requestId) return;
          this.activeRequestId = null;
          if (res.status === 'CANCELLED') {
            callbacks.onCancelled(request.requestId);
          } else {
            callbacks.onCompleted(res);
          }
        })
        .catch((err) => {
          if (this.activeRequestId !== request.requestId) return;
          this.activeRequestId = null;
          callbacks.onError(
            request.requestId,
            err instanceof Error ? err.message : 'Optimization execution failed.',
          );
        });
      return;
    }

    const worker = this.ensureWorker(callbacks);
    const msg: OptimizerWorkerInMessage = { type: 'START', payload: request };
    worker.postMessage(msg);
  }

  cancel(requestId?: string): void {
    const targetId = requestId ?? this.activeRequestId;
    if (!targetId) return;
    this.fallbackCancelledIds.add(targetId);

    if (this.activeRequestId === targetId) {
      this.activeRequestId = null;
    }

    if (this.worker) {
      const msg: OptimizerWorkerInMessage = { type: 'CANCEL', requestId: targetId };
      this.worker.postMessage(msg);
      if (this.terminateTimer) clearTimeout(this.terminateTimer);
      // Force worker termination & clean recreation if cooperative yield stalls beyond 40 ms
      this.terminateTimer = setTimeout(() => {
        this.terminateTimer = null;
        this.disposeWorker();
      }, 40);
    }
  }

  invalidateRevision(newRevisionKey: string): void {
    if (this.activeRequestId && this.activeRevisionKey !== newRevisionKey) {
      this.cancel(this.activeRequestId);
    }
  }

  dispose(): void {
    if (this.terminateTimer) {
      clearTimeout(this.terminateTimer);
      this.terminateTimer = null;
    }
    this.activeRequestId = null;
    this.activeRevisionKey = null;
    this.disposeWorker();
  }

  private disposeWorker(): void {
    if (this.worker) {
      this.worker.onmessage = null;
      this.worker.onerror = null;
      this.worker.terminate();
      this.worker = null;
    }
  }

  private ensureWorker(callbacks: OptimizationClientCallbacks): Worker {
    if (!this.worker) {
      this.worker = new Worker(
        new URL('../workers/layoutOptimizer.worker.ts', import.meta.url),
        { type: 'module' },
      );
    }

    this.worker.onmessage = (event: MessageEvent<OptimizerWorkerOutMessage>) => {
      const msg = event.data;
      if (!msg) return;

      if (msg.type === 'CANCELLED') {
        if (this.terminateTimer) {
          clearTimeout(this.terminateTimer);
          this.terminateTimer = null;
        }
        if (this.activeRequestId === msg.requestId) {
          this.activeRequestId = null;
        }
        callbacks.onCancelled(msg.requestId);
        return;
      }

      if (msg.type === 'PROGRESS') {
        if (msg.payload.requestId !== this.activeRequestId) return;
        callbacks.onProgress(msg.payload);
        return;
      }

      if (msg.type === 'COMPLETED') {
        if (msg.payload.requestId !== this.activeRequestId) return;
        this.activeRequestId = null;
        callbacks.onCompleted(msg.payload);
        return;
      }

      if (msg.type === 'ERROR') {
        if (msg.requestId !== this.activeRequestId) return;
        this.activeRequestId = null;
        callbacks.onError(msg.requestId, msg.error);
      }
    };

    this.worker.onerror = (err) => {
      const failedId = this.activeRequestId ?? 'unknown';
      this.activeRequestId = null;
      this.disposeWorker();
      callbacks.onError(failedId, err.message || 'Optimization worker crashed.');
    };

    return this.worker;
  }
}
