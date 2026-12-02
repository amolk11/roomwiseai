# ADR-002: Client-Side Web Worker Optimization Architecture (v0.5.0)

- **Status**: Accepted (`2026-12-01`)
- **Release Scope**: `v0.5.0 — Intelligent Layout Optimization and Multi-Objective Design Engine`
- **Deciders**: RoomWise AI Engineering Team

---

## 1. Context

`v0.5.0` introduces multi-objective constrained furniture arrangement optimization (`U = 0.30E + 0.25S + 0.20C + 0.10L + 0.15P`) over the spatial model established in `v0.4.0`. The original roadmap proposed introducing a Python 3.12 + FastAPI + NumPy/SciPy backend service in `v0.5.0`. However, `v0.4.0` already delivered a pure, framework-free TypeScript spatial intelligence engine (`frontend/src/spatial/`) whose hardened uncached latency is `0.58–3.69 ms` (`<= 0.10 ms` for non-BFS SAT + clearance checks).

We evaluated three architectural alternatives before implementing `v0.5.0`:

- **Option A**: Pure TypeScript optimization engine executing directly against `frontend/src/spatial/` inside a dedicated Vite module Web Worker.
- **Option B**: Python FastAPI optimization backend re-implementing OBB/SAT, collision policy, clearance zones, and 4-connected BFS geometry in Python/NumPy.
- **Option C**: Hybrid Python FastAPI optimizer paired with golden JSON parity fixtures and independent TypeScript frontend validation.

---

## 2. Decision Matrix

| Criterion | Option A (TS Web Worker) | Option B (Python FastAPI) | Option C (Hybrid + Parity) |
| :--- | :--- | :--- | :--- |
| **Mathematical Consistency** | Single authoritative geometry & constraint implementation (`src/spatial/`) | High drift risk across custom OBB, desk kneehole, and curtain rules | Requires strict cross-language golden parity CI |
| **Code Duplication** | Zero duplication | Duplicates ~3,200 LOC of TypeScript spatial math | Duplicates geometry & scoring rules in Python |
| **Deployment Complexity** | Single static Vite app; zero backend runtime required | Requires Python 3.12, venv, uvicorn, port & CORS setup | Dual-process deployment complexity |
| **Computational Speed** | `< 0.12 ms` Stage 1–4 proxy checks -> `1,200+` evals in `< 900 ms` | Fast batched grids, HTTP + JSON serialization overhead | Fast solver, HTTP round-trip & polling overhead |
| **Offline & Demo Reliability** | 100% offline-capable in browser | Fails when local backend daemon is stopped | Fails offline without TS fallback |
| **Future `v0.6.0` OpenRouter AI** | Clean separation: FastAPI in `v0.6.0` handles server-side API keys & NL tool calls without duplicating geometry | Couples LLM API server to spatial engine maintenance | High maintenance across 3 execution boundaries |

---

## 3. Decision

**Approve Option A: Pure TypeScript optimization engine executing inside a dedicated Vite Web Worker (`frontend/src/workers/layoutOptimizer.worker.ts`), with versioned JSON-compatible request/response contracts (`optimization/types.ts`).**

**Defer Python + FastAPI introduction to `v0.6.0`** (Conversational AI Interior Design Agent), where a server-side Python backend is genuinely required to keep OpenRouter API credentials strictly server-side and orchestrate structured NL intent → validated typed commands.

---

## 4. Consequences & Safeguards

1. **Zero Geometry Drift**: Optimization candidates are evaluated and pre-commit validated against the exact same `v0.4.0` SAT/OBB, policy matrix, and 4-connected BFS rules used by interactive editing.
2. **Thread Isolation & Cooperative Cancellation**: Heavy search loops run off the main Three.js rendering thread inside a module Web Worker with cooperative chunked yielding (`~16`-iteration slices) plus hard `worker.terminate()` fallback, and stale `requestId` / `revisionKey` rejection.
3. **Future Interoperability**: Request, preference, candidate, and diagnostic payloads are pure JSON-serializable contracts, preserving clean future extensibility if an external solver service is ever added.
