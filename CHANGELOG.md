# Changelog

All notable changes to **RoomWise AI** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [Unreleased]

### Added (Final MVP Integration — v0.7.0–v1.0.0 Scope)
- **Desktop First-Person Walkthrough (`WalkthroughController.tsx`, `walkthroughCollision.ts`, `WalkthroughOverlay.tsx`)**: Added `1.65 m` eye-height `WASD` + `Shift` + pointer-lock/drag-look walkthrough with all 4 walls and ceiling restored, anti-tunneling solid-furniture collision & sliding, valid doorway spawn selection, and clean camera restoration on exit.
- **Native WebXR Immersive VR (`WebXRSessionManager.tsx`)**: Added `Enter VR` (`immersive-vr`), `Exit VR`, controller trigger teleportation reticle validated against walkable bounds, thumbstick snap turning (`30°`), and one-click **Desktop Walkthrough (Fallback)** when headsets are absent.
- **Interior Appearance Customization (`DesignAppearancePanel.tsx`, `appearancePresets.ts`, `UpdateAppearanceCommand`)**: Added floor finishes (`Natural Oak`, `Light Wood`, `Dark Wood`, `Neutral Tile`), wall/ceiling color palettes + custom pickers, artistic lighting presets (`Daylight`, `Warm Evening`, `Neutral Studio`), light intensity slider, practical lamp toggles, Undo/Redo, and persistence (`projectSchema.ts`).
- **Project Management & Guided Demo Scenarios (`ProjectManagementPanel.tsx`, `projectIO.ts`, `demoScenarios.ts`, `scripts/start-demo.ps1`, `docs/DEMO_GUIDE.md`)**: Added project renaming, `New Room`, schema-validated JSON `Export` / `Import`, WebGL `Export PNG` screenshots (Studio & Presentation Mode), 3 integrated Demo Scenarios, 6 suggested AI demo prompt chips, and PowerShell one-command launcher.

---

## [0.6.0] - 2026-12-02

### Added
- **Architecture Decision (`ADR-003`)**: Approved Python 3.12 + FastAPI + OpenRouter bounded tool-calling backend (`backend/`) paired with authoritative TypeScript semantic resolution, `src/spatial/`, `src/optimization/` Web Worker, and atomic `ApplyAssistantBatchCommand` (`docs/decisions/ADR-003-conversational-ai-orchestration.md`).
- **Stateless FastAPI & OpenRouter Backend (`backend/`)**: Implemented `pydantic-settings` secret isolation (`OPENROUTER_API_KEY` never exposed to frontend/logs/responses), `OpenRouterProvider` (`POST /api/v1/chat/completions`, `provider.require_parameters: true`, `tools`, `response_format` `json_schema` capability fallback, bounded transient retries), `15` allowlisted tools, bounded turn orchestrator (`<= 6` tool calls, `<= 2` repair retries, `30 s` deadline, cumulative token/byte budgets), sliding-window rate & concurrency limiters, and `/api/v1/health`, `/api/v1/assistant/chat`, `/api/v1/assistant/offline-demo`.
- **Shared Versioned Contracts (`contracts/assistant/golden-fixtures.json`)**: Strict Pydantic v2 + Zod v4 schemas (`contractVersion: "1.0.0"`) with golden round-trip and malformed-input fixtures.
- **Frontend Assistant Pipeline & Offline Demo Mode (`src/assistant/`, `src/commands/assistantCommands.ts`, `src/components/AssistantPanel.tsx`, `AssistantProposalCard.tsx`)**: Implemented revision-aware `RoomContextSnapshot`, deterministic semantic target resolver (`near_opening`, `against_wall`, `near_furniture`, `relative_translation`, `explicit_position`, `relative_rotation`, `explicit_rotation`), stale/replay/lock protection, detached non-destructive 3D preview (`PreviewBanner.tsx`), single-Undo `ApplyAssistantBatchCommand`, AI-triggered Web Worker optimization with request-scoped locks, and a zero-backend browser-local **Offline Demo Mode**.

---

## [0.5.0] - 2026-12-02

### Added
- **Architecture Decision (`ADR-002`)**: Approved client-side Web Worker optimization reusing `frontend/src/spatial/` directly (`docs/decisions/ADR-002-client-worker-optimization-architecture.md`), deferring Python/FastAPI to `v0.6.0` for server-side OpenRouter key isolation.
- **Pure Optimization Engine (`src/optimization/`)**: Implemented deterministic `Mulberry32` PRNG (`prng.ts`), normalized `[0..1]` multi-objective utility (`U = 0.30E + 0.25S + 0.20C + 0.10L + 0.15P`, `utility.ts`), hard constraint & parent-protecting lock propagation plus strict malformed-payload rejection (`constraints.ts`), wall-aware multi-start constructive seeding (`candidateGenerator.ts`), 5 neighborhood move operators (`neighborhood.ts`), seeded simulated annealing (`annealing.ts`), catalog-aware rotational symmetry & RMSD diversity filtering + factual explanations (`diversity.ts`), and 7-stage evaluation pipeline (`stagedSearch.ts`).
- **Off-Thread Web Worker & Synchronous-Terminate Client (`src/workers/layoutOptimizer.worker.ts`, `src/services/optimizationWorkerClient.ts`)**: Added module Web Worker with cooperative `16`-eval chunked yielding, `0.4 ms` median synchronous worker termination on cancel, single-flight request tracking, and stale `baseRevisionKey` / `requestId` / `requestConfigSignature` rejection.
- **Optimize Workspace, Non-Destructive Preview & Atomic Apply (`src/components/OptimizationPanel.tsx`, `PreviewBanner.tsx`, `src/commands/optimizationCommands.ts`)**: Added `Optimize` toolbar button & sidebar tab, 5 preference presets, custom weight sliders, per-item furniture locks, `Previewing Option #k` banner synchronized across meshes/lights/shadows/overlays with percentage-point (`pp`) utility deltas and zero `CommandHistory` or `localStorage` mutation, and single-Undo `ApplyOptimizedLayoutCommand`.
- **Verification & Benchmarks**: Expanded Vitest suite to `87` tests across `19` files, verified Playwright `layout-optimization.spec.ts` (`7/7` E2E specs passing, `22` screenshots in `evidence/v0.5.0/`), and documented `10`-scenario benchmarks (`+0.1540` / `+15.4 pp` utility & `+0.6942` circulation repair on legacy poor layout) and Chrome D3D11 frame-time / cancellation stats in `evidence/v0.5.0/verification-report.md`.

---

## [0.4.0] - 2026-12-01

### Added
- **Pure Spatial Intelligence Engine (`src/spatial/`)**: Decoupled TypeScript computational geometry & ergonomics engine (zero React, Three.js, or Zustand dependencies) implementing 2D OBB + Y-interval SAT (`sat.ts`, `obb.ts`, `obbHelper.ts`), explicit interaction policy rules (`collisionPolicy.ts`: floor-cover exemption, `supportId` surface tops/siblings, verified `study_desk.glb` open kneehole nesting vs. solid pedestal collisions, curtain hem grace, and ceiling pendant headroom), directional functional & multi-wall opening clearances (`clearances.ts`), AABB-windowed `0.10 m` TypedArray occupancy/dilation grid (`0.22 m` human radius) + single-pass connected components & 4-connected orthogonal shortest-grid-path BFS (`circulationGrid.ts`), normalized `[0..1]` sub-scores + composite `0..100` heuristic scorecard (`ergonomics.ts`), LRU-cached full room analyzer + real-time O(N) drag preview (`analyzeRoom.ts`), and collision-free catalog/duplicate placement solver (`placementSearch.ts`).
- **Catalog Spatial Profiles & Canonical Transform Sharing (`src/catalog/furnitureCatalog.ts`, `src/geometry/bounds.ts`)**: Shared `localXZToWorld` transform helper, GLB vertex-verified `localFront` orientations, `isFloorCover`, `seatHeight`, `accessProfile`, and verified `study_desk.glb` `deskClearance` opening dimensions while preserving `schemaVersion: "1.1.0"`.
- **Command & Drag Collision Enforcement (`src/commands/furnitureCommands.ts`, `src/scene/useFurnitureDrag.ts`, `src/state/useStudioStore.ts`)**: Transactional hard-collision & legacy repair validation across `Add`, `Duplicate`, `Transform`, and architectural edits inside `CommandHistory(100)`, plus `0.04 ms` real-time red/amber/emerald pointer drag preview feedback (`analyzeQuickDragPreview`).
- **Spatial Analysis Workspace & 8 Toggleable 3D Overlays (`src/components/SpatialAnalysisPanel.tsx`, `src/scene/SpatialAnalysisOverlay.tsx`, `EditGizmoOverlay.tsx`)**: Added `Analyze` toolbar button, `Analysis` sidebar tab with heuristic scorecard disclaimers, floor circulation statistics, `InstancedMesh` walkable grid up to `14,400` cells at `120 FPS`, `Show All`/`Hide All` layer controls, violation camera focusing, and automatic Presentation Mode hiding.
- **Factory-Default Bedroom Conflict Repair & Regression Fixture (`src/domain/defaultBedroom.ts`)**: Repositioned `wardrobe-north-01` from `1.48 m` to `1.36 m` to resolve the genuine `~0.09 m` `curtains-north-left` overlap (`Physically Feasible`, `89/100`), preserved existing user-saved layouts without auto-relocation, and exported `LEGACY_DEFAULT_BEDROOM_CONFLICT_FIXTURE` (`1.48 m`) for conflict & repair regression testing.
- **Performance Hardening, Verification & Memory Audit**: Cut uncached spatial latency up to `25.8×` (`80.04 ms -> 3.11 ms` on `12×12 m` 50-item stress; `24.28 ms -> 3.69 ms` on `12×12 m`), verified `76/76` Vitest unit/component tests across `16` files, `6/6` Playwright E2E specs (`20` screenshots in `evidence/v0.4.0/`), D3D11 Chrome `106–121 FPS`, and CDP GC memory stability (`38.1 MB -> 36.9 MB` post-GC).

---

## [0.3.0] - 2026-12-01

### Added
- **Canonical `WallFrame` Coordinate Abstraction (`src/geometry/wallFrame.ts`)**: Generalized wall-local `(u, v, w)` transforms (`getWallFrame`, `wallLocalToWorld`, `worldToWallLocal`, `getOpeningHorizontalInterval`, `getOpeningVerticalInterval`, `getOpeningWorldCenter`, `getOpeningBounds`, `computeValidNormalizedRange`, `getOpeningInwardNormal`) with explicit documentation of North/West tangent direction differences from the legacy Unity prototype.
- **Room & Multi-Wall Opening Validation (`src/geometry/openings.ts`, `src/geometry/roomResize.ts`)**: Enforced finite bounds (`width` / `length` `2.40–12.00 m`, `height` `2.20–4.50 m`, `wallThickness` `0.08–0.40 m`), corner (`0.15 m`) and header (`0.15 m`) margins, door (`0 m`) vs. window (`>= 0.25 m`) sill constraints, horizontal non-overlap (`>= 0.12 m` separation, prohibiting stacked wall voids), wall-art interference checks, and reject-by-default room resize validation across openings and furniture.
- **Explicit Architectural Attachments & Schema `1.1.0` Migration (`src/domain/projectSchema.ts`, `src/services/localPersistence.ts`)**: Added `wallAnchor`, `openingAttachment` (`curtains` classified `opening`), and normalized `ceilingAnchor` metadata with deterministic `1.0.0 -> 1.1.0` migration and non-destructive `incompatible-legacy` / `unsupported-version` write protection.
- **Transactional Architectural Commands (`src/commands/architecturalCommands.ts`)**: Added `ResizeRoomCommand`, `AddOpeningCommand`, `UpdateOpeningCommand`, and `RemoveOpeningCommand` (atomically handling linked curtains) into the single `CommandHistory` (`100` entries), plus cancellation of active pointer drags before architectural commits.
- **Modular Parametric Openings, Seamless Wall UVs & Dimension Overlays (`src/scene/`)**: Added fixed-profile parametric procedural doors & windows (`OpeningAssembly.tsx`), wall-constrained horizontal drag bar, exterior corner junction columns (`getExteriorCornerColumns`) fixing East/West wall alignment and eliminating corner gaps, continuous physical-meter plaster panel UVs in `BedroomArchitecture.tsx`, proportional sunlight/contact shadow scaling, interior-side focus for wall fixtures, synchronous `Ceiling` toggle visibility, and `RoomDimensionsOverlay.tsx`.
- **Parametric Room & Opening Editing UI (`src/components/`)**: Added detached `RoomDimensionsDraftPanel.tsx` (`Apply Changes` / `Cancel` / multi-error validation summary), `SelectedOpeningInspector.tsx` (synced physical center meters & normalized position), `ConfirmOpeningDeleteDialog.tsx`, and toolbar `Ceiling` & `Measure` toggles.
- **Verification & Evidence Suite**: Expanded Vitest suite (`56` tests across `10` files) and added Playwright `room-architecture.spec.ts` capturing `22` visual verification screenshots in `evidence/v0.3.0/`.

### Hardened (Final Pre-Release Audit)
- Added store-to-hook `isTransforming` synchronization in `useFurnitureDrag.ts` and `OpeningAssembly.tsx` so active furniture/opening drags cancel cleanly if interrupted by conflicting architectural commands.
- Normalized orthographic `Top-Down` camera focus targeting (`CameraController.tsx`) so focusing furniture or openings in `top-down` centers overhead cleanly without skewing the orthographic camera.
- Standardized user-facing migration/validation strings and documentation references to distinguish legacy project `schema 1.0.0` / `schema 1.1.0` from application release versions.

---

## [0.2.0] - 2026-12-01

### Added
- **Placement Semantics & Extended Catalog (`src/catalog/furnitureCatalog.ts`)**: Classified all 13 bundled items by `placementType` (`floor`, `surface`, `wall`, `ceiling`), allowed transformations (`translateXZ`, `rotateY`, `duplicate`, `remove`), bounding footprints, search tags, and `13` offline `320×240` rendered studio PNG thumbnails (`487.4 KB` total).
- **Support-Parent Attachment Links (`src/domain/defaultBedroom.ts`)**: Linked bedside lamps and study desk books to their supporting floor furniture via `supportId` for atomic rigid-body transformations, duplication context, and deletion cleanup.
- **Canonical Geometry & Boundary Validation (`src/geometry/bounds.ts`)**: Added `normalizeAngleRad`, `normalizeYawDeg`, `radToYawDeg`, `yawDegToRad`, `snapValue`, `getWorldFootprintCorners`, `getWorldFootprintBounds`, `getValidCenterInterval`, `validateAndResolvePlacement` (snap-before-clamp/reject), `findInitialPlacementPosition`, and `findDuplicatePlacementPosition`.
- **Transactional Command Pipeline (`src/commands/`)**: Added bounded `CommandHistory` (capacity `100`) and atomic reversible commands (`AddFurnitureCommand`, `RemoveFurnitureCommand`, `DuplicateFurnitureCommand`, `TransformFurnitureCommand`, `RestoreDefaultRoomCommand`) shared across toolbar/gizmo/inspector/keyboard actions.
- **3D Interactive Editing Gizmos (`src/scene/useFurnitureDrag.ts`, `EditGizmoOverlay.tsx`)**: Added `Select` (`Q`), `Move` (`W` — floor pad + directional arrows), and `Rotate` (`E` — compass ring + yaw badge) gizmos with `OrbitControls` lock during drag, `0.10 m / 15°` grid/angle snapping toggle, `Esc`/blur/cancel safety, and dynamic `ContactShadows` refresh on commit.
- **Searchable Catalog, Numeric Inspector, Shortcuts & Persistence (`src/components/`, `src/services/localPersistence.ts`)**: Added tabbed `Inventory` / searchable `Catalog`, editable `X (m)` / `Z (m)` / `Yaw (°)` inputs with explicit non-floor restriction notices, keyboard shortcuts (`Ctrl+Z`, `Ctrl+Y`/`Ctrl+Shift+Z`, `Ctrl+D`, `Delete`/`Backspace`, `Escape`, `Q`, `W`, `E`, `F`), debounced Zod-validated `localStorage` autosave (`roomwise-ai:project:v1`), and confirmation-gated `RestoreDefaultRoom`.
- **Test & Evidence Suite**: Expanded unit/component suite (`38` Vitest tests across `7` files) and added Playwright `interior-editor.spec.ts` capturing `20` visual evidence screenshots in `evidence/v0.2.0/`.

### Fixed (Pre-Release Hardening)
- Protected incompatible future-schema `localStorage` payloads via `autosaveProtected` so subsequent in-session edits never clobber newer schema data until an explicit `Restore Default Bedroom`.
- Added `pagehide` and `visibilitychange` save-flush listeners alongside `beforeunload` so immediate browser refreshes after a committed edit persist deterministically.
- Added exact child transform snapshot restoration inside `TransformFurnitureCommand.undo` to eliminate floating-point drift across repeated parent-child rotations.
- Updated `LightingRig.tsx` to track dynamic `table_lamp` positions and bake `<ContactShadows frames={2}>` cleanly on state commits.

### Changed
- Adjusted `TopToolbar.tsx` responsive breakpoints (`2xl:` for extended badge text) so `1280×720` laptop layouts keep generous control separation without wrapping or overlap.

---

## [0.1.0] - 2026-12-01

### Added
- React `19.3.1` + TypeScript (`~5.9.3` strict) + Vite `8.4.0` + Tailwind CSS `4.3.5` + Zustand `5.1.0` frontend studio shell (`frontend/`).
- High-fidelity `4.8 m × 4.2 m × 2.8 m` modern oak bedroom with PBR oak flooring, matte plaster walls, baseboards, door/window cutouts, and 15 locally bundled `.glb` assets (`10.82 MB` total payload).
- Lighting rig combining `blinds_1k.hdr` environment, hemisphere bounce, warm directional sunlight, soft shadows, practical bedside glow, and baked `ContactShadows`.
- Camera controls (`Dollhouse`, orthographic `Top-Down`, interior `Room View`, `Fit Room`, `Reset`, `Focus on Object`) with smooth damping and transitions.
- Presentation-only camera-facing automatic wall cutaway (`computeWallVisibility`) and deterministic wall opening decomposition (`decomposeWallWithOpenings`).
- Collapsible scene inventory and contextual object/room inspector with real-world dimensions, canonical coordinates, and asset attribution.
- Three graphics quality profiles (`Performance`, `Balanced`, `High Quality`) and fullscreen `Presentation Mode`.
- Non-blocking read-only WebXR capability smoke check (`probeWebXRCapability`), React ErrorBoundary, and WebGL context-loss recovery UI.
- Vitest unit/component test suite (18 tests), Playwright E2E + visual verification across `1280×720`, `1920×1080`, and `2560×1440`, and GitHub Actions frontend CI workflow.

### Documentation
- Added `AGENTS.md`, `ROADMAP.md`, `CHANGELOG.md`, `docs/PROJECT_VISION.md`, `docs/ARCHITECTURE.md`, `docs/DEVELOPMENT_GUIDELINES.md`, `docs/TESTING_STRATEGY.md`, `docs/decisions/ADR-001-browser-native-architecture.md`, `docs/assets/ASSET_MANIFEST.md`, `docs/releases/v0.1.0.md`, and `evidence/v0.1.0/verification-report.md`.

---

## [0.0.0] - 2026-12-01

### Added
- Initial repository setup (`README.md`, `.gitignore`) on `main` (`97ac58a`).
