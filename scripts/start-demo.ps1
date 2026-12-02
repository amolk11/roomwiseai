param(
    [switch]$OfflineOnly
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $PSScriptRoot
$FrontendDir = Join-Path $RepoRoot "frontend"
$BackendDir = Join-Path $RepoRoot "backend"

Write-Host "=== RoomWise AI Studio Startup ===" -ForegroundColor Cyan

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Error "Node.js is required but was not found on PATH."
    exit 1
}

if (-not (Test-Path (Join-Path $FrontendDir "node_modules"))) {
    Write-Error "frontend/node_modules not found. Run 'cd frontend; npm ci' first."
    exit 1
}

$backendProc = $null
if (-not $OfflineOnly) {
    $venvPython = Join-Path $BackendDir ".venv\Scripts\python.exe"
    $envFile = Join-Path $BackendDir ".env"
    if (Test-Path $venvPython) {
        if (-not (Test-Path $envFile)) {
            Write-Host "[Info] backend/.env not found; starting backend without OpenRouter key (Offline/Mocked health only)." -ForegroundColor Yellow
        }
        Write-Host "[Backend] Starting FastAPI on http://127.0.0.1:8000 ..." -ForegroundColor Green
        $backendProc = Start-Process -FilePath $venvPython -ArgumentList "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8000" -WorkingDirectory $BackendDir -PassThru
    } else {
        Write-Host "[Info] backend/.venv not found; continuing in frontend-only Offline Demo Mode." -ForegroundColor Yellow
    }
} else {
    Write-Host "[Mode] Offline-only startup requested; skipping FastAPI backend." -ForegroundColor Yellow
}

Write-Host ""
Write-Host "Application URL: http://localhost:5173" -ForegroundColor Cyan
Write-Host "Press Ctrl+C in this window to stop the demo." -ForegroundColor DarkGray
Write-Host ""

Push-Location $FrontendDir
try {
    npm run dev -- --host 127.0.0.1 --port 5173
} finally {
    Pop-Location
    if ($backendProc -and -not $backendProc.HasExited) {
        Write-Host "[Backend] Stopping local FastAPI backend (PID $($backendProc.Id))..." -ForegroundColor Yellow
        Stop-Process -Id $backendProc.Id -Force -ErrorAction SilentlyContinue
    }
}
