# Verification Report — v0.1.0: High-Fidelity Visual Foundation

- **Date**: 2026-12-01
- **Branch**: `release/v0.1.0`
- **Build Target**: Production `vite preview` (`dist/`)
- **Runtime Toolchain**: Node.js `v26.13.1`, npm `11.20.0`, Vite `8.4.0`, React `19.3.1`, Three.js `0.187.0`

---

## 1. Automated Quality Gates

| Check | Command | Result | Scope |
| :--- | :--- | :--- | :--- |
| TypeScript Strict Check | `npm run typecheck` | Passed | `tsc --noEmit -p tsconfig.app.json` (0 errors) |
| ESLint | `npm run lint` | Passed | `eslint .` (0 errors, 0 warnings) |
| Unit & Component Tests | `npm run test` | Passed (18/18) | 4 files: `roomCutaway.test.ts` (8), `projectSchema.test.ts` (3), `webxrSmokeCheck.test.ts` (3), `StudioShell.test.tsx` (4) |
| Production Build | `npm run build` | Passed | `tsc -b && vite build` (852 ms) |
| Playwright E2E & Visual | `npm run test:e2e` | Passed (2/2) | Full UI flow, multi-res screenshots, asset error alert; 0 console errors, 0 page errors, 0 HTTP >=400 errors |

---

## 2. Performance Measurements (Hardware GPU vs Headless Software)

> Headless Playwright CI uses software **SwiftShader**, whereas hardware-accelerated desktop performance was separately measured in installed **Google Chrome** using Direct3D 11 ANGLE on the development laptop.

### Hardware-Accelerated Chrome Measurement (`D3D11 ANGLE`)
- **Measured Renderer String**: `ANGLE (Intel, Intel(R) Iris(R) Xe Graphics (0x000046A6) Direct3D11 vs_5_0 ps_5_0, D3D11)` (Windows 11 laptop with Intel Iris Xe + NVIDIA GeForce RTX 3050 Laptop GPU)
- **Resolution**: `1920 × 1080` (`dpr = 1`)
- **Initial Asset Load & First Scene Render**: `5,503 ms` (`5.50 s`)
- **Total Bundled Asset Payload**: `10.82 MB`

| Profile | Static FPS | Orbit FPS | Draw Calls (Static / Orbit) | Triangles (Static / Orbit) |
| :--- | :---: | :---: | :---: | :---: |
| `Performance` | 117 FPS | 110 FPS | 241 / 266 | 373,632 / 385,824 |
| `Balanced` (default) | 120 FPS | 81 FPS | 267 / 242 | 385,826 / 373,634 |
| `High Quality` | 92 FPS | 59 FPS | 267 / 288 | 385,826 / 386,466 |

### Headless Playwright Software Rendering (`SwiftShader`)
- **Measured Renderer String**: `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)`
- **Initial Load Time**: `7,474 ms`
- **Observed Frame Rate**: `1–2 FPS` (expected CPU software rasterization bottleneck; not representative of GPU performance)

---

## 3. Visual Evidence Inventory (`evidence/v0.1.0/`)

| File | Verified Scenario |
| :--- | :--- |
| `01-default-dollhouse.png` | Default Dollhouse 3/4 view (`1920×1080`), full bedroom exposed, West & North walls visible, South & East walls auto-cutaway |
| `02-bedroom-closeup.png` | Close-up on Queen Bed, linen bedding, oak nightstands, glowing lamps, framed wall art, and South entry door |
| `03-top-down-view.png` | Orthographic Top-Down floor plan showing clean spatial layout and all 4 perimeter walls |
| `04-alternative-angle-cutaway.png` | Orbited Dollhouse angle showing South wall/door visible and East wall auto-cutaway (`W/S/N` active) |
| `05-room-view.png` | Interior Room View preset with all 4 walls and ceiling restored |
| `06-selected-furniture-inspector.png` | Selected Queen Bed floor highlight and Right Inspector showing dimensions, coordinates, and CC-BY 3.0 provenance |
| `07-presentation-mode.png` | Maximized presentation viewport with sidebars hidden and floating presentation toolbar |
| `08-performance-profile.png` | `Performance` quality profile active |
| `09-high-quality-profile.png` | `High Quality` profile active (`4096px` shadow map, up to 2× DPR) |
| `10-responsive-1280x720.png` | Responsive `1280×720` laptop layout with clean single-line toolbar |
| `11-desktop-1920x1080.png` | Standard `1920×1080` desktop layout |
| `12-qhd-2560x1440.png` | QHD `2560×1440` layout |
