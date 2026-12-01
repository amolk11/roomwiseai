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
- **Wall Orientations**: `'west' | 'south' | 'east' | 'north'`
- **Openings (Doors & Windows)**:
  - Identified by stable IDs (`opening.id`).
  - Positioned via `normalizedPosition` along the host wall (`0.0` to `1.0`), `width`, `height`, and `sillHeight` (`0` for doors).
- **Furniture Instances**:
  - Identified by stable IDs (`instance.id`) referencing a catalog item (`catalogId`).
  - Floor-aligned local origin (`Y = 0` at base), `position: [x, y, z]`, `rotationY` (radians), and `scale` (default `[1, 1, 1]`).

---

## 3. Target Modular Layers

1. **Presentation & UI (`src/components/`, `src/features/`)**: Studio shell, sidebars, toolbars, viewport HUD, error boundaries.
2. **Rendering & Scene Composition (`src/scene/`)**: R3F `<Canvas>`, lighting rig, camera controller, wall cutaway logic, GLTF furniture loaders, floor/wall meshes.
3. **Project State (`src/state/`)**: Zustand store, view mode state, quality profile state, selection state, command history (in `v0.2.0+`).
4. **Domain & Contracts (`src/domain/`, `src/types/`, `contracts/`)**: Versioned `ProjectDocument` schema (`schemaVersion`), room/opening/furniture models, migration adapters.
5. **Catalog (`src/catalog/`)**: Bundled furniture catalog metadata, real-world dimensions, clearance metadata (used in `v0.4.0+`), and local asset paths.
6. **Geometry Engine (`src/geometry/`)**: Pure deterministic math (wall cutaway visibility helpers in `v0.1.0`; wall decomposition, SAT, and BFS grid in later releases).
7. **Commands (`src/commands/`)**: Typed atomic edit commands (`v0.2.0+`).
8. **Backend Optimization & AI (`backend/`)**: FastAPI layout optimizer (`v0.5.0+`) and OpenRouter tool-calling orchestrator (`v0.6.0+`).
9. **Persistence (`src/services/`)**: Versioned JSON serialization, local storage, and Unity Schema v2 adapter (`v0.8.0`).
10. **XR Interactions (`src/xr/`)**: WebXR capability probe (`v0.1.0` smoke test) and full VR session/locomotion (`v0.7.0`).

---

## 4. Camera-Facing Wall Cutaway (Presentation-Only)

In dollhouse / 3D inspection views, walls whose inward normal points away from the camera (i.e., walls sitting between the camera and the room interior) are dynamically hidden or faded **in the presentation layer only**. Walls remain intact in domain state for spatial constraints, lighting/occlusion flags, and first-person/VR mode.

---

## 5. Schema Versioning Strategy

- **Application Version** (`v0.1.0`, `v0.2.0`, …) tracks feature milestones.
- **Project Document Schema Version** (`schemaVersion: "1.0.0"`) evolves independently with explicit migration functions (`migrateProjectDocument`).
- A dedicated adapter for the legacy Unity Schema v2 JSON format is planned for `v0.8.0`.
