# Changelog

All notable changes to **RoomWise AI** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [Unreleased]

- Future milestones (`v0.2.0` Interactive Interior Editor onward) remain `planned`.

---

## [0.1.0] - 2026-12-01 *(verified on `release/v0.1.0`; awaiting acceptance)*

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
