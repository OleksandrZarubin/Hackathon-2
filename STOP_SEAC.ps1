# SEAC — stop only the processes START_SEAC.ps1 started (PIDs from .seac-run\pids.json).
$ErrorActionPreference = 'Continue'
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$PidFile = Join-Path $Root '.seac-run\pids.json'

if (-not (Test-Path $PidFile)) { Write-Host '[SEAC] Nothing to stop (no SEAC run recorded).' -ForegroundColor Cyan; exit 0 }
$info = Get-Content $PidFile -Raw | ConvertFrom-Json

foreach ($name in 'frontend', 'backend') {
    $entry = $info.$name
    if (-not $entry) { continue }
    $proc = Get-CimInstance Win32_Process -Filter "ProcessId=$($entry.pid)" -ErrorAction SilentlyContinue
    if (-not $proc) { Write-Host "[SEAC] $name (PID $($entry.pid)) already stopped."; continue }
    # Make sure the PID still belongs to this SEAC copy, not a reused PID of another program.
    $mine = $proc.Name -like "$($entry.exe)*" -and (
        ($name -eq 'backend' -and $proc.CommandLine -like '*uvicorn*app.main:app*') -or
        ($name -eq 'frontend' -and $proc.CommandLine -like '*vite*preview*'))
    if (-not $mine) { Write-Host "[SEAC] PID $($entry.pid) is no longer the SEAC $name; left untouched." -ForegroundColor Yellow; continue }
    & taskkill /PID $entry.pid /T /F 2>$null | Out-Null
    Write-Host "[SEAC] Stopped $name (PID $($entry.pid), port $($entry.port))." -ForegroundColor Cyan
}
Remove-Item $PidFile -Force
