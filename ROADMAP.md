# RoomWise AI — Development Roadmap

Status definitions:
- `planned` — Scoped in roadmap, implementation not started.
- `in-progress` — Active development on dedicated release branch.
- `implemented` — Code complete locally, awaiting full verification.
- `verified` — Automated checks and browser/visual verification completed with evidence.
- `accepted` — Explicitly approved by project owner and merged to `main`.

---

## Release Overview

| Version | Title | Status | Target Scope |
| :--- | :--- | :--- | :--- |
| **v0.1.0** | High-Fidelity Visual Foundation | `accepted` | Browser-native React + Three.js studio shell, realistic pre-furnished bedroom (4.8m × 4.2m × 2.8m), PBR materials, lighting, camera controls, automatic wall cutaway, top-down view, WebXR smoke check, asset manifest |
| **v0.2.0** | Interactive Interior Editor | `accepted` | Searchable catalog with thumbnails, select/move/rotate/add/remove/duplicate furniture, grid snapping, boundary clamping, Undo/Redo command stack, local autosave |
| **v0.3.0** | Dynamic Room Geometry | `accepted` | Configurable room width/length/height/wall thickness, multi-door & multi-window support on all 4 walls, deterministic wall decomposition, ceiling toggle, transactional resize |
| **v0.4.0** | Spatial Intelligence Engine | `accepted` | Oriented footprints, SAT collision detection & policy matrix, directional clearances, 0.10m walkable floor grid, 4-connected BFS reachability, 8 spatial overlays, ergonomic heuristic scorecard, repaired default bedroom |
| **v0.5.0** | Intelligent Layout Optimization | `accepted` | Pure TypeScript Web Worker optimizer (`ADR-002`), staged candidate search (greedy + seeded simulated annealing), multi-objective utility ($U = 0.30E + 0.25S + 0.20C + 0.10L + 0.15P$), locked items, diverse ranked alternatives, non-destructive preview, atomic apply |
| **v0.6.0** | Conversational AI Interior Design Agent | `implemented` | Python 3.12 + FastAPI + OpenRouter backend integration (`ADR-003`, server-side API key isolation), 15 allowlisted tools, semantic target resolution, non-destructive preview/confirm, atomic `ApplyAssistantBatchCommand`, browser-local offline demo mode |
| **v0.7.0** | Immersive Virtual Reality Experience | `implemented` | Desktop collision-aware `1.65 m` WASD + mouse-look walkthrough (`walkthroughCollision.ts`), full 4-wall + ceiling restoration, native WebXR `immersive-vr` session, teleportation indicator & snap turning, Desktop fallback |
| **v0.8.0** | Interior Customization & Project Management | `implemented` | Floor finishes (`Natural Oak`, `Light Wood`, `Dark Wood`, `Neutral Tile`), wall/ceiling color palettes + custom pickers, artistic lighting presets (`Daylight`, `Warm Evening`, `Neutral Studio`), intensity & lamps toggle, JSON export/import, PNG screenshot export |
| **v0.9.0** | Performance & Demo Engineering | `implemented` | Three guided Demo Scenarios (`Modern Oak`, `Spatial Problem`, `Terracotta Evening Suite`), 6 suggested AI demo prompts, `scripts/start-demo.ps1` launcher, `docs/DEMO_GUIDE.md`, and Presentation polish |
| **v1.0.0** | Final Academic Release | `verified` | Integrated MVP ready for final demonstration; production build, Vitest/Pytest gates, targeted MVP smoke verification, and `evidence/v1.0.0/` captures |

---

## Detailed Release Milestones

### v0.1.0 — High-Fidelity Visual Foundation (`accepted`)
- React + TypeScript + Vite + Tailwind + Zustand application foundation
- Studio UI layout (top bar, left info/catalog preview or inspector-ready shell with only functional controls exposed, central 3D viewport, right selection/room summary)
- Coherent modern bedroom (`4.8 m × 4.2 m × 2.8 m`) with realistic bundled GLB furniture, oak flooring, neutral walls, bedding, rug, curtains, plant, decorative lighting
- Directional sunlight, ambient fill, soft shadows, contact shadows, tone mapping, HDRI environment
- Orbit/pan/zoom camera controls, automatic camera-facing wall cutaway, top-down view, Fit Room, Reset View
- Graphics quality selector (`Performance`, `Balanced`, `High Quality`)
- WebXR capability detection smoke check (read-only status indicator / compatibility check without full VR session)
- Asset attribution manifest & verified browser screenshots (`1280×720`, `1920×1080`)

### v0.2.0 — Interactive Interior Editor (`accepted`)
- Catalog search/filter and thumbnails
- Object selection, floor-plane drag/gizmo translation, Y-axis rotation, add/remove/duplicate
- Grid snapping and basic room-boundary validation
- Command-pattern Undo/Redo and localStorage autosave

### v0.3.0 — Dynamic Room Geometry (`accepted`)
- Editable room dimensions and wall thickness
- Multiple doors/windows across West, South, East, North walls with sill heights and overlap validation
- Deterministic wall segment decomposition around openings

### v0.4.0 — Spatial Intelligence Engine (`accepted`)
- Pure TypeScript spatial engine (`src/spatial/`): 2D OBB + Y-interval SAT collision, interaction policy matrix (rugs, surface tops, verified desk kneehole nesting, soft curtain hem grace, ceiling pendant headroom), directional access & multi-wall doorway/window clearance zones
- AABB-windowed TypedArray `0.10 m` occupancy grid + `0.22 m` body-radius 4-connected orthogonal BFS circulation reachability, multi-door connectivity, and reconstructed shortest grid paths (`3.11 ms` worst-case `12×12 m` 50-item stress)
- Real-time `0.04 ms` pointer drag collision preview, command validation with step-by-step legacy conflict repair, repaired default bedroom (`1.36 m` wardrobe) + retained `LEGACY_DEFAULT_BEDROOM_CONFLICT_FIXTURE`, ergonomic `[0..100]` heuristic scorecard, `Analyze` toolbar toggle, and 8 independent 3D visual overlays

### v0.5.0 — Intelligent Layout Optimization (`accepted`)
- Client-side Web Worker optimization architecture (`ADR-002`): reuses authoritative `src/spatial/` engine cleanly without duplicating SAT/BFS geometry in Python (FastAPI deferred to `v0.6.0` for OpenRouter secret isolation)
- Multi-start greedy initialization + seeded simulated annealing + 7-stage evaluation pipeline + RMSD diversity archive
- Multi-objective utility ($U = 0.30E + 0.25S + 0.20C + 0.10L + 0.15P$), session furniture locks, non-destructive preview, and atomic `ApplyOptimizedLayoutCommand`

### v0.6.0 — Conversational AI Interior Design Agent (`verified`)
- Python 3.12 + FastAPI + Pydantic v2 + `OpenRouterProvider` (`ADR-003`) with bounded tool-calling loop, `15` allowlisted tools, and zero geometry duplication
- Frontend semantic spatial target resolution, stale/lock/replay protection, non-destructive preview, atomic `ApplyAssistantBatchCommand`, AI-triggered Web Worker optimization, and browser-local Offline Demo Mode

### v0.7.0 — Immersive Virtual Reality Experience (`planned`)
- Desktop first-person collision-aware walkthrough
- WebXR (`@react-three/xr`) teleportation, snap turning, and full wall/ceiling restoration

### v0.8.0 — Interior Customization & Project Management (`planned`)
- Material/color/theme customization, adjustable artificial lighting & day/night presets
- Versioned JSON save/load/export, Unity Schema v2 import adapter, screenshot export

### v0.9.0 — Performance & Demo Engineering (`planned`)
- Asset & texture optimization, adaptive quality verification, offline service/asset verification, presentation walkthrough mode

### v1.0.0 — Final Academic Release (`planned`)
- Complete documentation, test evidence, measured performance report, sample projects, and final GitHub Release
