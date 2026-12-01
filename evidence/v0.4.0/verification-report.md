# Verification Report — v0.4.0: Spatial Intelligence, Collision Detection, Circulation & Ergonomics Engine

- **Date**: 2026-12-01
- **Branch**: `release/v0.4.0` (branched cleanly from accepted `main` `c82da6b7`, tag `v0.3.0`)
- **Build Target**: Production `vite preview` (`dist/`, isolated Playwright port `4174` with `--strictPort` and `reuseExistingServer: false`)
- **Runtime Toolchain**: Node.js `v26.13.1`, npm `11.20.0`, Vite `8.4.0`, React `19.3.1`, Three.js `0.187.0`, Playwright `1.65.1`, Vitest `5.1.2`

---

## 1. Automated Quality Gates

| Check | Command | Result | Scope |
| :--- | :--- | :--- | :--- |
| TypeScript Strict Check | `npm run typecheck` | Passed | `tsc --noEmit -p tsconfig.app.json` (0 errors) |
| ESLint | `npm run lint` | Passed | `eslint .` (0 errors, 0 warnings) |
| Unit & Component Tests | `npm run test` | Passed (76/76) | 16 files: `sat.test.ts` (4), `collisionPolicy.test.ts` (3), `clearances.test.ts` (3), `circulationGrid.test.ts` (4), `ergonomics.test.ts` (2), `spatialIntegration.test.ts` (3), `wallFrame.test.ts` (4), `openings.test.ts` (5), `roomResize.test.ts` (3), `roomCutaway.test.ts` (10), `bounds.test.ts` (8), `commandHistory.test.ts` (5), `localPersistence.test.ts` (7), `projectSchema.test.ts` (3), `webxrSmokeCheck.test.ts` (3), `StudioShell.test.tsx` (9) |
| Production Build | `npm run build` | Passed | `tsc -b && vite build` (`1.45 s`) |
| Playwright E2E & Visual (Local) | `npx playwright test --reporter=list` | Passed (6/6) | `spatial-intelligence.spec.ts` (1/1, 20 screenshots in `evidence/v0.4.0/`), `room-architecture.spec.ts` (1/1), `interior-editor.spec.ts` (2/2), `visual-foundation.spec.ts` (2/2) — `16.8 m` total under headless software SwiftShader |

> **Scope Distinction**: Remote GitHub Actions CI (`ci.yml`) runs `npm ci`, `typecheck`, `lint`, `test`, and `build` cleanly in Node 22; Playwright E2E browser runs and hardware Chrome GPU benchmarks were executed locally against the production Vite preview build.

---

## 2. Computational Performance Benchmarks (Pure TypeScript Engine)

Measured across uncached iterations (`height + 1e-4 m` revision-key cache bypass preserving identical X/Z floor geometry) via Vite SSR module execution (`Node.js v26.13.1`):

### Full Room Spatial Analysis (`analyzeRoomSpatial`)

| Scenario | Floor & Cells (`0.10 m`) | Items / Doors | Median (ms) | p95 (ms) | Max (ms) |
| :--- | :--- | :---: | :---: | :---: | :---: |
| Default Bedroom (`4.8 × 4.2 m`) | `48 × 42` (`2,016` cells) | `16` / `1` | `3.068` | `8.034` | `9.250` |
| Expanded Multi-Door (`6.5 × 5.5 m`) | `65 × 55` (`3,575` cells) | `16` / `2` | `6.981` | `10.362` | `12.222` |
| Crowded 20-Item (`4.8 × 4.2 m`) | `48 × 42` (`2,016` cells) | `20` / `1` | `3.233` | `4.644` | `5.119` |
| Max Room (`12.0 × 12.0 m`) | `120 × 120` (`14,400` cells) | `16` / `2` | `24.281` | `41.607` | `45.571` |
| 50-Item Stress (`12.0 × 12.0 m`) | `120 × 120` (`14,400` cells) | `50` / `2` | `80.037` | `86.223` | `86.976` |

### Real-Time Pointer Drag Preview (`analyzeQuickDragPreview`)

| Scenario | Furniture Count | Samples | Median (ms) | p95 (ms) | Max (ms) |
| :--- | :---: | :---: | :---: | :---: | :---: |
| Default Bedroom (`accent_armchair` drag) | `16` | `60` | `0.090` | `0.576` | `1.338` |
| Max Room Stress (`50` items) | `50` | `60` | `0.184` | `0.393` | `0.919` |

---

## 3. Hardware Chrome GPU Benchmarks (`D3D11 ANGLE`)

Measured in installed **Google Chrome** (`ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x000046A6) Direct3D11 vs_5_0 ps_5_0)`) at `1920 × 1080` (`dpr = 1`, `Balanced` profile) against production `vite preview`:

- **Cold Browser Load**: `3,277 ms`
- **Warm Cached Reload**: `1,238 ms`

| Configuration | Orbit FPS | Draw Calls | Triangles | JS Heap |
| :--- | :---: | :---: | :---: | :---: |
| Default Clean Studio (`4.8 × 4.2 m`) | `122 FPS` | `267` | `384,694` | `38.6 MB` |
| Analysis + Walkable Grid + Doors + Paths Active | `120 FPS` | `343` | `387,612` | `47.2 MB` |
| Expanded `6.5 × 5.5 m` + East Door (`3,575` cells) | `120 FPS` | `311` | `389,826` | `50.1 MB` |
| Max `12.0 × 12.0 m` (`14,400` cells rendered via InstancedMesh) | `120 FPS` | `298` | `342,252` | `53.7 MB` |
| Post `12×` Undo/Redo Stress Cycles | — | — | — | `66.6 MB` |

---

## 4. Visual Evidence Inventory (`evidence/v0.4.0/`)

| File | Verified Scenario |
| :--- | :--- |
| `01-default-clean-studio.png` | Default clean studio at `1920×1080` with zero unsolicited spatial overlay clutter and toolbar `Analyze` badge |
| `02-analysis-workspace-overview.png` | `Analysis` left sidebar tab open showing heuristic score card, circulation summary, layer toggles, and findings |
| `03-ergonomic-scorecard.png` | Ergonomic scorecard separating `Physical Conflict Detected` (`81/100`) from `Physical Clearance`, `Functional Access`, `Circulation Ratio`, and `Daylight Proximity Heuristic` |
| `04-collision-footprints-overlay.png` | Ground collision footprint overlay highlighting genuine `Window Curtains (Left)` ↔ `Double Wardrobe` overlap |
| `05-walkable-floor-grid.png` | Instanced `0.10 m` floor grid showing occupied footprints, free-but-unreachable edges, and BFS walkable regions |
| `06-doorway-and-window-zones.png` | Doorway approach zones (`South Bedroom Entry Door`) alongside `North Daylight Window` access vs. sill-clearing study desk |
| `07-bed-wardrobe-desk-clearances.png` | Directional bed side/egress, wardrobe door swing, desk workstation legroom, and reading armchair clearance zones |
| `08-circulation-paths-and-focus.png` | BFS circulation paths plus focused violation highlighting and camera focus on the wardrobe/curtain conflict |
| `09-repaired-default-bedroom.png` | Legacy overlap repaired by moving `Double Wardrobe` to `X = 1.36 m`, restoring `Physically Feasible` (`89/100`) |
| `10-invalid-drag-collision-feedback.png` | Live `0.09 ms` pointer drag preview showing red collision outline and pill when `Reading Armchair` intrudes on `Queen Bed` |
| `11-rotated-furniture-collision-rejected.png` | Numeric inspector overlap commit rejected cleanly with error feedback while committed furniture transform remains intact |
| `12-blocked-doorway-scenario.png` | `Reading Armchair` positioned across South doorway threshold triggering obstructed doorway status and drop in walkable connectivity |
| `13-corrected-doorway-circulation.png` | Moving `Reading Armchair` clear to `[4.00, 0.90]` restores open doorway approach and walkable circulation ratio |
| `14-window-obstruction-analysis.png` | `Double Wardrobe` placed directly across `North Daylight Window` triggers explicit window daylight glazing blockage warning |
| `15-multi-door-connected-and-unreachable.png` | Expanded `6.5 × 5.5 m` room with second East door verifying multi-door BFS connectivity and isolated pocket detection |
| `16-before-after-layout-improvement.png` | Quantitative score & feasibility comparison before/after resolving conflict and doorway obstructions |
| `17-presentation-mode-clean.png` | Fullscreen Presentation Mode stripping all spatial analysis overlays, badges, and workspace chrome |
| `18-responsive-1280x720.png` | Laptop `1280×720` layout keeping single-row top toolbar cleanly aligned without overlap |
| `19-desktop-1920x1080.png` | Desktop `1920×1080` Analysis workspace layout |
| `20-qhd-2560x1440.png` | QHD `2560×1440` layout scaling cleanly with sharp spatial overlays |
