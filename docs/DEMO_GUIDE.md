# RoomWise AI — 5-Minute Academic Demonstration Guide

## 1. Startup Procedure

### Windows PowerShell One-Command Launcher (Recommended)
From the repository root:

```powershell
.\scripts\start-demo.ps1
```

This starts:
- **FastAPI AI Backend**: `http://127.0.0.1:8000` (if `backend/.venv` exists; works with `OPENROUTER_API_KEY` in `backend/.env` or safely falls back when unconfigured)
- **Frontend Studio**: `http://localhost:5173`

For **Offline-Only Demo** (no backend process required):

```powershell
.\scripts\start-demo.ps1 -OfflineOnly
```

### Manual Fallback Commands
- Terminal 1 (Backend, optional): `cd backend; .\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000`
- Terminal 2 (Frontend): `cd frontend; npm run dev`

---

## 2. Five-Minute Demonstration Sequence

1. **Realistic Bedroom Overview**: Open `http://localhost:5173` to display **Modern Oak Bedroom** (`4.80 × 4.20 × 2.80 m`), camera-facing dollhouse cutaway, PBR wood planks, HDRI reflections, and soft shadows.
2. **Camera & Views**: Switch between `Dollhouse`, `Top-Down`, `Room View`, `Fit Room`, and `Reset`.
3. **Interactive Furniture Editing**: Select any floor item (`Select` / `Move` / `Rotate` gizmos or `X / Z / Yaw` inspector fields), move it, and demonstrate `Undo` / `Redo` (`Ctrl+Z` / `Ctrl+Y`).
4. **Parametric Architecture**: Edit room `Width`, `Length`, `Height`, or `Wall Thick` on the `Room` tab and click `Apply Changes`, or add/edit doors and windows across walls.
5. **Spatial Intelligence Analysis**: Click **Demo → Scenario B — Spatial Problem Bedroom**, then toggle **Analyze** (`Analysis` tab). Point out the SAT collision highlights, doorway obstruction warnings, `0.10 m` walkable floor grid, and `0.22 m` human-radius BFS paths.
6. **Conversational AI Assistant**: Click **Assistant** (`AI` tab). Demonstrate either **Offline Demo Mode** or **Online AI Mode** (`openai/gpt-4o-mini` via FastAPI) using the clickable prompt chips:
   - *Explain the spatial problems in my room.* -> Inspect grounded metric cards (`Overall Spatial Score`, `Blocking Collisions`, doorway clear depth).
   - *Improve circulation without moving my bed.* -> Show the interpreted `Clear Circulation Priority` + locked `Queen Bed` proposal.
7. **Layout Optimization**: Click **Authorize & Run Optimizer**, show the off-thread Web Worker progress (`1200` evals without freezing 3D orbit), click **Preview** on ranked `Option #1`, then **Confirm & Apply** (`Ctrl+Z` undoes atomically).
8. **Interior Appearance Customization**: Open the **Design** tab (`Right Inspector`), switch Floor Finish (`Dark Wood`), Wall Paint (`Sage Green`), and Lighting (`Warm Evening` + Intensity / Practical Lamps toggle).
9. **First-Person Walkthrough**: Click **Walkthrough** on the top toolbar to enter `1.65 m` eye-height inside the room with full walls and ceiling restored. Navigate with `WASD` (`Shift` to move faster), look around via click/drag, demonstrate sliding against walls/bed without tunneling, then click **Exit Walkthrough** (or press `Esc` + Exit) to restore Studio controls.
10. **WebXR VR Status & Fallback**: Click **WebXR** to show `navigator.xr` capability status and `Enter VR` (for compatible headsets with trigger teleportation and snap turn) alongside the **Desktop Walkthrough (Fallback)** button.
11. **Presentation & Project Export**: Open the **Project** tab (`Right Inspector`) -> click **Export JSON** (validated schema `1.1.0` with appearance settings) and **Export PNG** (or **Present → Screenshot**).

---

## 3. Troubleshooting

- **Backend unreachable / OpenRouter key missing**: Toggle **Offline Demo** inside the Assistant workspace; all deterministic prompts, spatial analysis, Web Worker optimization, Walkthrough, Appearance, and JSON I/O run 100% locally in the browser.
- **VR headset unavailable**: WebXR modal clearly reports `Unavailable` on desktop laptops; click **Desktop Walkthrough (Fallback)** to walk inside the designed room immediately.
- **Walkthrough spawn blocked**: If all floor area is blocked by furniture conflicts, Walkthrough safely returns to Studio with a warning; run **Optimize** or move conflicting items first.
