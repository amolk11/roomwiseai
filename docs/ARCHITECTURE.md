# RoomWise AI — System Architecture

## 1. Architectural Principles

1. **Browser-Native Core**: All rendering, interaction, and client-side spatial checks run natively via React, TypeScript, WebGL (Three.js / React Three Fiber), and WebXR.
2. **Single Authoritative State**: A typed Zustand store holds the canonical `ProjectDocument` (room dimensions, openings, furniture instances, materials, lighting, view settings). The 3D scene graph is a pure projection of this state.
3. **Decoupled Geometry & Rendering**: Computational geometry (footprints, SAT, clearances, wall decomposition, BFS circulation) lives in pure TypeScript modules (`frontend/src/geometry/`) independent of Three.js meshes and React hooks.
4. **Command-Driven Mutations**: Edits flow through explicit typed commands to support deterministic validation, Undo/Redo, and AI agent invocation.
5. **Cross-Language Determinism (`v0.5.0+`)**: When optimization and ergonomics run in Python (`backend/`), shared JSON test fixtures ensure geometric parity between TypeScript and Python implementations.

---

## 2. Canonical Room Coordinate & Domain Model

All dimensions use **meters (`m`)**.

```text
          North Wall (Z = length)
        ┌──────────────────────────┐
        │                          │
West    │      Floor: Y = 0        │  East
Wall    │      Ceiling: Y = height │  Wall
(X = 0) │                          │  (X = width)
        └──────────────────────────┘
          South Wall (Z = 0)
```

- **Origin**: `(0, 0, 0)` at the West-South interior floor corner.
- **Axes**:
  - `+X`: West → East (`0` to `room.dimensions.width`)
  - `+Y`: Floor → Ceiling (`0` to `room.dimensions.height`)
  - `+Z`: South → North (`0` to `room.dimensions.length`)
- **Wall Orientations & `WallFrame` (`src/geometry/wallFrame.ts`)**: `'west' | 'south' | 'east' | 'north'` (`WallSide`). Each wall maps wall-local `(u, v, w)` coordinates (`u ∈ [0, span]` horizontal interior span, `v ∈ [0, height]` vertical elevation, `w ∈ [-wallThickness, 0]` extending **outward** without reducing usable floor area) to canonical world coordinates:
  - `south`: origin `(0, 0, 0)`, tangent `(+1, 0, 0)`, inward `(0, 0, +1)`
  - `north`: origin `(width, 0, length)`, tangent `(-1, 0, 0)`, inward `(0, 0, -1)`
  - `west`: origin `(0, 0, length)`, tangent `(0, 0, -1)`, inward `(+1, 0, 0)`
  - `east`: origin `(width, 0, 0)`, tangent `(0, 0, +1)`, inward `(-1, 0, 0)`
  - *(Legacy Unity Step 7.2 difference: Browser `north` (`-X` tangent) and `west` (`-Z` tangent) traverse counterclockwise around the room interior so `tangent × up = outwardNormal` and `opening.normalizedPosition * wallSpan` preserves existing `v0.1.0`/`v0.2.0` opening & curtain coordinates.)*
- **Exterior Corner Ownership (`getExteriorCornerColumns`)**: Four `wallThickness × height × wallThickness` exterior corner prisms seal orthogonal wall junctions cleanly without overlapping interior floor space or coplanar wall panels.
- **Openings (Doors & Windows)**:
  - Identified by stable IDs (`opening.id`), positioned by `normalizedPosition` along `u / span` (validated dynamically via `computeValidNormalizedRange`), `width`, `height`, and `sillHeight` (`0 m` for doors, `>= 0.25 m` for windows).
- **Furniture & Architectural Attachments**:
  - Identified by stable IDs (`instance.id`), referencing catalog items (`catalogId`), floor-aligned local origin (`Y = 0`), plus optional `supportId` (surface children), `openingAttachment` (curtains anchored to windows), `wallAnchor` (artwork), and `ceilingAnchor` (`normalizedX`, `normalizedZ`, `dropFromCeiling`).

---

## 3. Target Modular Layers

1. **Presentation & UI (`src/components/`, `src/features/`)**: Studio shell, sidebars, toolbars, viewport HUD, error boundaries.
2. **Rendering & Scene Composition (`src/scene/`)**: R3F `<Canvas>`, lighting rig, camera controller, wall cutaway logic, GLTF furniture loaders, floor/wall meshes.
3. **Project State (`src/state/`)**: Zustand store, view mode state, quality profile state, selection state, command history (in `v0.2.0+`).
4. **Domain & Contracts (`src/domain/`, `src/types/`, `contracts/`)**: Versioned `ProjectDocument` schema (`schemaVersion`), room/opening/furniture models, migration adapters.
5. **Catalog (`src/catalog/`)**: Bundled furniture catalog metadata, real-world dimensions, clearance & kneehole geometry metadata (`v0.4.0`), and local asset paths.
6. **Geometry & Spatial Intelligence Engine (`src/geometry/`, `src/spatial/`)**: Pure deterministic math decoupled from React and Three.js (`wallFrame.ts`, `openings.ts`, `roomResize.ts`, `bounds.ts`, plus `v0.4.0` SAT/OBB collision policy, directional clearances, `0.10 m` 4-connected orthogonal shortest-grid-path BFS circulation, ergonomic heuristics, and collision-free placement solver in `src/spatial/`).
7. **Optimization Engine & Web Worker (`src/optimization/`, `src/workers/`, `src/services/optimizationWorkerClient.ts`)**: Pure TypeScript 7-stage layout optimization (multi-start greedy + seeded simulated annealing + RMSD diversity archive) executing off-thread (`ADR-002`) directly against `src/spatial/` with cooperative cancellation and detached candidate preview contracts (`v0.5.0`).
8. **Commands (`src/commands/`)**: Typed atomic edit commands (`v0.2.0+`, including `ApplyOptimizedLayoutCommand`).
9. **Conversational AI Layer (`backend/`, `src/assistant/`, `src/commands/assistantCommands.ts`) (`v0.6.0`)**: Stateless FastAPI OpenRouter orchestrator (`ADR-003`) emitting typed semantic proposals over `15` allowlisted tools, validated untrusted by frontend Zod schemas, semantic target resolution (`targetResolver.ts`), `src/spatial/`, Web Worker optimization, and atomic `ApplyAssistantBatchCommand` single-step Undo/Redo, plus a zero-backend browser-local Offline Demo Mode.
9. **Persistence (`src/services/`)**: Versioned JSON serialization, local storage, and Unity Schema v2 adapter (`v0.8.0`).
10. **XR Interactions (`src/xr/`)**: WebXR capability probe (`v0.1.0` smoke test) and full VR session/locomotion (`v0.7.0`).

---

## 4. Camera-Facing Wall Cutaway (Presentation-Only)

In dollhouse / 3D inspection views, walls whose inward normal points away from the camera (i.e., walls sitting between the camera and the room interior) are dynamically hidden or faded **in the presentation layer only**. Walls remain intact in domain state for spatial constraints, lighting/occlusion flags, and first-person/VR mode.

---

## 5. Schema Versioning Strategy

- **Application Version** (`v0.1.0`, `v0.2.0`, …) tracks feature milestones.
- **Project Document Schema Version** (`schemaVersion: "1.1.0"` as of `v0.3.0`) evolves independently with pure lossless migration (`migrateProjectDocument`, supporting `1.0.0 → 1.1.0`) and write-protection (`autosaveProtected`) for incompatible legacy or future schemas.
- A dedicated adapter for the legacy Unity Schema v2 JSON format is planned for `v0.8.0`.
