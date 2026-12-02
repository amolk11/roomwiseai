# Verification Report — v0.5.0: Intelligent Layout Optimization and Multi-Objective Design Engine

- **Date**: 2026-12-02
- **Branch**: `release/v0.5.0` (branched cleanly from accepted `main` `da5f7b8`, tag `v0.4.0`)
- **Build Target**: Production `vite preview` (`dist/`, isolated Playwright port `4174` with `--strictPort` and `reuseExistingServer: false`)
- **Runtime Toolchain**: Node.js `v26.13.1`, npm `11.20.0`, Vite `8.4.0`, React `19.3.1`, Three.js `0.187.0`, Playwright `1.65.1`, Vitest `5.1.2`

---

## 1. Automated Quality Gates

| Check | Command | Result | Scope |
| :--- | :--- | :--- | :--- |
| TypeScript Strict Check | `npm run typecheck` | Passed | `tsc --noEmit -p tsconfig.app.json` (`0` errors) |
| ESLint | `npm run lint` | Passed | `eslint .` (`0` errors, `0` warnings) |
| Unit & Component Tests | `npm run test` | Passed (`87/87`) | `19` files including `optimizationUtility.test.ts` (4), `optimizationConstraintsAndSearch.test.ts` (4), `optimizationCommandsAndWorker.test.ts` (2), `StudioShell.test.tsx` (10), and all `15` `v0.1.0`–`v0.4.0` suites |
| Production Build | `npm run build` | Passed | `tsc -b && vite build` (`992 ms`), including bundled module worker `layoutOptimizer.worker` (`186.41 kB`) |
| Playwright E2E & Visual (Local) | `npx playwright test --reporter=list` | Passed (`7/7`) | `layout-optimization.spec.ts` (1/1, `22` captures in `evidence/v0.5.0/`), `spatial-intelligence.spec.ts` (1/1), `room-architecture.spec.ts` (1/1), `interior-editor.spec.ts` (2/2), `visual-foundation.spec.ts` (2/2) — `19.3 m` total under headless SwiftShader |

> **CI Scope Distinction**: Remote GitHub Actions CI (`.github/workflows/ci.yml`) runs `npm ci`, `npm run typecheck`, `npm run lint`, `npm run test`, and `npm run build` on `ubuntu-latest` (Node 22); Playwright visual E2E and D3D11 Hardware Chrome Web Worker profiling ran locally against the production preview build.

---

## 2. Deterministic 10-Scenario Optimization Benchmark (`seed = 20260501`, `maxEvaluations = 400`, `maxFullAnalyses = 24`)

Measured in `deterministic-budget` mode using Vite SSR module execution (`Node.js v26.13.1`):

| Scenario | Outcome Status | Generated | Stage 2 / 3 Rejected | Full Eval | Returned | Runtime (ms) | Best ΔU | Best ΔErg | Best ΔCirc | Min RMSD |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| 1. Repaired Default Bedroom | `COMPLETED_WITH_IMPROVEMENTS` | `400` | `181` / `7` | `24` | `4` | `97` | `+0.0073` | `+0.0734` | `-0.0237` | `0.270 m` |
| 2. Expanded Bedroom (`6.5 × 5.5 m`) | `COMPLETED_WITH_IMPROVEMENTS` | `399` | `128` / `5` | `24` | `4` | `62` | `+0.0193` | `+0.0812` | `-0.0012` | `0.141 m` |
| 3. Crowded `20`-Item Room | `COMPLETED_WITH_IMPROVEMENTS` | `400` | `244` / `13` | `24` | `4` | `82` | `+0.0264` | `+0.1939` | `+0.1179` | `1.020 m` |
| 4. Maximum `12 × 12 m` Room | `COMPLETED_WITH_IMPROVEMENTS` | `400` | `72` / `5` | `24` | `4` | `101` | `+0.0075` | `+0.0812` | `-0.0015` | `0.141 m` |
| 5. Maximum `12 × 12 m` (`50` Items) | `COMPLETED_WITH_IMPROVEMENTS` | `400` | `194` / `3` | `24` | `4` | `297` | `+0.0043` | `+0.4832` | `+0.0147` | `0.084 m` |
| 6. Multiple Locked Furniture | `COMPLETED_WITH_IMPROVEMENTS` | `395` | `120` / `11` | `24` | `4` | `44` | `+0.0164` | `+0.0734` | `0.0000` | `0.208 m` |
| 7. Provably Conflicting Locks | `PROVEN_CONSTRAINT_CONFLICT` | `0` | `0` / `0` | `0` | `0` | `0` | — | — | — | — |
| 8. Multiple Connected Entrances | `COMPLETED_WITH_IMPROVEMENTS` | `400` | `121` / `15` | `24` | `4` | `64` | `+0.0165` | `+0.0723` | `-0.0012` | `0.141 m` |
| 9. Poor-Quality Overlapping Legacy | `COMPLETED_WITH_IMPROVEMENTS` | `400` | `180` / `15` | `24` | `4` | `44` | **`+0.1540`** | `+0.1535` | **`+0.6942`** | `1.533 m` |
| 10. All Locked Feasible Baseline | `NO_IMPROVEMENT_FOUND` | `0` | `0` / `0` | `0` | `0` | `0` | — | — | — | — |

---

## 3. Hardware Chrome Web Worker, Frame-Time & Cancellation Audit (`D3D11 ANGLE`)

Measured in installed **Google Chrome** (`1920 × 1080`, `Balanced` profile) running interactive `1,200`-evaluation Web Worker optimization (`layoutOptimizer.worker`):

- **Interactive Worker Run**: `909 ms` total wall time
- **Main-Thread Frame-Time Distribution (`86` `requestAnimationFrame` samples during search)**: Median `10.0 ms`, p95 `19.2 ms`, Max `29.0 ms` (`5/86` frames `> 16.7 ms`, `87 FPS` instantaneous)
- **End-to-End Cancellation Latency (`8` repeated trials with synchronous `worker.terminate()`)**: Median **`0.4 ms`**, p95 **`0.5 ms`**, Max **`0.5 ms`**
- **CDP `HeapProfiler.collectGarbage` Live Heap**: `33.2 MB` before optimization -> `34.9 MB` post-GC after `8×` worker start/terminate cycles (bounded resource behavior across tested cycles)

---

## 4. Documented Limitations

- Heuristic multi-start greedy + seeded simulated annealing returns the best validated feasible candidates discovered within configured budgets (`1,200` evaluations / `1,500 ms`); it does not guarantee global mathematical optimality.
- Interactive time-budget mode may terminate at slightly varying wall-clock deadlines across hardware; use `deterministic-budget` mode for bit-reproducible academic demonstrations.

---

## 5. Visual Evidence Inventory (`evidence/v0.5.0/`)

| File | Verified Scenario |
| :--- | :--- |
| `01-default-clean-studio.png` | Clean repaired default studio with `Optimize` toolbar button |
| `02-poor-quality-starting-layout.png` | Deterministic poor-quality starting layout (wardrobe-curtain overlap + blocked doorway) |
| `03-initial-spatial-analysis.png` | Initial `Physical Conflict Detected` spatial assessment |
| `04-optimization-workspace.png` | Dedicated `Optimize` sidebar tab workspace |
| `05-preference-presets.png` | Preference preset selection (`Clear Circulation Priority`) |
| `06-locked-furniture-selection.png` | Locked `Queen Bed` and `Study Desk` checkboxes & active locks |
| `07-custom-objective-weights.png` | Custom weight sliders with normalized effective weight percentages |
| `08-optimization-progress.png` | Live Web Worker optimization progress bar & `Cancel Search` control |
| `09-ranked-candidate-alternatives.png` | Ranked `Option #1`–`#4` cards with trade-off badges & deltas |
| `10-baseline-comparison.png` | Current baseline utility & sub-score comparison card |
| `11-candidate-preview.png` | Non-destructive `Previewing Option #1` banner & repaired layout (`U: 56% -> 82%`, `Score: 52 -> 92`) |
| `12-alternative-candidate-preview.png` | Alternative candidate preview comparison |
| `13-before-after-metric-comparison.png` | Before/after objective deltas (`Erg +10%`, `Circ +69%`, `Score +40`) |
| `14-improved-circulation-visualization.png` | Updated `Walkable Floor Grid` & `100%` doorway-reachable floor post-apply |
| `15-applied-optimized-layout.png` | Committed atomic `Apply Optimization Option #1` with toast & single Undo state |
| `16-exact-undo-restoration.png` | Exact single-step Undo restoring pre-optimization furniture transforms cleanly |
| `17-no-improvement-result.png` | Honest `NO_IMPROVEMENT_FOUND` response when all floor furniture is locked |
| `18-constraint-conflict-result.png` | Instant `PROVEN_CONSTRAINT_CONFLICT` diagnostic when locking conflicting wardrobe |
| `19-presentation-mode-clean.png` | Clean Presentation Mode hiding optimization UI and preview banners |
| `20-responsive-1280x720.png` | Laptop `1280×720` responsive layout with single-row top toolbar |
| `21-desktop-1920x1080.png` | Standard `1920×1080` layout |
| `22-qhd-2560x1440.png` | QHD `2560×1440` layout |
