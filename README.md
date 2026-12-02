# RoomWise AI

**RoomWise AI** is a browser-native, AI-powered 3D interior design, spatial optimization, and immersive WebXR studio developed as a B.Tech Robotics and Artificial Intelligence academic engineering project.

> **Current Status**: **RoomWise AI MVP (`v0.7.0`–`v1.0.0` feature-complete on `release/v0.6.0`)**. See [`docs/DEMO_GUIDE.md`](./docs/DEMO_GUIDE.md), [`ROADMAP.md`](./ROADMAP.md), and [`CHANGELOG.md`](./CHANGELOG.md).

---

## Implemented MVP Features

- **Conversational AI Interior Design Agent**: Stateless Python 3.12 + FastAPI + OpenRouter backend (`ADR-003`) with `15` allowlisted tools, server-side `OPENROUTER_API_KEY` isolation, semantic spatial target resolution, detached previews, single-Undo `ApplyAssistantBatchCommand`, AI-triggered Web Worker optimization, and browser-local **Offline Demo Mode**.
- **Desktop First-Person Walkthrough (`1.65 m` Eye Height)**: Frame-rate-independent `WASD` + `Shift` + Mouse-look navigation inside a fully enclosed room (all four walls + ceiling restored), anti-tunneling collision resolution against solid furniture and room boundaries (`src/spatial/walkthroughCollision.ts`), `Reset Viewpoint`, and clean camera restoration.
- **Native WebXR Virtual Reality**: Browser `navigator.xr` capability check, `Enter VR` session management (`immersive-vr`), collision-aware controller teleportation reticle & thumbstick snap turning (`30°`), clean session exit, and automatic **Desktop Walkthrough (Fallback)** when no VR headset is present.
- **Interior Customization (Design Tab)**: Selectable floor finishes (`Natural Oak`, `Light Wood`, `Dark Wood`, `Neutral Tile`), wall & ceiling color palettes + custom pickers, visual lighting presets (`Daylight`, `Warm Evening`, `Neutral Studio`), light intensity slider, practical lamp toggles, `Reset Appearance`, and Undo/Redo support.
- **Project Management & Demo Scenarios (Project & Demo Menus)**: Project renaming, `New Room`, browser-local autosave + explicit `Save`, schema-validated JSON `Export` / `Import` (with confirmation and zero secrets), WebGL `Export PNG` screenshot capture (Studio & Presentation Mode), and three reusable demonstration scenarios (`Scenario A — Modern Oak Bedroom`, `Scenario B — Spatial Problem Bedroom`, `Scenario C — Customized Evening Suite`).
- **Intelligent Layout Optimization (`v0.5.0`) & Spatial Engine (`v0.4.0`)**: Client-side Web Worker optimizer (`ADR-002`, $U = 0.30E + 0.25S + 0.20C + 0.10L + 0.15P$), 2D OBB + Y-interval SAT collision detection, `0.10 m` 4-connected BFS circulation, heuristic ergonomic scorecard, parametric multi-wall room architecture (`v0.3.0`), interactive gizmo editor (`v0.2.0`), and PBR visual foundation (`v0.1.0`).

---

## Quick Start

### One-Command Startup (Windows PowerShell)

```powershell
.\scripts\start-demo.ps1
```

Offline-only startup (no backend required):

```powershell
.\scripts\start-demo.ps1 -OfflineOnly
```

- **Application URL**: `http://localhost:5173`
- **Optional Online AI Setup**: Copy `backend/.env.example` to `backend/.env` and set `OPENROUTER_API_KEY` and `OPENROUTER_MODEL` (default `openai/gpt-4o-mini`).
- **Manual Fallback**:
  - Backend: `cd backend; .\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000`
  - Frontend: `cd frontend; npm run dev`

---

## Walkthrough & WebXR Controls

- **Walkthrough**: `W/A/S/D` move (`Shift` faster), click or drag to look around, `Esc` releases pointer lock, toolbar/HUD provides `Reset Viewpoint` and `Exit Walkthrough`.
- **WebXR**: Requires a WebXR-capable browser (`HTTPS` or `localhost`) and `immersive-vr` runtime/headset; desktop laptops without VR hardware automatically fall back to **Desktop Walkthrough**.

---

## Known Limitations

- **Physical VR Headset**: Hardware headset session entry & controller ergonomics are capability-dependent; verified on desktop via `navigator.xr` capability checks and fallback flows rather than physical HMD testing.
- **Artistic Lighting**: `Daylight`, `Warm Evening`, and `Neutral Studio` adjust artistic visual lighting rather than simulating physical circadian lux.
- **Local Unauthenticated Backend**: FastAPI binds to `127.0.0.1` for local academic demonstration and is not intended for public internet deployment.

---

## Quality & Documentation Links

- [5-Minute Academic Demo Guide](./docs/DEMO_GUIDE.md)
- [Backend Setup & Security Guide](./backend/README.md)
- [ADR-003: Conversational AI Orchestration](./docs/decisions/ADR-003-conversational-ai-orchestration.md)
- [Architecture](./docs/ARCHITECTURE.md) | [Roadmap](./ROADMAP.md) | [Changelog](./CHANGELOG.md)
