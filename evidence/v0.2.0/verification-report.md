# Verification Report — v0.2.0: Interactive Interior Editor

- **Date**: 2026-12-01
- **Branch**: `release/v0.2.0` (branched from `main` `fe4f5bd`, tag `v0.1.0`)
- **Build Target**: Production `vite preview` (`dist/`)
- **Runtime Toolchain**: Node.js `v26.13.1`, npm `11.20.0`, Vite `8.4.0`, React `19.3.1`, Three.js `0.187.0`

---

## 1. Automated Quality Gates

| Check | Command | Result | Scope |
| :--- | :--- | :--- | :--- |
| TypeScript Strict Check | `npm run typecheck` | Passed | `tsc --noEmit -p tsconfig.app.json` (0 errors) |
| ESLint | `npm run lint` | Passed | `eslint .` (0 errors, 0 warnings) |
| Unit & Component Tests | `npm run test` | Passed (38/38) | 7 files: `bounds.test.ts` (8), `commandHistory.test.ts` (4), `localPersistence.test.ts` (5), `projectSchema.test.ts` (3), `roomCutaway.test.ts` (8), `webxrSmokeCheck.test.ts` (3), `StudioShell.test.tsx` (7) |
| Production Build | `npm run build` | Passed | `tsc -b && vite build` (1.64 s) |
| Playwright E2E & Visual | `npm run test:e2e` | Passed (4/4) | `interior-editor.spec.ts` (2/2, 20 captures, immediate-reload flush + future-schema lock) + `visual-foundation.spec.ts` (2/2 regression check); 0 console errors, 0 page errors, 0 HTTP >=400 errors |

---

## 2. Performance Measurements (`v0.2.0` vs `v0.1.0` Hardware GPU Baseline)

> Headless Playwright E2E runs under software **SwiftShader** (`1–2 FPS`, load `10,839 ms` on baseline check), whereas real GPU desktop performance was measured in installed **Google Chrome** using Direct3D 11 ANGLE (`Intel(R) Iris(R) Xe Graphics (0x000046A6) D3D11 vs_5_0 ps_5_0`) at `1920 × 1080` (`dpr = 1`) against production `vite preview`.

### Baseline Profile Comparison (`v0.1.0` `fe4f5bd` vs `v0.2.0`)

| Metric | `v0.1.0` Baseline | `v0.2.0` Release | Notes |
| :--- | :---: | :---: | :--- |
| Bundled Local Asset Payload | `10.82 MB` (21 files) | `11.30 MB` (34 files) | Added 13 rendered `320×240` catalog PNG thumbnails (`487.4 KB`) |
| Initial Scene Load (`loadMs`) | `5,503 ms` | `3,324 ms` | Warm browser cache in headless Chrome D3D11 |
| `Performance` Static / Orbit FPS | `117 / 110 FPS` | `120 / 107 FPS` | `240–266` draw calls, `373,536–385,824` triangles |
| `Balanced` Static / Orbit FPS | `120 / 81 FPS` | `120 / 120 FPS` | `241–267` draw calls, `373,538–385,826` triangles |
| `High Quality` Static / Orbit FPS | `92 / 59 FPS` | `94 / 90 FPS` | `242–267` draw calls, `373,634–385,826` triangles |

### Interactive Editor Operation Benchmarks (`Balanced`, Chrome D3D11, `1920×1080`)

| Operation | Measured Frame Rate | Interaction Latency | Draw Calls / Triangles After Op |
| :--- | :---: | :---: | :---: |
| Add Furniture (`Add to Room`) | `113 FPS` | `180 ms` | `272` draw calls / `403,754` tris |
| Move Gizmo Pointer Drag | `100 FPS` | Live 60+ Hz drag | `195` draw calls / `317,346` tris |
| Rotate Gizmo Pointer Drag | `108 FPS` | Live 60+ Hz drag | `193` draw calls / `317,968` tris |
| Duplicate Selected Floor Item | `108 FPS` | `156 ms` | `197` draw calls / `335,800` tris |
| Undo (`CommandHistory`) | `120 FPS` (steady) | `109 ms` | — |
| Redo (`CommandHistory`) | `120 FPS` (steady) | `103 ms` | — |
| Delete Selected Floor Item | `120 FPS` | `97 ms` | `190` draw calls / `317,232` tris |

---

## 3. Visual & Interactive Evidence Inventory (`evidence/v0.2.0/`)

| File | Verified Scenario |
| :--- | :--- |
| `01-default-loaded-room.png` | Default `Modern Oak Bedroom` (`16` objects) at `1920×1080` |
| `02-catalog-browsing-thumbnails.png` | Tabbed `Catalog` displaying all `13` rendered `320×240` `.png` studio previews (`naturalWidth > 0`) |
| `03-catalog-search-filter.png` | `Seating` category chip + `"Armchair"` search query filtering live |
| `04-before-add-furniture.png` | Baseline floor state immediately prior to adding from catalog |
| `05-after-add-furniture.png` | `Lounge Reading Armchair 2` spawned within room bounds, auto-selected, and `Saved locally` active |
| `06-selected-move-gizmo.png` | Focused item in `Move` mode (`W`) showing floor-plane pad + cardinal direction arrows |
| `07-after-gizmo-drag-move.png` | Post-pointer-drag `Move` state (`X/Z` updated cleanly with snapped increments & contact shadows) |
| `08-selected-rotate-gizmo.png` | `Rotate` mode (`E`) compass ring & handle after pointer-drag rotation |
| `09-inspector-numeric-edit.png` | Committed numeric `X (3.20 m)`, `Z (2.30 m)`, and `Yaw (90°)` fields in Object Inspector |
| `10-invalid-boundary-validation.png` | Rejected out-of-bounds `X=99` edit surfacing boundary interval error without history mutation |
| `11-duplicate-and-parent-child.png` | Duplicated armchair (`18` objects) + `Bedside Table (South)` moved to `Z=0.90 m` with anchored lamp moving rigidly |
| `12-nonfloor-restriction-notice.png` | `Bedside Lamp (South)` showing `SURFACE-Mounted Restriction` banner and disabled Duplicate/Delete |
| `13-persistence-after-reload.png` | Browser reload restoring `18` edited objects from `localStorage` (`Restored local project` badge) |
| `14a-restore-default-dialog.png` | Confirmation modal prior to resetting edited room layout |
| `14b-restored-default-room.png` | Restored `16`-item default layout (confirmed Undo-able via `Ctrl+Z`) |
| `15-presentation-mode.png` | Edge-to-edge Presentation Mode with edited layout |
| `16-responsive-1280x720.png` | `1280×720` laptop layout with compact `TopToolbar` (zero crowding or overlap) |
| `17-desktop-1920x1080.png` | Standard `1920×1080` layout |
| `18-qhd-2560x1440.png` | QHD `2560×1440` layout |
| `19-topdown-and-cutaway.png` | Orthographic `Top-Down` floor plan preserving added & moved furnishings |
