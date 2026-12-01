# Verification Report — v0.3.0: Dynamic Room Geometry & Multi-Wall Architectural Editing

- **Date**: 2026-12-01
- **Branch**: `release/v0.3.0` (branched from accepted `main` `f94c208`, tag `v0.2.0`)
- **Build Target**: Production `vite preview` (`dist/`)
- **Runtime Toolchain**: Node.js `v26.13.1`, npm `11.20.0`, Vite `8.4.0`, React `19.3.1`, Three.js `0.187.0`

---

## 1. Automated Quality Gates

| Check | Command | Result | Scope |
| :--- | :--- | :--- | :--- |
| TypeScript Strict Check | `npm run typecheck` | Passed | `tsc --noEmit -p tsconfig.app.json` (0 errors) |
| ESLint | `npm run lint` | Passed | `eslint .` (0 errors, 0 warnings) |
| Unit & Component Tests | `npm run test` | Passed (56/56) | 10 files: `wallFrame.test.ts` (4), `openings.test.ts` (5), `roomResize.test.ts` (3), `roomCutaway.test.ts` (10), `bounds.test.ts` (8), `commandHistory.test.ts` (5), `localPersistence.test.ts` (7), `projectSchema.test.ts` (3), `webxrSmokeCheck.test.ts` (3), `StudioShell.test.tsx` (8) |
| Production Build | `npm run build` | Passed | `tsc -b && vite build` (`1.36 s`) |
| Playwright E2E & Visual | `npm run test:e2e` | Passed (5/5) | `room-architecture.spec.ts` (1/1, 22 captures), `interior-editor.spec.ts` (2/2 regression check), `visual-foundation.spec.ts` (2/2 regression check); 0 console/page/HTTP >=400 errors |

---

## 2. Performance Measurements (`v0.3.0` vs `v0.2.0` Hardware GPU Baseline)

Measured in installed **Google Chrome** using Direct3D 11 ANGLE (`Intel(R) Iris(R) Xe Graphics (0x000046A6) D3D11 vs_5_0 ps_5_0`) at `1920 × 1080` (`dpr = 1`, `Balanced` profile) against production `vite preview`. (Headless Playwright CI runs under software SwiftShader at `~1 FPS`, load `8,446 ms`.)

### Loading & Architecture Benchmarks

| Configuration | Orbit FPS | Draw Calls | Triangles | JS Heap After Settle |
| :--- | :---: | :---: | :---: | :---: |
| `4.8 × 4.2 × 2.8 m` Default (`2` openings) | `108 FPS` | `251` | `370,574` | `37.7 MB` |
| `6.5 × 5.5 × 3.1 m` Expanded (`0.20 m` walls) | `120 FPS` | `251` | `370,574` | `45.9 MB` |
| `8.0 × 7.0 × 3.2 m` Multi-Opening (`5` openings) | `107 FPS` | `309` | `370,870` | `52.4 MB` |
| `12.0 × 12.0 × 4.5 m` Max Supported (`0.40 m` walls) | `120 FPS` | `296` | `302,834` | `46.9 MB` |
| Post-Stress `10×` Repeated Resize Cycles | — | — | — | `40.1 MB` (zero leak) |

- **Cold Browser Context Load (`loadMs`)**: `3,672 ms`
- **Warm Cached Reload (`loadMs`)**: `1,403 ms`
- **Command Latencies (Hardware Chrome)**:
  - `Resize Room (6.5 × 5.5 × 3.1 m)`: `384 ms`
  - `Resize Room (12.0 × 12.0 × 4.5 m)`: `262 ms`
  - `Add Opening`: `143 ms`
  - `Update Opening`: `129 ms`
  - `Undo` / `Redo`: `108 ms` / `126 ms`
- **Comparison vs `v0.2.0` Baseline (`4.8 × 4.2 × 2.8 m`, Balanced)**: `v0.3.0` modular procedural doors/windows & meter-tiled plaster geometry reduced static draw calls (`267 → 251`) and triangles (`385,826 → 370,574`) while maintaining `107–120 FPS` orbit responsiveness across every room size up to `12 × 12 m`.

---

## 3. Visual Evidence Inventory (`evidence/v0.3.0/`)

| File | Verified Scenario |
| :--- | :--- |
| `01-default-bedroom-after-migration.png` | Lossless legacy schema `1.0.0 -> 1.1.0` migration on load (`20.16 m²`, migration banner) |
| `02-room-configuration-draft.png` | Detached room dimension draft (`Draft` badge active, zero premature commits) |
| `03-expanded-room-dimensions.png` | Expanded `6.50 × 5.50 × 3.10 m` bedroom (`35.75 m²`, `0.20 m` walls) |
| `04-larger-furnished-room.png` | Expanded floor space furnished cleanly with repositioned lounge armchair |
| `05-room-dimension-overlay.png` | Toggleable canonical dimension lines (`W: 6.50 m`, `L: 5.50 m`, `H: 3.10 m`) |
| `06-new-east-wall-window.png` | New procedural East Window focused cleanly inside wall jambs |
| `07-new-west-wall-door.png` | New procedural West Door with floor threshold & brass lever handle |
| `08-multiple-openings-single-wall.png` | Two windows placed cleanly on North wall with structural pier & selection badge |
| `09-selected-opening-inspector.png` | Opening Inspector showing synchronized `Center (m)` and `Normalized (0–1)` inputs |
| `10-window-transferred-wall.png` | `North Daylight Window` transferred to South wall with openings & glass aligned |
| `11-attached-curtain-repositioning.png` | Linked `Window Curtains (Left)` repositioned & rotated flush on South wall |
| `12-updated-ceiling-height-pendant.png` | `3.60 m` ceiling height updating `Ceiling Pendant Light` elevation to `2.98 m` |
| `13-ceiling-enabled.png` | Explicit `Ceiling` visibility toggle active in Dollhouse view |
| `14-top-down-architectural-editing.png` | Orthographic `Top-Down` view with sealed 4-wall corners and no ceiling occlusion |
| `15-invalid-shrink-rejection.png` | Invalid `2.80 m` shrink rejected with combined opening & furniture conflict errors |
| `16-invalid-opening-overlap-rejection.png` | Overlapping North window update rejected cleanly without mutating layout |
| `17-undo-redo-restored-geometry.png` | Shared `CommandHistory` Undo/Redo restoring prior ceiling & opening geometry |
| `18-reloaded-customized-room.png` | Immediate reload restoring `6.50 × 5.50 × 3.60 m` room and `4` openings |
| `19-fullscreen-presentation.png` | Fullscreen Presentation Mode hiding overlays, highlights, and toolbars |
| `20-responsive-1280x720.png` | `1280×720` laptop layout with compact single-row toolbar |
| `21-desktop-1920x1080.png` | Standard `1920×1080` layout |
| `22-qhd-2560x1440.png` | QHD `2560×1440` layout |
