# SEAC — one-time setup: Python venv, backend deps, frontend deps, production build.
# Usage: powershell -ExecutionPolicy Bypass -File .\SETUP_SEAC.ps1
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$Backend = Join-Path $Root 'backend'
$Frontend = Join-Path $Root 'frontend'

function Fail($msg) { Write-Host "[SEAC] ERROR: $msg" -ForegroundColor Red; exit 1 }
function Info($msg) { Write-Host "[SEAC] $msg" -ForegroundColor Cyan }

# 1. Tools
$py = Get-Command python -ErrorAction SilentlyContinue
if (-not $py) { $py = Get-Command py -ErrorAction SilentlyContinue }
if (-not $py) { Fail 'Python 3.11+ not found. Install from https://www.python.org/downloads/ (tick "Add to PATH").' }
$pyVer = & $py.Source -c "import sys;print('%d.%d'%sys.version_info[:2])"
if ([version]$pyVer -lt [version]'3.11') { Fail "Python $pyVer found, 3.11+ required." }
Info "Python $pyVer"
$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) { Fail 'Node.js 20+ not found. Install from https://nodejs.org/' }
$nodeMajor = [int]((& node --version).TrimStart('v').Split('.')[0])
if ($nodeMajor -lt 20) { Fail "Node.js $(& node --version) found, 20+ required." }
if (-not (Get-Command npm -ErrorAction SilentlyContinue)) { Fail 'npm not found (it ships with Node.js).' }
Info "Node.js $(& node --version)"

# 2. Backend venv + deps
$VenvPy = Join-Path $Backend '.venv\Scripts\python.exe'
if (-not (Test-Path $VenvPy)) {
    Info 'Creating backend\.venv ...'
    & $py.Source -m venv (Join-Path $Backend '.venv')
    if ($LASTEXITCODE -ne 0) { Fail 'Could not create the virtual environment.' }
}
Info 'Installing backend dependencies ...'
& $VenvPy -m pip install --disable-pip-version-check -q -r (Join-Path $Backend 'requirements-dev.txt')
if ($LASTEXITCODE -ne 0) { Fail 'pip install failed (see messages above).' }

# 3. Frontend deps
Info 'Installing frontend dependencies (npm ci) ...'
Push-Location $Frontend
try {
    & npm ci --include=dev --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { Fail 'npm ci failed. If the error is EPERM, run STOP_SEAC.bat and close other SEAC dev servers, then retry.' }
} finally { Pop-Location }

# 4. Runtime assets
$required = @(
    'frontend\public\models\school_web.glb', 'frontend\public\models\school_web_lite.glb',
    'frontend\public\models\residential_web.glb', 'frontend\public\models\residential_web_lite.glb',
    'frontend\public\models\hospital_web.glb', 'frontend\public\models\hospital_web_lite.glb',
    'data\ml\model\isolation_forest.joblib', 'data\ml\model\model_metadata.json'
)
$missing = $required | Where-Object { -not (Test-Path (Join-Path $Root $_)) }
if ($missing) { Fail ("Missing runtime assets:`n  " + ($missing -join "`n  ")) }
Info 'All 6 GLB models and the Isolation Forest model are present.'

# 5. Production build
Info 'Building the production frontend ...'
Push-Location $Frontend
try {
    & npm run build
    if ($LASTEXITCODE -ne 0) { Fail 'Frontend build failed.' }
} finally { Pop-Location }

Info 'Setup complete. Run START_SEAC.bat to launch SEAC.'
