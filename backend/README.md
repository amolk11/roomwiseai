# RoomWise AI — FastAPI Conversational AI Backend (`v0.6.0`)

Stateless Python 3.12 + FastAPI orchestration service for **RoomWise AI**. It isolates `OPENROUTER_API_KEY` server-side, enforces bounded tool-calling budgets, and emits typed semantic design proposals validated by the frontend's authoritative TypeScript spatial (`src/spatial/`) and Web Worker optimization (`src/optimization/`) engines.

> **Security Notice**: This local backend is unauthenticated and binds to `127.0.0.1` by default for local development and academic demonstration. It is **not intended for unauthenticated public internet exposure**.

---

## 1. Local Windows PowerShell Setup

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements-dev.txt
Copy-Item .env.example .env
```

Edit `backend/.env` locally (never commit `backend/.env`):
- `OPENROUTER_API_KEY`: Your OpenRouter API key (leave empty to run mocked tests or browser-local Offline Demo Mode).
- `OPENROUTER_MODEL`: Configurable OpenRouter model slug (e.g., `openai/gpt-4o-mini` or another tool-capable model).
- `OPENROUTER_REQUIRE_PARAMETERS=true`: Ensures OpenRouter routes only to providers supporting `tools` / `response_format`.

Start the backend server:

```powershell
cd backend
.\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000
```

Start the frontend in a second terminal (the frontend also works standalone in **Offline Demo Mode** without the backend):

```powershell
cd frontend
npm run dev
```

---

## 2. API Endpoints

- `GET /api/v1/health`: Returns `{ status, providerConfigured, model, offlineDemoAvailable, contractVersion }`.
- `POST /api/v1/assistant/chat`: Accepts `AssistantRequest` (`requestId`, `contractVersion`, `message`, `mode`, bounded `history <= 8`, sanitized `roomContext`) and returns `AssistantResponse` (`citedMetrics`, `proposals`, `warnings`, optional `usage`).
- `POST /api/v1/assistant/offline-demo`: Deterministic rule-based offline router for contract testing.

---

## 3. Automated Testing & Linting

```powershell
cd backend
.\.venv\Scripts\ruff.exe check app tests
.\.venv\Scripts\ruff.exe format --check app tests
.\.venv\Scripts\pytest.exe -v --cov=app --cov-report=term-missing
```

Live OpenRouter smoke tests are opt-in only and skipped by default in CI:

```powershell
$env:RUN_LIVE_OPENROUTER_TESTS="1"
.\.venv\Scripts\pytest.exe -v -m live_openrouter
```

