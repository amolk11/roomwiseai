# ADR-001: Browser-Native Architecture (React, TypeScript, Three.js, WebXR)

- **Status**: Accepted
- **Date**: 2026-12-01
- **Context**: Earlier prototyping of RoomWise AI used Unity and C#. Distributing native builds or maintaining Unity WebGL exports introduces heavy binary payloads, opaque scene state synchronization with web UI, slower iteration on studio-grade UI, and friction for cross-platform academic demonstrations.
- **Decision**: Discontinue active Unity development and rebuild RoomWise AI natively for the browser using:
  - **UI & State**: React, TypeScript (strict), Tailwind CSS, Zustand
  - **3D Rendering**: Three.js, React Three Fiber, Drei
  - **Immersive VR**: WebXR Device API (`@react-three/xr` in `v0.7.0`)
  - **Backend AI & Optimization (`v0.5.0+`)**: Python 3.12, FastAPI, NumPy, SciPy, OpenRouter
- **Consequences**:
  - Positive: Instant browser launch, crisp React UI integrated directly with 3D state, deterministic TypeScript geometry engine, standards-based WebXR, clean REST/JSON contracts for backend optimization/AI.
  - Constraints: Strict adherence to real-time WebGL budgets, local bundling of licensed glTF/GLB assets, and no Unity/C# runtime dependencies anywhere in the workspace.
  - Legacy Compatibility: A non-destructive import adapter for the previous Unity Schema v2 JSON format will be implemented in `v0.8.0`.
