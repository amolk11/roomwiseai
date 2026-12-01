# RoomWise AI — Testing Strategy

## 1. Quality Gates Per Release

Every release must pass the following gates applicable to its scope before requesting acceptance:

1. **Static Analysis**: ESLint + TypeScript compiler (`tsc --noEmit`).
2. **Unit & Component Tests**: Vitest + React Testing Library covering pure geometry, state store, domain validators, and UI interactions.
3. **Production Build**: `npm run build` completes with zero errors and clean asset bundling.
4. **Real Browser & Visual Verification**: Playwright (or browser automation) against the built/previewed app at:
   - `1280 × 720` (laptop/compact desktop)
   - `1920 × 1080` (standard desktop)
   - `2560 × 1440` (when supported/verifiable)
5. **Runtime Diagnostics Check**: Zero uncaught page errors, zero console errors, zero failed local asset HTTP requests (`404`/`500`).
6. **Backend & Cross-Language Parity (`v0.5.0+`)**: Pytest suite + shared JSON fixture verification between TypeScript and Python geometry engines.

---

## 2. Visual Verification Evidence

Store captured screenshots and a verification summary under `evidence/vX.Y.Z/`:
- Default view, close-up, top-down view, camera orbit states, UI controls, and multi-resolution captures.
- Report exact hardware, browser, WebGL renderer string, and observed frame times/FPS where measured.
- If headless/software rendering differs from hardware GPU rendering, explicitly state which renderer produced the evidence.

---

## 3. Release Acceptance Standard

Tests must never be weakened or skipped to pass a gate. Any known limitation or unverified condition (for example, absence of physical VR headset hardware during WebXR smoke checks) must be documented transparently in `docs/releases/vX.Y.Z.md`.
