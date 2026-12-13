# SEAC — start backend (FastAPI :8000) and production frontend (vite preview :5179), open the Demo page.
# Usage: powershell -ExecutionPolicy Bypass -File .\START_SEAC.ps1 [-NoBrowser]
param([switch]$NoBrowser, [int]$BackendPort = 8000, [int]$FrontendPort = 5179)
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Backend = Join-Path $Root 'backend'
$Frontend = Join-Path $Root 'frontend'
$RunDir = Join-Path $Root '.seac-run'
$PidFile = Join-Path $RunDir 'pids.json'
$VenvPy = Join-Path $Backend '.venv\Scripts\python.exe'
$ViteJs = Join-Path $Frontend 'node_modules\vite\bin\vite.js'
$Dist = Join-Path $Frontend 'dist\index.html'

function Info($msg) { Write-Host "[SEAC] $msg" -ForegroundColor Cyan }
function Fail($msg) { Write-Host "[SEAC] ERROR: $msg" -ForegroundColor Red; Stop-Started; exit 1 }
$started = @()
function Stop-Started { foreach ($p in $script:started) { try { & taskkill /PID $p.Id /T /F 2>$null | Out-Null } catch {} }; if (Test-Path $PidFile) { Remove-Item $PidFile -Force } }

# 1. Prerequisites (no installing on every start)
if (-not (Test-Path $VenvPy)) { Write-Host '[SEAC] Not set up yet. Running SETUP_SEAC.ps1 first ...' -ForegroundColor Yellow; & (Join-Path $Root 'SETUP_SEAC.ps1'); if ($LASTEXITCODE -ne 0) { exit 1 } }
if (-not (Test-Path $ViteJs)) { Fail 'frontend\node_modules is missing. Run SETUP_SEAC.ps1.' }
if (-not (Test-Path $Dist)) { Fail 'frontend\dist is missing. Run SETUP_SEAC.ps1 (it builds the frontend).' }
$node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $node) { Fail 'Node.js not found in PATH.' }

# 2. Ports
if (Test-Path $PidFile) { Info 'A previous SEAC run is recorded; stopping it first ...'; & (Join-Path $Root 'STOP_SEAC.ps1') }
foreach ($port in $BackendPort, $FrontendPort) {
    $busy = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($busy) {
        $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$($busy.OwningProcess)"
        Fail "Port $port is in use by PID $($busy.OwningProcess) ($($proc.Name)). Close that program or run STOP_SEAC.bat."
    }
}
New-Item -ItemType Directory -Force $RunDir | Out-Null

# 3. Backend
Info "Starting backend on http://127.0.0.1:$BackendPort ..."
$be = Start-Process -FilePath $VenvPy -ArgumentList @('-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', "$BackendPort") `
    -WorkingDirectory $Backend -WindowStyle Hidden -PassThru `
    -RedirectStandardOutput (Join-Path $RunDir 'backend.out.log') -RedirectStandardError (Join-Path $RunDir 'backend.err.log')
$started += $be
$ok = $false
for ($i = 0; $i -lt 60; $i++) {
    Start-Sleep -Milliseconds 500
    if ($be.HasExited) { Fail ("Backend exited. Log:`n" + (Get-Content (Join-Path $RunDir 'backend.err.log') -Tail 20 | Out-String)) }
    try { $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 "http://127.0.0.1:$BackendPort/health"; if ($r.StatusCode -eq 200) { $ok = $true; break } } catch {}
}
if (-not $ok) { Fail 'Backend did not become ready within 30 s (see .seac-run\backend.err.log).' }
Info 'Backend ready.'

# 4. Frontend: production build served by vite preview (SPA routes + /api proxy to the backend)
Info "Starting frontend on http://localhost:$FrontendPort ..."
$env:VITE_PROXY_TARGET = "http://127.0.0.1:$BackendPort"
$fe = Start-Process -FilePath $node -ArgumentList @("`"$ViteJs`"", 'preview', '--port', "$FrontendPort", '--strictPort', '--host', '127.0.0.1') `
    -WorkingDirectory $Frontend -WindowStyle Hidden -PassThru `
    -RedirectStandardOutput (Join-Path $RunDir 'frontend.out.log') -RedirectStandardError (Join-Path $RunDir 'frontend.err.log')
$started += $fe
$ok = $false
for ($i = 0; $i -lt 60; $i++) {
    Start-Sleep -Milliseconds 500
    if ($fe.HasExited) { Fail ("Frontend exited. Log:`n" + (Get-Content (Join-Path $RunDir 'frontend.err.log') -Tail 20 | Out-String)) }
    try { $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 "http://127.0.0.1:$FrontendPort/api/v1/objects"; if ($r.StatusCode -eq 200) { $ok = $true; break } } catch {}
}
if (-not $ok) { Fail 'Frontend did not become ready within 30 s (see .seac-run\frontend.err.log).' }

@{ backend = @{ pid = $be.Id; port = $BackendPort; exe = 'python' }; frontend = @{ pid = $fe.Id; port = $FrontendPort; exe = 'node' }; root = $Root } |
    ConvertTo-Json | Set-Content -Encoding UTF8 $PidFile

$url = "http://localhost:$FrontendPort/demo?api=http"
Write-Host ''
Write-Host '  SEAC is running' -ForegroundColor Green
Write-Host "  Demo:     $url"
Write-Host "  API:      http://127.0.0.1:$BackendPort/docs"
Write-Host "  Logs:     $RunDir"
Write-Host '  Stop:     STOP_SEAC.bat'
Write-Host ''
if (-not $NoBrowser) { Start-Process $url }
