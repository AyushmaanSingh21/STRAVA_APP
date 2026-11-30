<#
.SYNOPSIS
  One-command local API validation without a paid Strava API.

.DESCRIPTION
  Builds the backend + cmd/fakestrava + cmd/apismoke, starts the fake Strava
  (and fake Gemini) on :5055, starts the backend on :5099 pointed at it, runs
  the full apismoke suite, then stops both processes.

  SAFETY: the Mongo URI from backend-go/.env is rewritten to the database
  "strava_test" (override with -TestDb). Your real data (database "test" or
  whatever your URI names) is never touched; the script aborts if the
  rewritten URI does not resolve to the test database. Drop strava_test from
  Atlas any time.

.PARAMETER RealGemini
  Use your real GEMINI_API_KEY instead of the fake Gemini (spends quota).

.PARAMETER NoDump
  Ignore strava-data-dump.json and use the fake's synthetic athlete (what a
  fresh clone without the private dump gets).

.PARAMETER Keep
  Leave the backend + fake Strava running after the suite (for manual
  testing / the frontend). Stop them later with: Get-Process app-test,fakestrava | Stop-Process

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File backend-go\scripts\test-local.ps1
#>
param(
  [string]$TestDb = "strava_test",
  [switch]$RealGemini,
  [switch]$Keep,
  [switch]$NoDump,
  [int]$Port = 5099,
  [int]$FakePort = 5055
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot          # backend-go/
$bin = Join-Path $root ".bin"
New-Item -ItemType Directory -Force $bin | Out-Null

if ($TestDb -eq "test" -or $TestDb -eq "") { throw "Refusing to use '$TestDb' as the test database (that is the production default)." }

# ---- load .env (KEY=VALUE lines) ----
$envFile = Join-Path $root ".env"
if (-not (Test-Path $envFile)) { throw "backend-go/.env not found (needs MONGODB_URI)." }
$vars = @{}
foreach ($line in Get-Content $envFile) {
  if ($line -match '^\s*#' -or $line -notmatch '=') { continue }
  $k, $v = $line -split '=', 2
  $vars[$k.Trim()] = $v.Trim().Trim('"').Trim("'")
}
$uri = $vars["MONGODB_URI"]
if (-not $uri) { throw "MONGODB_URI missing from .env" }

# ---- force the test database ----
$m = [regex]::Match($uri, '^(mongodb(?:\+srv)?://[^/]+)(?:/([^?]*))?(\?.*)?$')
if (-not $m.Success) { throw "Could not parse MONGODB_URI shape." }
$realDb = if ($m.Groups[2].Value) { $m.Groups[2].Value } else { "test" }
if ($realDb -eq $TestDb) { throw "Your .env already points at '$TestDb'; pick a different -TestDb so tests never share a DB with the app." }
$testUri = $m.Groups[1].Value + "/" + $TestDb + $m.Groups[3].Value
Write-Host "Mongo: real db '$realDb' untouched -> tests use db '$TestDb'" -ForegroundColor Cyan

# ---- build ----
Push-Location $root
try {
  go build -o (Join-Path $bin "app-test.exe") ./cmd/server;     if ($LASTEXITCODE) { throw "build server failed" }
  go build -o (Join-Path $bin "fakestrava.exe") ./cmd/fakestrava; if ($LASTEXITCODE) { throw "build fakestrava failed" }
  go build -o (Join-Path $bin "apismoke.exe") ./cmd/apismoke;     if ($LASTEXITCODE) { throw "build apismoke failed" }
} finally { Pop-Location }

# ---- start fake Strava ----
$logDir = Join-Path $bin "logs"; New-Item -ItemType Directory -Force $logDir | Out-Null
$fake = Start-Process -FilePath (Join-Path $bin "fakestrava.exe") `
  -ArgumentList "-addr", ":$FakePort", "-dump", $(if ($NoDump) { "none" } else { Join-Path $root "strava-data-dump.json" }) `
  -RedirectStandardOutput (Join-Path $logDir "fake.out.log") -RedirectStandardError (Join-Path $logDir "fake.err.log") `
  -PassThru -WindowStyle Hidden

# ---- start backend (child env = only what we set + inherited system env) ----
$env:PORT = "$Port"
$env:APP_ENV = "development"
$env:NODE_ENV = ""
$env:MONGODB_URI = $testUri
$env:ALLOWED_ORIGINS = "http://localhost:5173,http://localhost:8080"
$env:STRAVA_API_BASE = "http://localhost:$FakePort/api/v3"
$env:STRAVA_CLIENT_ID = "fake-client"
$env:STRAVA_CLIENT_SECRET = "fake-secret"
if ($RealGemini) {
  $env:GEMINI_API_KEY = $vars["GEMINI_API_KEY"]
  $env:GEMINI_MODEL = $vars["GEMINI_MODEL"]
  $env:GEMINI_API_BASE = ""
} else {
  $env:GEMINI_API_KEY = "fake-key"
  $env:GEMINI_MODEL = "gemini-2.5-flash"
  $env:GEMINI_API_BASE = "http://localhost:$FakePort/gemini"
}
# Working dir = backend-go so /api/dev/dump finds strava-data-dump.json.
$app = Start-Process -FilePath (Join-Path $bin "app-test.exe") -WorkingDirectory $root `
  -RedirectStandardOutput (Join-Path $logDir "app.out.log") -RedirectStandardError (Join-Path $logDir "app.err.log") `
  -PassThru -WindowStyle Hidden
foreach ($k in "MONGODB_URI","GEMINI_API_KEY","STRAVA_API_BASE","GEMINI_API_BASE","STRAVA_CLIENT_ID","STRAVA_CLIENT_SECRET") { Remove-Item "Env:$k" -ErrorAction SilentlyContinue }

# ---- wait for health ----
$ready = $false
for ($i = 0; $i -lt 60; $i++) {
  try { if ((Invoke-WebRequest -UseBasicParsing "http://localhost:$Port/health" -TimeoutSec 2).StatusCode -eq 200) { $ready = $true; break } } catch {}
  Start-Sleep -Milliseconds 500
}
$exit = 1
try {
  if (-not $ready) { throw "backend did not become healthy; see $logDir\app.err.log" }
  # Confirm from the backend's own boot log that it bound the TEST database.
  Start-Sleep -Milliseconds 300
  $boot = (Get-Content (Join-Path $logDir "app.err.log") -Raw) + (Get-Content (Join-Path $logDir "app.out.log") -Raw)
  if ($boot -notmatch "Connected to MongoDB.*db=$TestDb") { throw "backend did not report db=$TestDb in its boot log - aborting before any writes. Log: $logDir" }
  if ($boot -match "index setup failed") { throw "backend failed to create Mongo indexes at boot (see $logDir\app.err.log)" }
  Write-Host "Indexes OK" -ForegroundColor Cyan
  Write-Host "Backend up on :$Port (db=$TestDb, fake Strava :$FakePort, gemini=$(if ($RealGemini) {'REAL'} else {'fake'}))" -ForegroundColor Cyan

  $dumpMode = if ((-not $NoDump) -and (Test-Path (Join-Path $root "strava-data-dump.json"))) { "dev" } else { "skip" }
  $smokeArgs = @("-dump", $dumpMode, "-mode", "fake", "-base", "http://localhost:$Port", "-fake", "http://localhost:$FakePort", "-origin", "http://localhost:5173")
  if ($RealGemini) { $smokeArgs += "-fake-gemini=false" }
  & (Join-Path $bin "apismoke.exe") @smokeArgs
  $exit = $LASTEXITCODE
} finally {
  if (-not $Keep) {
    Stop-Process -Id $app.Id -ErrorAction SilentlyContinue
    Stop-Process -Id $fake.Id -ErrorAction SilentlyContinue
  } else {
    Write-Host "Left running: backend http://localhost:$Port , fake Strava http://localhost:$FakePort" -ForegroundColor Yellow
  }
  Write-Host "Logs: $logDir"
}
exit $exit
