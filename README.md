# RoomWise AI

**RoomWise AI** is a browser-native, AI-powered 3D interior design, spatial optimization, and WebXR virtual reality studio developed as a B.Tech Robotics and Artificial Intelligence academic engineering project.

> **Current Status**: **`v0.2.0` Interactive Interior Editor** (`verified` on `release/v0.2.0`, awaiting owner acceptance; latest `accepted` baseline on `main`: **`v0.1.0`**). See [`ROADMAP.md`](./ROADMAP.md) for upcoming milestones.

---

## Implemented Through v0.2.0

- **Photorealistic Modern Oak Bedroom (`4.8 m × 4.2 m × 2.8 m`)**: Bundled CC0/CC-BY/FAL `.glb` furniture and decor (`15` GLBs, `5` PBR textures, `1` HDRI, `13` rendered catalog PNG thumbnails; `11.30 MB` total payload), warm lighting with soft shadows, and dynamic `ContactShadows`.
- **Interactive Interior Editor (`v0.2.0`)**: Searchable/filterable Furniture Catalog (`Select`/`Move`/`Rotate` gizmos, `0.10 m / 15°` snapping toggle, boundary validation), editable `X / Z / Yaw` inspector inputs, Duplicate/Delete/Focus, rigid parent-child `supportId` transfers, bounded `100`-entry Undo/Redo `CommandHistory`, keyboard shortcuts, and debounced Zod-validated `localStorage` autosave + `Restore Default Room`.
- **Interactive Camera & Wall Cutaway**: Smooth orbit/pan/zoom (`OrbitControls` disabled cleanly during gizmo drag), `Dollhouse` automatic wall cutaway, orthographic `Top-Down` floor plan, interior `Room View`, `Fit Room`, `Reset`, fullscreen `Presentation Mode`, graphics quality profiles, and WebXR smoke check.

---

## Quick Start

**Prerequisites**: Node.js LTS (verified with `v26.13.1` / `npm 11.20.0`).

```powershell
cd frontend
npm ci
npm run dev
```

### Quality & Verification Commands

```powershell
cd frontend
npm run typecheck   # TypeScript strict check
npm run lint        # ESLint check
npm run test        # Vitest unit & component tests
npm run build       # Production Vite build
npm run test:e2e    # Playwright headless browser & screenshot suite
```

---

## Technology Stack

- **Frontend**: React `19.3.1`, TypeScript (`~5.9.3` strict), Vite `8.4.0`, Tailwind CSS `4.3.5`, Zustand `5.1.0`, Zod `4.6.7`, Lucide Icons
- **3D & XR**: Three.js `0.187.0`, React Three Fiber `9.8.2`, Drei `10.7.9`, WebXR smoke check (`@react-three/xr` planned for `v0.7.0`)
- **Backend & AI (`v0.5.0+`)**: Python 3.12, FastAPI, Pydantic, NumPy, SciPy, OpenRouter API (planned)
- **Quality & Testing**: Vitest `5.1.2`, React Testing Library, Playwright `1.65.1`, GitHub Actions

---

## Repository Documentation

- [Persistent Agent Instructions](./AGENTS.md)
- [Development Roadmap](./ROADMAP.md)
- [Changelog](./CHANGELOG.md)
- [Project Vision](./docs/PROJECT_VISION.md)
- [System Architecture](./docs/ARCHITECTURE.md)
- [Development Guidelines](./docs/DEVELOPMENT_GUIDELINES.md)
- [Testing Strategy](./docs/TESTING_STRATEGY.md)
- [Asset Manifest](./docs/assets/ASSET_MANIFEST.md)
- [ADR-001: Browser-Native Architecture](./docs/decisions/ADR-001-browser-native-architecture.md)
- [v0.1.0 Release Tracking](./docs/releases/v0.1.0.md)
- [v0.1.0 Verification Report](./evidence/v0.1.0/verification-report.md)
- [v0.2.0 Release Tracking](./docs/releases/v0.2.0.md)
- [v0.2.0 Verification Report](./evidence/v0.2.0/verification-report.md)
