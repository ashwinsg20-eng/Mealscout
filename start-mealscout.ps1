<#
  Start every MealScout service with one command (Windows PowerShell 5.1+):

      powershell -ExecutionPolicy Bypass -File .\start-mealscout.ps1

  Starts, each in its own window and only if not already running:
    1. Local MongoDB    127.0.0.1:27017  (backend/local-mongo.mjs, data kept in backend/.local-mongo-data)
    2. Python AI        127.0.0.1:8000   (ai-service, uvicorn)
    3. Backend API      localhost:5000   (backend, npm run dev)
    4. Frontend (Vite)  localhost:5173   (frontend, npm run dev)
  Then checks each health endpoint and opens the site. Each service's output is also written to logs\<service>.log.

  Options:
    -NoBrowser   don't open the browser at the end
    -Stop        stop the MealScout services listening on these ports
#>
param([switch]$NoBrowser, [switch]$Stop)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$backend = Join-Path $root 'backend'
$ai = Join-Path $root 'ai-service'
$frontend = Join-Path $root 'frontend'

function Test-Port([int]$port) {
  [bool](Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)
}

function Wait-Url([string]$name, [string]$url, [int]$seconds = 60) {
  $deadline = (Get-Date).AddSeconds($seconds)
  while ((Get-Date) -lt $deadline) {
    try {
      $r = Invoke-WebRequest -UseBasicParsing -Uri $url -TimeoutSec 3
      if ($r.StatusCode -eq 200) { Write-Host "  [OK]   $name  $url" -ForegroundColor Green; return $true }
    } catch { Start-Sleep -Milliseconds 800 }
  }
  Write-Host "  [FAIL] $name did not answer at $url within $seconds s - check its window for errors." -ForegroundColor Red
  return $false
}

function Wait-Port([string]$name, [int]$port, [int]$seconds = 90) {
  $deadline = (Get-Date).AddSeconds($seconds)
  while ((Get-Date) -lt $deadline) {
    if (Test-Port $port) { Write-Host "  [OK]   $name  port $port" -ForegroundColor Green; return $true }
    Start-Sleep -Milliseconds 800
  }
  Write-Host "  [FAIL] $name is not listening on port $port after $seconds s - check its window." -ForegroundColor Red
  return $false
}

function Start-Service2([string]$name, [int]$port, [string]$dir, [string]$command) {
  if (Test-Port $port) { Write-Host "  [SKIP] $name already running on port $port" -ForegroundColor DarkGray; return }
  Write-Host "  Starting $name ..." -ForegroundColor Cyan
  $title = "MealScout - $name"
  $logDir = Join-Path $root 'logs'
  New-Item -ItemType Directory -Force -Path $logDir | Out-Null
  $log = Join-Path $logDir (($name -replace '[^A-Za-z]', '').ToLower() + '.log')
  Remove-Item -LiteralPath $log -ErrorAction SilentlyContinue
  # Output goes to the window AND logs\<service>.log (overwritten on each start).
  Start-Process powershell -WorkingDirectory $dir -ArgumentList '-NoExit', '-NoProfile', '-Command', "`$Host.UI.RawUI.WindowTitle = '$title'; $command 2>&1 | ForEach-Object { `$_; Add-Content -LiteralPath '$log' -Value `$_ -Encoding UTF8 }" | Out-Null
}

if ($Stop) {
  # Kill the whole process tree from the top-most wrapper (npm / cmd / node --watch / mongodb-memory-server),
  # otherwise a file watcher simply restarts the server after its child is killed.
  foreach ($port in 5173, 5000, 8000, 27017) {
    Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue |
      Select-Object -ExpandProperty OwningProcess -Unique |
      ForEach-Object {
        $top = Get-CimInstance Win32_Process -Filter "ProcessId=$_"
        while ($top) {
          $parent = Get-CimInstance Win32_Process -Filter "ProcessId=$($top.ParentProcessId)" -ErrorAction SilentlyContinue
          if ($parent -and $parent.Name -in @('node.exe', 'cmd.exe', 'python.exe')) { $top = $parent } else { break }
        }
        Write-Host "Stopping port $port (process tree from PID $($top.ProcessId))"
        & taskkill.exe /PID $top.ProcessId /T /F | Out-Null
      }
  }
  return
}

# ---- prerequisites (no reinstall unless something is missing) ----
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Node.js is not on PATH. Install Node 20.19+ and reopen the terminal.' }
$py = Join-Path $ai '.venv\Scripts\python.exe'
if (-not (Test-Path $py)) { throw "Python venv missing: $py. Create it once: cd ai-service; python -m venv .venv; .\.venv\Scripts\pip install -r requirements.txt" }
foreach ($d in $backend, $frontend) {
  if (-not (Test-Path (Join-Path $d 'node_modules'))) { Write-Host "node_modules missing in $d - running npm install once" -ForegroundColor Yellow; Push-Location $d; npm install; Pop-Location }
}
if (-not (Test-Path (Join-Path $backend '.env'))) { throw 'backend/.env is missing (copy backend/.env.example and fill it in).' }
# Optional: local OCR for the Smart Bill Scanner (manual bill entry works without it). Never installed automatically.
if (-not (Test-Path (Join-Path $ai '.venv\Lib\site-packages\rapidocr'))) {
  Write-Host "Note: Bill Scanner OCR is not installed (manual entry still works). Install once:  cd ai-service; .\.venv\Scripts\pip install -r requirements-ocr.txt" -ForegroundColor Yellow
}

Write-Host "`nMealScout: starting services" -ForegroundColor White

# 1. MongoDB (a system MongoDB service on 27017 is used as-is if present)
Start-Service2 'MongoDB' 27017 $backend 'node local-mongo.mjs'
if (-not (Wait-Port 'MongoDB' 27017 120)) { return }

# 2. Python AI service
$aiEnv = if (Test-Path (Join-Path $ai '.env')) { ' --env-file .env' } else { '' }
Start-Service2 'AI service' 8000 $ai ".\.venv\Scripts\python.exe -m uvicorn main:app --port 8000$aiEnv"

# 3. Backend API (needs MongoDB; reads AI service URL from backend/.env)
Start-Service2 'Backend API' 5000 $backend 'npm run dev'

# 4. Frontend
Start-Service2 'Frontend' 5173 $frontend 'npm run dev'

Write-Host "`nChecking health ..." -ForegroundColor White
$ok = (Wait-Url 'AI service ' 'http://127.0.0.1:8000/health' 90)
$ok = (Wait-Url 'Backend API' 'http://localhost:5000/api/health' 90) -and $ok
$ok = (Wait-Url 'Frontend   ' 'http://localhost:5173/' 90) -and $ok
$ok = (Wait-Url 'API via Vite proxy (DB)' 'http://localhost:5173/api/recipes?limit=1' 60) -and $ok

if ($ok) {
  Write-Host "`nAll services are up:  http://localhost:5173/   (Bill Scanner: http://localhost:5173/cart , Cook Yourself: http://localhost:5173/deals?tab=cook)" -ForegroundColor Green
  Write-Host "Stop everything with:  .\start-mealscout.ps1 -Stop" -ForegroundColor DarkGray
  if (-not $NoBrowser) { Start-Process 'http://localhost:5173/' }
} else {
  Write-Host "`nSome services failed. Read the red lines above and the error in that service's window." -ForegroundColor Red
}
