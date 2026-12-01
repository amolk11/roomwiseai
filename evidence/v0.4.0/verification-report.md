# Verification Report — v0.4.0: Spatial Intelligence, Collision Detection, Circulation & Ergonomics Engine

- **Date**: 2026-12-01
- **Branch**: `release/v0.4.0` → merged into `main` (`v0.4.0` release audit & verification)
- **Build Target**: Production `vite preview` (`dist/`, isolated Playwright port `4174` with `--strictPort` and `reuseExistingServer: false`)
- **Runtime Toolchain**: Node.js `v26.13.1`, npm `11.20.0`, Vite `8.4.0`, React `19.3.1`, Three.js `0.187.0`, Playwright `1.65.1`, Vitest `5.1.2`

---

## 1. Automated Quality Gates

| Check | Command | Result | Scope |
| :--- | :--- | :--- | :--- |
| TypeScript Strict Check | `npm run typecheck` | Passed | `tsc --noEmit -p tsconfig.app.json` (`0` errors) |
| ESLint | `npm run lint` | Passed | `eslint .` (`0` errors, `0` warnings) |
| Unit & Component Tests | `npm run test` | Passed (`76/76`) | `16` files: `sat.test.ts` (4), `collisionPolicy.test.ts` (3), `clearances.test.ts` (3), `circulationGrid.test.ts` (4), `ergonomics.test.ts` (2), `spatialIntegration.test.ts` (3), `wallFrame.test.ts` (4), `openings.test.ts` (5), `roomResize.test.ts` (3), `roomCutaway.test.ts` (10), `bounds.test.ts` (8), `commandHistory.test.ts` (5), `localPersistence.test.ts` (7), `projectSchema.test.ts` (3), `webxrSmokeCheck.test.ts` (3), `StudioShell.test.tsx` (9) (`5.35 s`) |
| Production Build | `npm run build` | Passed | `tsc -b && vite build` (`935 ms`) |
| Playwright E2E & Visual (Local) | `npx playwright test --reporter=list` | Passed (`6/6`) | `spatial-intelligence.spec.ts` (1/1, `20` screenshots in `evidence/v0.4.0/`), `room-architecture.spec.ts` (1/1), `interior-editor.spec.ts` (2/2), `visual-foundation.spec.ts` (2/2) — `14.8 m` total under headless SwiftShader; `0` console/page/HTTP `>=400` errors |

> **CI Scope Distinction**: Remote GitHub Actions CI (`.github/workflows/ci.yml`) runs `npm ci`, `npm run typecheck`, `npm run lint`, `npm run test`, and `npm run build` on `ubuntu-latest` (Node 22); Playwright visual E2E regression and Hardware Chrome D3D11 + CDP memory benchmarks ran locally against the production Vite preview build.

---

## 2. Computational Performance Hardening & CPU Benchmarks

After replacing nested `O(cells × obstacles)` scans and repeated `O(D × rows × cols)` path lookups with AABB-windowed obstacle rasterization, a single 4-connected component labeling pass, cached doorway throat seed extraction, and a single multi-source 4-connected BFS (with optional `computePaths: false`), uncached spatial latency (`height + 1e-4 m` cache bypass preserving X/Z floor geometry) dropped **`3.7×` to `25.8×`** across all scenarios:

### Full Room Spatial Analysis (`analyzeRoomSpatial`)

| Scenario | Floor & Cells (`0.10 m`) | Items / Doors | Before Opt Median (ms) | Hardened Median (ms) | Hardened p95 (ms) | Hardened Max (ms) |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| Repaired Default Bedroom (`4.8 × 4.2 m`) | `48 × 42` (`2,016` cells) | `16` / `1` | `3.068` | **`0.579`** | `2.448` | `3.021` |
| Expanded Multi-Door (`6.5 × 5.5 m`) | `65 × 55` (`3,575` cells) | `16` / `2` | `6.981` | **`0.628`** | `2.907` | `3.044` |
| Crowded 20-Item (`4.8 × 4.2 m`) | `48 × 42` (`2,016` cells) | `20` / `1` | `3.233` | **`0.646`** | `1.586` | `1.757` |
| Max Room (`12.0 × 12.0 m`) | `120 × 120` (`14,400` cells) | `16` / `2` | `24.281` | **`3.688`** | `5.795` | `8.124` |
| 50-Item Stress (`12.0 × 12.0 m`) | `120 × 120` (`14,400` cells) | `50` / `2` | `80.037` | **`3.107`** | `5.267` | `7.825` |

### Real-Time Pointer Drag Preview (`analyzeQuickDragPreview`)

| Scenario | Furniture Count | Samples | Median (ms) | p95 (ms) | Max (ms) |
| :--- | :---: | :---: | :---: | :---: | :---: |
| Default Bedroom (`accent_armchair` drag) | `16` | `60` | **`0.044`** | `0.066` | `0.467` |
| Max Room Stress (`50` items) | `50` | `60` | **`0.096`** | `0.174` | `0.415` |

> **Worker Execution Evaluation**: Because synchronous uncached analysis now completes in `0.58–3.69 ms` median (`<= 8.12 ms` max even at `12 × 12 m` / `50` items), running full analysis synchronously inside transactional edits preserves atomic validation parity without Web Worker clone/stale-revision race complexity. Background worker / backend execution is deferred to `v0.5.0` where iterative multi-candidate layout optimization performs hundreds to thousands of evaluations.

---

## 3. Hardware Chrome GPU & CDP Memory Audit (`D3D11 ANGLE`)

Measured in installed **Google Chrome** (`ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x000046A6) Direct3D11 vs_5_0 ps_5_0)`) at `1920 × 1080` (`dpr = 1`, `Balanced` profile) with DevTools Protocol `HeapProfiler.collectGarbage` instrumentation:

- **Cold Browser Load**: `2,883 ms` | **Warm Cached Reload**: `1,340 ms`

| Configuration | Orbit FPS | Draw Calls | Triangles | JS Heap (Pre-GC) | JS Heap (Post-GC) |
| :--- | :---: | :---: | :---: | :---: | :---: |
| Default Clean Studio (`4.8 × 4.2 m`) | `106 FPS` | `267` | `384,694` | `38.3 MB` | — |
| Analysis Overlays Active (`Grid + Doors + Paths`) | `121 FPS` | `343` | `387,812` | `51.3 MB` | — |
| Expanded `6.5 × 5.5 m` + East Door (`3,575` cells) | `120 FPS` | `311` | `389,938` | `55.1 MB` | — |
| Max `12.0 × 12.0 m` (`14,400` InstancedMesh cells) | `120 FPS` | `297` | `342,346` | `54.9 MB` | `38.1 MB` |
| Post `10×` Overlay Toggles + `12×` Undo/Redo + Reset `4.8 × 4.2 m` | — | — | — | `56.2 MB` | **`36.9 MB`** |

> **Memory Observation**: The ~`55–56 MB` pre-GC heap observed under stress drops to `36.9 MB` after V8 garbage collection (vs `38.1 MB` pre-stress post-GC baseline), demonstrating that heap spikes stem from transient typed arrays, cached report LRU turnover (`REPORT_CACHE_LIMIT = 24`), and bounded `CommandHistory(100)` snapshots rather than unbounded Three.js/listener retention in this benchmark.

---

## 4. Documented Limitations

- **Grid Quantization & Traversal Paths**: `0.10 m` cell discretization introduces `±0.05 m` edge quantization. Reconstructed paths are unweighted shortest grid paths under **four-connected orthogonal traversal** (preventing diagonal corner cutting), NOT exact continuous-space Euclidean paths.
- **Heuristic Design Metrics**: Physical feasibility (`physicallyFeasible`) relies on 2D OBB + Y-interval proxies (and verified sub-volumes for `study_desk`). Ergonomic sub-scores and thresholds are configurable design heuristics rather than structural/building codes; `Daylight Proximity Heuristic` models geometric proximity + glazing blockage rather than lux or physical illumination.

---

## 5. Visual Evidence Inventory (`evidence/v0.4.0/`)

| File | Verified Scenario |
| :--- | :--- |
| `01-default-clean-studio.png` | Clean repaired studio at `1920×1080` with zero unsolicited analytical overlay clutter |
| `02-analysis-workspace-overview.png` | `Analysis` workspace on repaired factory default (`wardrobe-north-01` at `X = 1.36 m`, `Physically Feasible`, `89/100`) |
| `03-ergonomic-scorecard.png` | Independent `Physical Clearance (100%)`, `Functional Access (82%)`, `Circulation Ratio (99%)`, and `Daylight Proximity Heuristic (51%)` |
| `04-collision-footprints-overlay.png` | Oriented collision footprints showing clean wardrobe-to-curtain air gap and rug layering allowance |
| `05-walkable-floor-grid.png` | Instanced `0.10 m` walkable floor grid across `48 × 42` (`2,016`) cells |
| `06-doorway-and-window-zones.png` | South doorway approach (`0.39 / 0.90 m`) and North window sill-clearing workstation check |
| `07-bed-wardrobe-desk-clearances.png` | Directional clearances across Queen Bed, Double Wardrobe, Study Desk, Chair, and Armchair |
| `08-circulation-paths-and-focus.png` | Four-connected orthogonal circulation path + focused doorway advisory highlighting `Bedside Table (South)` |
| `09-repaired-default-bedroom.png` | Preserved user-saved legacy `1.48 m` conflict across reload (`Physical Conflict Detected`) restored cleanly via `Restore Default Room` (`1.36 m`, `Physically Feasible`) |
| `10-invalid-drag-collision-feedback.png` | Live `0.04 ms` pointer drag preview displaying red collision outline and pill when arm-chair overlaps bed |
| `11-rotated-furniture-collision-rejected.png` | Rejected numeric overlap commit preserving committed furniture state cleanly |
| `12-blocked-doorway-scenario.png` | Obstructed doorway threshold across `South Bedroom Entry Door` triggering `DOOR_BLOCKED` and circulation drop |
| `13-corrected-doorway-circulation.png` | Restoring armchair position reopens doorway circulation cleanly |
| `14-window-obstruction-analysis.png` | Tall wardrobe placed across `North Daylight Window` flagging `WINDOW_PHYSICALLY_OBSTRUCTED` |
| `15-multi-door-connected-and-unreachable.png` | Expanded `6.5 × 5.5 m` Top-Down (`65 × 55` grid) showing connected South + East doorways (`100%` walkable, `90/100`) |
| `16-before-after-layout-improvement.png` | Expanded multi-door layout assessment (`Physically Feasible`, `90/100`) |
| `17-presentation-mode-clean.png` | Presentation Mode cleanly hiding all spatial analysis overlays, badges, and toolbars |
| `18-responsive-1280x720.png` | Laptop `1280×720` responsive layout with single-row top toolbar |
| `19-desktop-1920x1080.png` | Desktop `1920×1080` Analysis workspace layout |
| `20-qhd-2560x1440.png` | QHD `2560×1440` crisp analytical rendering |
