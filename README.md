# RoomWise AI

**RoomWise AI** is a browser-native, AI-powered 3D interior design, spatial optimization, and WebXR virtual reality studio developed as a B.Tech Robotics and Artificial Intelligence academic engineering project.

> **Current Status**: Pre-`v0.1.0` foundation & planning phase. See [`ROADMAP.md`](./ROADMAP.md) for release progress.

---

## Vision & Capabilities (Planned Roadmap)

1. **Photorealistic 3D Interior Studio**: Modern bedroom visualization in React, TypeScript, and Three.js (React Three Fiber) with PBR materials, soft shadows, and camera-aware wall cutaway.
2. **Interactive Spatial Editor**: Direct 3D manipulation, catalog placement, grid snapping, boundary validation, and command-based Undo/Redo.
3. **Parametric Room Geometry**: Dynamic room dimensions, wall thickness, and multi-wall doors/windows with deterministic wall decomposition.
4. **Spatial Intelligence Engine**: Separating Axis Theorem (SAT) collision detection, clearance envelopes, and per-door BFS circulation analysis.
5. **Mathematical Layout Optimization**: FastAPI + NumPy/SciPy constraint-aware layout generation and multi-criteria ergonomic scoring.
6. **Conversational AI Design Assistant**: Structured natural-language intent translation into validated, deterministic scene commands.
7. **Immersive WebXR & Walkthrough**: First-person navigation and WebXR VR exploration.

---

## Technology Stack

- **Frontend**: React, TypeScript (strict), Vite, Tailwind CSS, Zustand, Lucide Icons
- **3D & XR**: Three.js, React Three Fiber, Drei, WebXR (`@react-three/xr` in `v0.7.0`)
- **Backend & AI (`v0.5.0+`)**: Python 3.12, FastAPI, Pydantic, NumPy, SciPy, OpenRouter API
- **Quality & Testing**: Vitest, React Testing Library, Playwright, Pytest, GitHub Actions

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
