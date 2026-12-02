# Verification Report — v0.6.0: Conversational AI Interior Design Agent

- **Date**: 2026-12-02
- **Branch**: `release/v0.6.0` (branched cleanly from accepted `main` `7da002c`, tag `v0.5.0`)
- **Toolchain**: Python `3.12.0`, FastAPI `0.115.6`, Pydantic `2.10.4`, Ruff `0.8.4`, Pytest `8.3.4`, Node.js `v26.13.1`, Vite `8.4.0`, React `19.3.1`, TypeScript `~5.9.3`, Vitest `5.1.2`, Playwright `1.65.1`

---

## 1. Mandatory Quality Gates (Latest Run After Final Edit)

| Layer | Check | Result | Scope |
| :--- | :--- | :--- | :--- |
| Backend | `ruff check app tests` | **Passed** | `0` lint issues across `app/` & `tests/` |
| Backend | `ruff format --check app tests` | **Passed** | `27` files formatted |
| Backend | `pytest -v --cov=app --cov-report=term-missing` | **Passed (`12 passed, 1 skipped`)** | `test_api_and_contracts.py` (4), `test_openrouter_provider.py` (5 passed, 1 opt-in `test_live_openrouter_smoke` skipped), `test_orchestrator_and_security.py` (3); **`86%` total coverage** |
| Frontend | `npm run typecheck` | **Passed** | `tsc --noEmit -p tsconfig.app.json` (`0` errors) |
| Frontend | `npm run lint` | **Passed** | `eslint .` (`0` errors, `0` warnings) |
| Frontend | `npm run test` | **Passed (`92/92`)** | `20` files including `assistantEngine.test.ts` (5) and all `19` `v0.1.0`–`v0.5.0` suites |
| Frontend | `npm run build` | **Passed** | `tsc -b && vite build` (`1.45s`) |

---

## 2. Targeted Browser & Visual Verification Policy

- **Targeted `v0.6.0` E2E (`tests/e2e/assistant-agent.spec.ts`)**: **Passed (`1 passed`, `2.6m`)** against production `vite preview` (`dist/`, port `4174`), verifying browser-local Offline Demo Mode, mocked Online AI mode, semantic window-adjacent placement, non-destructive `Preview` / `Cancel Preview` / `Confirm & Apply`, atomic `Undo` / `Redo`, persistence across `reload()`, stale proposal invalidation (`Stale (Room Changed)`), provider `503` error fallback, invalid move rejection (`Rejected by Validator`), AI-triggered Web Worker optimization (`Authorize & Run Optimizer`), `1280×720` / `1920×1080` / `2560×1440` responsive layouts, and clean Presentation Mode — capturing `22` screenshots in `evidence/v0.6.0/`.
- **Deferred Full Regression Policy**: Per the owner's simplified verification directive, after restoring `Saved locally` visibility (`hidden 2xl:inline`) in `TopToolbar.tsx`, re-running the full 8-spec Playwright regression suite (`v0.1.0`–`v0.6.0`) was intentionally deferred to **`v0.9.0 — Performance & Demo Engineering`**. (Earlier partial run on `task-2593` had passed `assistant-agent`, `room-architecture`, `visual-foundation` (2), and `interior-editor` future-schema test while failing on the `Saved locally` hidden-label regression fixed in `TopToolbar.tsx`.)

---

## 3. Measured Backend Request-Handling Latency (`TestClient`, `n = 20`)

- **Mocked Online Orchestration (`/api/v1/assistant/chat`, `MockLLMProvider`)**: `34.53 ms` average per request
- **Backend Offline Demo Router (`/api/v1/assistant/chat`, `mode: "offline-demo"`)**: `5.34 ms` average per request
- **Live OpenRouter Provider**: Not executed in routine verification (`test_live_openrouter_smoke` skipped without `RUN_LIVE_OPENROUTER_TESTS=1` and live `OPENROUTER_API_KEY`); provider latency is non-deterministic and external.

---

## 4. Visual Evidence Inventory (`evidence/v0.6.0/`)

| File | Scenario | Verification Basis |
| :--- | :--- | :--- |
| `01-default-clean-studio.png` | Clean default studio with `Assistant` toolbar button | Production build + SwiftShader |
| `02-assistant-workspace.png` | Integrated `Design Assistant` tab | Production build |
| `03-online-config-status.png` | Mocked `Backend Online` status & privacy notice gate | Mocked FastAPI `/api/v1/health` |
| `04-browser-local-offline-mode.png` | `Offline Demo Mode — deterministic predefined actions` | Browser-local (zero backend) |
| `05-suggested-prompts.png` | 4 clickable example prompt chips | Browser-local |
| `06-nl-spatial-explanation.png` | Grounded spatial explanation & metric cards | Browser-local (`src/spatial/`) |
| `07-structured-move-proposal.png` | Semantic move proposal card | Mocked Online AI |
| `08-semantic-window-placement.png` | Window-adjacent semantic placement (`near_opening`) | Mocked Online AI + `targetResolver.ts` |
| `09-invalid-proposal-rejection.png` | Out-of-bounds move `Rejected by Validator` | Browser-local (`src/geometry/bounds.ts`) |
| `10-locked-furniture-optimization.png` | `Optimize Circulation (Bed Locked)` proposal | Browser-local |
| `11-real-optimization-progress.png` | Live Web Worker `Optimizing Layout…` progress | Real `layoutOptimizer.worker.ts` |
| `12-ranked-optimization-candidates.png` | Real computed optimization result (`Computed 4 Option(s)`) | Real `layoutOptimizer.worker.ts` |
| `13-before-after-metrics.png` | Before/after Spatial Score & Walkable deltas | Real `src/spatial/` |
| `14-ai-proposal-preview.png` | Non-destructive `Previewing AI Proposal` banner | Production build |
| `15-confirmed-application.png` | Atomic `Confirm & Apply` (`Applied` badge + toast) | `ApplyAssistantBatchCommand` |
| `16-exact-undo-restoration.png` | Exact single-step `Undo` restoration | `CommandHistory` |
| `17-stale-proposal-rejection.png` | `Stale (Room Changed)` after room mutation | Reactive store revision guard |
| `18-provider-error-handling.png` | `503` error alert + `Switch to Offline Demo` | Mocked `503` |
| `19-responsive-1280x720.png` | Laptop `1280×720` responsive layout | Production build |
| `20-desktop-1920x1080.png` | Standard `1920×1080` layout | Production build |
| `21-qhd-2560x1440.png` | QHD `2560×1440` layout | Production build |
| `22-presentation-mode-clean.png` | Clean Presentation Mode hiding assistant UI | Production build |
