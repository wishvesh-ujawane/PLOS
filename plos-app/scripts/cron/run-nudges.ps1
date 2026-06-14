# ============================================================
# PLOS — Nudge Engine cron trigger (PowerShell)
# ------------------------------------------------------------
# Calls POST /api/cron/nudges with the CRON_SECRET header.
# Reads CRON_SECRET from .env.local if not set in the environment.
#
# Usage (manual):
#   pwsh -File scripts/cron/run-nudges.ps1
#
# Usage (scheduled): register with `schtasks` — see README.md
# ============================================================

[CmdletBinding()]
param(
  [string]$BaseUrl = $env:PLOS_BASE_URL,
  [string]$EnvFile = (Join-Path $PSScriptRoot '..\..\.env.local')
)

$ErrorActionPreference = 'Stop'

if (-not $BaseUrl) { $BaseUrl = 'http://localhost:3000' }

function Get-EnvValue {
  param([string]$Name, [string]$File)
  if (Test-Path $File) {
    $line = Get-Content $File | Where-Object { $_ -match "^\s*$Name\s*=" } | Select-Object -First 1
    if ($line) {
      $value = ($line -split '=', 2)[1].Trim()
      $value = $value -replace '^"', '' -replace '"$', ''
      $value = $value -replace "^'", '' -replace "'$", ''
      return $value
    }
  }
  return $null
}

$secret = $env:CRON_SECRET
if (-not $secret) {
  $secret = Get-EnvValue -Name 'CRON_SECRET' -File $EnvFile
}

if (-not $secret) {
  Write-Error "CRON_SECRET is not set in the environment or in $EnvFile"
  exit 1
}

$url = "$BaseUrl/api/cron/nudges"
Write-Host "[run-nudges] POST $url"

try {
  $res = Invoke-RestMethod -Uri $url -Method POST `
    -Headers @{ 'x-cron-secret' = $secret; 'content-type' = 'application/json' }
  $res | ConvertTo-Json -Compress | Write-Host
  exit 0
} catch {
  Write-Error "[run-nudges] request failed: $($_.Exception.Message)"
  exit 2
}
