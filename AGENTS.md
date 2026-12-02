# RoomWise AI — Persistent Agent Instructions

This document defines mandatory project rules, architectural invariants, and workflow conventions for all engineering sessions working on **RoomWise AI**. Read this file, `ROADMAP.md`, `docs/ARCHITECTURE.md`, and the active release document in `docs/releases/` before making changes.

---

## 1. Project Identity & Non-Negotiable Constraints

- **Project**: RoomWise AI — AI-powered interactive 3D interior design, spatial optimization, and immersive WebXR application (B.Tech Robotics & Artificial Intelligence academic engineering project).
- **Architecture**: Strictly **browser-native** (React, TypeScript, Vite, Three.js / React Three Fiber, WebXR, and Python/FastAPI in later releases).
- **Prohibited Dependencies**: Never introduce Unity, Unity WebGL builds, C# runtime dependencies, or Unity XR packages. Any prior Unity project is conceptual/algorithmic reference only.
- **Scope Discipline**: Implement **one release at a time** per `ROADMAP.md`. Focus initially on a polished bedroom-design experience before expanding room types.

---

## 2. Engineering Honesty & Verification Rules

Never fabricate or extrapolate:
- Test results or coverage counts
- Browser screenshots or visual verification
- FPS / performance benchmarks
- Hardware or WebXR headset validation
- Git commits, pushes, or tags
- Implemented features or AI optimization outputs

Always distinguish between:
- **Planned**: Documented and scoped, not yet built.
- **In Progress**: Actively being implemented.
- **Implemented**: Code written and building locally.
- **Verified**: Tested in automated checks and/or real browser with captured evidence.
- **Accepted**: Explicitly approved by the project owner.

---

## 3. Visual-First & Functional Completeness

- Visual quality is a primary acceptance criterion from `v0.1.0` onward.
- No plain-box placeholder furniture in any accepted visual release.
- Every visible button, control, menu, and interaction must perform its advertised behavior. Do not ship decorative or dead controls; hide or clearly label unimplemented future capabilities.

---

## 4. Canonical Coordinate & Unit System

- **Units**: Meters (`m`) everywhere in domain state and geometry.
- **Axes**:
  - `X`: Room width (`0` = West interior wall face, `width` = East interior wall face)
  - `Y`: Vertical height (`0` = Floor surface, `height` = Ceiling interior face)
  - `Z`: Room length (`0` = South interior wall face, `length` = North interior wall face)
- **Furniture Pivots**: Floor-aligned (`Y = 0` at base) with explicit real-world bounding dimensions and orientation metadata.

---

## 5. Single Authoritative State & Modularity

- Maintain a single authoritative project state (Zustand store backed by typed domain schemas).
- Three.js / React Three Fiber scene components derive from domain state; never store separate authoritative transforms inside meshes.
- Keep pure geometry/math functions decoupled from React and Three.js rendering components so they remain unit-testable and aligned with future Python backend geometry.
- Separate visual lighting realism from quantitative daylight analysis.

---

## 6. Asset & Security Rules

- Only use properly licensed assets (e.g., Poly Haven CC0, ambientCG CC0, Kenney CC0, verified CC-BY/CC0 models). Record every asset's source URL, author, license, modifications, and attribution in `docs/assets/ASSET_MANIFEST.md`.
- Bundle core demo assets locally under `frontend/public/assets/`; do not depend on external runtime asset URLs for core demos.
- Never commit secrets, `.env` files, API keys, `node_modules/`, `.venv/`, or build outputs (`dist/`).
- Keep any LLM / OpenRouter API keys strictly server-side (in `v0.6.0+`).

---

## 7. Git & Release Workflow

- **Branches**:
  - `main`: Accepted stable releases only.
  - `release/vX.Y.Z`: Active release development branch created from the latest accepted `main`.
  - `fix/*`: Targeted fixes when needed.
- **Commits**: Use Conventional Commits (`feat:`, `fix:`, `docs:`, `chore:`, `test:`, `refactor:`) in small, coherent increments.
- **Safety**: Never force-push, rewrite shared history, or run destructive resets.
- **Release Gate**: Before requesting acceptance for a release, complete linting, typecheck, tests, production build, real browser verification across target resolutions, screenshot evidence in `evidence/vX.Y.Z/`, and documentation updates (`CHANGELOG.md`, `ROADMAP.md`, `docs/releases/vX.Y.Z.md`).
- **Never merge to `main`, create a version tag, or begin the next release until the project owner explicitly accepts the current release.**

---

## 8. Execution & Verification Efficiency

- Prefer task-completion notifications (`TimerCondition` / background completion wakeups) and synchronous execution for short commands over idle fixed-duration polling.
- Continue independent documentation, analysis, or preparation work while long-running tests execute.
- Inspect actual process logs/progress before extending waits, detect genuinely stalled processes early, and never restart healthy running test suites unnecessarily.
- Use bounded timeouts and preserve complete test/E2E coverage without cutting corners.
