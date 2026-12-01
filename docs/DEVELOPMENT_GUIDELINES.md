# RoomWise AI — Development Guidelines

## 1. Code Standards

- **TypeScript Strict Mode**: Enable `"strict": true`, `"noUnusedLocals": true`, `"noUnusedParameters": true`, and `"noUncheckedIndexedAccess": true` where practical. Avoid `any`.
- **Modular Files**: Keep components and helpers focused and concise. Extract shared math/geometry utilities rather than duplicating logic across scene components.
- **Resource Management in Three.js**:
  - Use `THREE.SRGBColorSpace` for color textures and `THREE.NoColorSpace` (linear) for roughness/normal/AO maps.
  - Configure `ACESFilmicToneMapping` with balanced exposure.
  - Reuse loaded GLTF assets cleanly (`useGLTF` / `SkeletonUtils` or instancing where appropriate) and dispose procedural geometries/textures on unmount.
- **No Dead UI**: Never render buttons, tabs, or toggles that do nothing. If a panel area represents a future workflow, keep the active UI clean and focused on currently functional tools.

---

## 2. Dependency Management

- Inspect stable versions and React/Three/R3F peer dependency compatibility before installing packages.
- Commit `package-lock.json` for reproducible installs.
- Avoid alpha, beta, experimental, or WebGPU-only packages unless explicitly approved.

---

## 3. Asset Pipeline & Attribution

- Every 3D model, texture set, and HDRI added to `frontend/public/assets/` must be logged in `docs/assets/ASSET_MANIFEST.md` with:
  - Asset ID & local path
  - Original source URL & author
  - License (e.g., CC0, CC-BY 4.0)
  - Attribution text (if required by license)
  - Normalization notes (dimensions in meters, pivot alignment, polycount)
- Optimize textures and GLBs so total bundle/payload stays fast for web loading while preserving visual fidelity.

---

## 4. Security & Reliability

- Wrap WebGL `<Canvas>` in a dedicated React ErrorBoundary plus WebGL context-loss handler so GPU/driver errors fail gracefully with an informative recovery UI.
- Validate all external JSON imports and AI-generated commands at runtime with strict schema validation (e.g., Zod on frontend, Pydantic on backend).
- Never expose server credentials or API keys to client bundles.

---

## 5. Git Workflow

1. Branch `release/vX.Y.Z` from accepted `main`.
2. Commit logically scoped changes with Conventional Commits.
3. Run full quality gates (`lint`, `typecheck`, `test`, `build`) + browser verification + screenshots.
4. Update release documentation and push `release/vX.Y.Z`.
5. Wait for explicit acceptance from the project owner before merging into `main` and tagging `vX.Y.Z`.
