# parity-smoke.ps1 — Phase 4 live parity: boots the Node reference on :5000
# and the Go server on :5001 against the same MONGODB_URI, then compares
# status + JSON for every endpoint pair testable without a Strava token.
#
# Reads credentials from backend/.env without printing them; server logs go
# to %TEMP%. Usage:  powershell -File scripts\parity-smoke.ps1
$ErrorActionPreference = "Stop"
$script:failCount = 0

# scripts/parity → backend → repo root: three Split-Path hops from here.
$root = ($PSScriptRoot | Split-Path | Split-Path) | Split-Path
$backend = Join-Path $root "backend"
$goDir = Join-Path $root "backend-go"

function Invoke-HTTP {
    param($Method, $Url, $BodyObj)
    $status = 0; $jsonOut = ""
    try {
        $params = @{ Uri = $Url; Method = $Method; UseBasicParsing = $true; TimeoutSec = 20 }
        if ($null -ne $BodyObj) { $params.Body = ($BodyObj | ConvertTo-Json -Depth 8 -Compress); $params.ContentType = "application/json" }
        $r = Invoke-WebRequest @params
        $status = [int]$r.StatusCode
        $jsonOut = $r.Content
    } catch {
        $resp = $_.Exception.Response
        if ($resp) {
            $status = [int]$resp.StatusCode.value__
            try { $jsonOut = (New-Object System.IO.StreamReader($resp.GetResponseStream())).ReadToEnd() } catch {}
        } else { $status = -1; $jsonOut = "connection error" }
    }
    @{ Status = $status; Body = $jsonOut }
}

function Compare-Pair {
    param($Name, $Method, $Path, $BodyObj = $null)
    $n = Invoke-HTTP $Method ("http://localhost:5000" + $Path) $BodyObj
    $g = Invoke-HTTP $Method ("http://localhost:5001" + $Path) $BodyObj
    $match = ($n.Status -eq $g.Status) -and (Normalize $n.Body) -eq (Normalize $g.Body)
    if ($match) {
        Write-Host ("PASS {0} ({1})" -f $Name, $n.Status)
    } else {
        $script:failCount++
        Write-Host ("FAIL {0}" -f $Name)
        Write-Host ("      node: {0} {1}" -f $n.Status, (Normalize $n.Body))
        Write-Host ("      go:   {0} {1}" -f $g.Status, (Normalize $g.Body))
    }
}

function Normalize($raw) {
    if (-not $raw) { return "" }
    try { return ($raw | ConvertFrom-Json | ConvertTo-Json -Depth 12 -Compress) } catch { return ($raw -replace "\s", "") }
}

# ---------- main ----------
try {
    $envMap = @{}
    Get-Content -LiteralPath (Join-Path $backend ".env") | ForEach-Object {
        if ($_ -match "^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$") { $envMap[$Matches[1]] = $Matches[2] }
    }
    foreach ($k in @("MONGODB_URI", "GEMINI_API_KEY", "NODE_ENV")) {
        if (-not $envMap.ContainsKey($k)) { throw "backend/.env missing $k" }
    }

    Push-Location $goDir
    try {
        & go build -o parity-server.exe ./cmd/server
        if ($LASTEXITCODE -ne 0) { throw "go build failed" }
    } finally { Pop-Location }

    $nodeLog = Join-Path $env:TEMP "parity-node.log"
    $goLog = Join-Path $env:TEMP "parity-go.log"

    # env vars must be set in THIS shell so both children inherit them.
    foreach ($k in $envMap.Keys) { Set-Item "Env:$k" $envMap[$k] -ErrorAction SilentlyContinue }
    $env:PORT = "5001"; $env:APP_ENV = $envMap["NODE_ENV"]

    # Node needs PORT=5000 back (override child-side impossible) — workaround:
    # set PORT after go inherits... actually set both children explicitly:
    # node reads PORT: reset to 5000 for node's process via .cmd? Simplest:
    # launch node FIRST while PORT=5000, then flip to 5001 and launch go.
    $env:PORT = "5000"
    $nodeProc = Start-Process -FilePath node -ArgumentList "src/server.js" -WorkingDirectory $backend `
        -WindowStyle Hidden -RedirectStandardOutput $nodeLog -RedirectStandardError ($nodeLog + ".err") -PassThru
    Start-Sleep -Milliseconds 1500
    $env:PORT = "5001"
    $goProc = Start-Process -FilePath (Join-Path $goDir "parity-server.exe") -WorkingDirectory $backend `
        -WindowStyle Hidden -RedirectStandardOutput $goLog -RedirectStandardError ($goLog + ".err") -PassThru

    try {
        $deadline = (Get-Date).AddSeconds(30)
        $nUp = $false; $gUp = $false
        while ((Get-Date) -lt $deadline -and (-not ($nUp -and $gUp))) {
            Start-Sleep -Milliseconds 600
            if (-not $nUp) { $r = Invoke-HTTP "GET" "http://localhost:5000/health" $null; if ($r.Status -eq 200) { $nUp = $true } }
            if (-not $gUp) { $r = Invoke-HTTP "GET" "http://localhost:5001/health" $null; if ($r.Status -eq 200) { $gUp = $true } }
        }
        if (-not $nUp) { throw "Node :5000 never came up (see $nodeLog.err)" }
        if (-not $gUp) { throw "Go :5001 never came up (see $goLog.err)" }
        Write-Host "Both servers up. Node=NODE reference, Go=port 5001`n"

        # 1. health
        Compare-Pair "GET /health" "GET" "/health"

        # 2. dev dump — compare a fingerprint (profile.id, activity count, stats JSON)
        $nd = (Invoke-HTTP "GET" "http://localhost:5000/api/dev/dump" $null)
        $gd = (Invoke-HTTP "GET" "http://localhost:5001/api/dev/dump" $null)
        $dumpMatch = $false
        if ($nd.Status -eq $gd.Status -and $nd.Status -eq 200) {
            try {
                $nObj = $nd.Body | ConvertFrom-Json; $gObj = $gd.Body | ConvertFrom-Json
                $dumpMatch = ($nObj.profile.id -eq $gObj.profile.id) -and ($nObj.activities.Count -eq $gObj.activities.Count) -and
                    ((($nObj.stats | ConvertTo-Json -Compress)) -eq (($gObj.stats | ConvertTo-Json -Compress)))
                Write-Host ("PASS GET /api/dev/dump fingerprint (profile.id, {0} activities, stats json)" -f $nObj.activities.Count)
            } catch { $dumpMatch = $false }
        }
        if (-not $dumpMatch) { $script:failCount++; Write-Host ("FAIL GET /api/dev/dump node:{0} go:{1}" -f $nd.Status, $gd.Status) }

        # 3. users upsert + count (writes the same row into the shared DB)
        Write-Host ""
        Compare-Pair "POST /api/users/track" "POST" "/api/users/track" @{ stravaId = "parity-smoke-test"; firstname = "Parity"; lastname = "Smoke"; profile = "https://example.com/p.png" }
        Compare-Pair "GET /api/users/count" "GET" "/api/users/count" $null
        Compare-Pair "POST /api/users/track (missing stravaId)" "POST" "/api/users/track" @{ firstname = "No" }

        # 4. proxy shapes
        Write-Host ""
        Compare-Pair "GET /api/proxy/image missing url" "GET" "/api/proxy/image" $null
        Compare-Pair "GET /api/proxy/image bad url" "GET" "/api/proxy/image?url=not-a-url" $null

        # 5. auth boundaries (both must 401 with identical bodies)
        Write-Host ""
        Compare-Pair "POST /stats/sync no token" "POST" "/stats/sync" @{ distanceKm = 10; runs = 1; timeMin = 30 }
        Compare-Pair "POST /circles no token" "POST" "/circles" @{ name = "Parity Circle" }
        Compare-Pair "GET /circles/mine no token" "GET" "/circles/mine" $null

        # 6. leaderboard + roast validation shapes
        Write-Host ""
        Compare-Pair "GET /circles/NOPE-1234/leaderboard" "GET" "/circles/NOPE-1234/leaderboard" $null
        Compare-Pair "GET /circles/NOPE-1234/leaderboard?month=bad" "GET" "/circles/NOPE-1234/leaderboard?month=2026-13" $null
        Compare-Pair "POST /api/roast/generate no accessToken" "POST" "/api/roast/generate" @{}
        Compare-Pair "POST /api/roast/chat no message" "POST" "/api/roast/chat" @{}

        Write-Host ""
        if ($script:failCount -eq 0) {
            Write-Host "ALL PARITY SMOKE CHECKS PASSED" -ForegroundColor Green
        } else {
            Write-Host "$($script:failCount) PARITY FAILURES" -ForegroundColor Red
            exit 1
        }
    } finally {
        foreach ($p in @($nodeProc, $goProc)) {
            if ($p -and -not $p.HasExited) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue }
        }
        Remove-Item (Join-Path $goDir "parity-server.exe") -ErrorAction SilentlyContinue
    }
} catch {
    Write-Host "SMOKE ABORTED: $_" -ForegroundColor Red
    exit 1
}
