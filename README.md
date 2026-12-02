# RoomWise AI

**RoomWise AI** is a browser-native, AI-powered 3D interior design, spatial optimization, and WebXR virtual reality studio developed as a B.Tech Robotics and Artificial Intelligence academic engineering project.

> **Current Status**: **`v0.6.0` Conversational AI Interior Design Agent** (`verified` on `release/v0.6.0`, awaiting owner acceptance). Accepted `main` baseline: **`v0.5.0`**. See [`ROADMAP.md`](./ROADMAP.md) and [`backend/README.md`](./backend/README.md).

---

## Implemented Through v0.6.0

- **Conversational AI Interior Design Agent (`v0.6.0`)**: Stateless Python 3.12 + FastAPI + OpenRouter backend (`ADR-003`) with server-side `OPENROUTER_API_KEY` isolation, `15` allowlisted tools, bounded orchestration (`<= 6` tool calls, `<= 2` repair retries, `30 s` deadline), semantic spatial target resolution (`near_opening`, `against_wall`, `near_furniture`, `relative_translation`), stale/lock/replay protection, detached 3D proposal previews, atomic single-Undo `ApplyAssistantBatchCommand`, AI-triggered Web Worker optimization, and a zero-backend **Offline Demo Mode** (`Offline Demo Mode — deterministic predefined actions`).

- **Intelligent Layout Optimization (`v0.5.0`)**: Client-side Web Worker optimizer (`ADR-002`) running a 7-stage evaluation pipeline (multi-start greedy seeding + seeded simulated annealing + catalog-aware RMSD diversity archive) maximizing $U = 0.30E + 0.25S + 0.20C + 0.10L + 0.15P$ while strictly enforcing `v0.4.0` SAT collisions, doorway access, and session furniture locks; includes 5 presets, custom weights, `0.4 ms` synchronous worker cancellation, non-destructive `Previewing Option #k` mode, and atomic single-Undo `ApplyOptimizedLayoutCommand`.

- **Spatial Intelligence, Collisions & Ergonomics (`v0.4.0`)**: Pure TypeScript 2D OBB + Y-interval SAT engine, explicit interaction policy matrix (floor rugs, surface tops, verified desk kneehole nesting, soft curtain hem grace, `>= 0.03 m` ceiling pendant headroom), directional furniture access & multi-wall door/window obstruction checks, AABB-windowed `0.10 m` TypedArray occupancy grid + `0.22 m` body-radius 4-connected orthogonal BFS reachability (`0.58–3.69 ms` uncached up to `14,400` cells), heuristic `[0..100]` scorecard cleanly separated from hard physical feasibility, repaired conflict-free default bedroom (`89/100`) preserving user-saved layouts, `0.04 ms` live drag collision previews, `Analyze` toolbar toggle, `Analysis` tab, and 8 independent 3D overlays (`106–121 FPS`).

- **Parametric Room Architecture (`v0.3.0`)**: Editable `2.40–12.00 m` room width/length, `2.20–4.50 m` ceiling height, and `0.08–0.40 m` wall thickness via detached `Apply Changes` / `Cancel` draft with full boundary, height, and attachment validation.
- **Multi-Wall Doors, Windows & Attachments**: Multiple doors and windows across `north`, `south`, `east`, and `west` walls using modular procedural assemblies, canonical `WallFrame` transforms, seamless meter-tiled wall panel UVs, exterior corner junction columns, synced meters/normalized inspector editing, viewport selection + wall-constrained dragging, toggleable dimension overlays & `Ceiling` override, explicit `openingAttachment` curtains, `wallAnchor` art, normalized `ceilingAnchor` pendant lights, and lossless `1.0.0 → 1.1.0` persistence migration.
- **Interactive Interior Editor (`v0.2.0`)**: Searchable/filterable Furniture Catalog (`Select`/`Move`/`Rotate` gizmos, `0.10 m / 15°` snapping, boundary validation), editable `X / Z / Yaw` inspector inputs, Duplicate/Delete/Focus, rigid parent-child `supportId` transfers, bounded `100`-entry shared Undo/Redo `CommandHistory`, keyboard shortcuts, and Zod-validated `localStorage` autosave + `Restore Default Bedroom`.
- **Interactive Camera & Rendering Foundation (`v0.1.0`)**: Bundled CC0/CC-BY/FAL `.glb` furniture & PBR materials (`11.30 MB`), warm lighting with proportional soft & contact shadows, `Dollhouse` automatic wall cutaway, orthographic `Top-Down`, `Room View`, `Fit Room`, `Reset`, fullscreen `Presentation Mode`, graphics quality profiles, and WebXR probe.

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
- [ADR-002: Client-Worker Optimization Architecture](./docs/decisions/ADR-002-client-worker-optimization-architecture.md)
- [v0.1.0 Release Tracking](./docs/releases/v0.1.0.md)
- [v0.1.0 Verification Report](./evidence/v0.1.0/verification-report.md)
- [v0.2.0 Release Tracking](./docs/releases/v0.2.0.md)
- [v0.2.0 Verification Report](./evidence/v0.2.0/verification-report.md)
- [v0.3.0 Release Tracking](./docs/releases/v0.3.0.md)
- [v0.3.0 Verification Report](./evidence/v0.3.0/verification-report.md)
- [v0.4.0 Release Tracking](./docs/releases/v0.4.0.md)
- [v0.4.0 Verification Report](./evidence/v0.4.0/verification-report.md)
- [v0.5.0 Release Tracking](./docs/releases/v0.5.0.md)
- [v0.5.0 Verification Report](./evidence/v0.5.0/verification-report.md)
