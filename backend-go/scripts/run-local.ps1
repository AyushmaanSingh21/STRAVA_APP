<#
.SYNOPSIS
  Run the Go backend locally with the variables from backend-go/.env.
  (The binary itself does not read .env files.) Strava login needs this
  running, because the token exchange happens here.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File backend-go\scripts\run-local.ps1
#>
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
foreach ($line in Get-Content (Join-Path $root ".env")) {
  if ($line -match '^\s*#' -or $line -notmatch '=') { continue }
  $k, $v = $line -split '=', 2
  Set-Item "Env:$($k.Trim())" $v.Trim().Trim('"').Trim("'")
}
Push-Location $root
try { go run ./cmd/server } finally { Pop-Location }
