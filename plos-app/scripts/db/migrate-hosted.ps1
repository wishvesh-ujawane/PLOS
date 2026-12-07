# ============================================================
# PLOS — Run Prisma migrations against the HOSTED Neon database.
# ADL refs: #35 (Neon allowed for hosted env only), #20 (no remote DB locally).
#
# Usage (HOME PC ONLY):
#   .\scripts\db\migrate-hosted.ps1                     # deploy pending migrations
#   .\scripts\db\migrate-hosted.ps1 -DryRun             # show plan, no writes
#   .\scripts\db\migrate-hosted.ps1 -Status             # print migration status
#   .\scripts\db\migrate-hosted.ps1 -Reset              # DESTROY hosted data, re-seed empty
#
# This script INTENTIONALLY does not live in package.json. Hosted DB
# operations are deliberately not aliased to avoid accidental destructive
# use during a routine `npm run db:*` reflex.
#
# Requires:
#   - `.env.production.hosted.local` next to this repo's plos-app/.env.example
#   - That file MUST contain DATABASE_URL and DIRECT_URL pointing to Neon.
#   - Node + Prisma installed (covered by `npm install`).
# ============================================================

[CmdletBinding()]
param(
    [switch]$DryRun,
    [switch]$Status,
    [switch]$Reset
)

$ErrorActionPreference = 'Stop'

# Phase 2.4 (PD1, ADL #45): the migrations folder now starts with the v2
# `0001_baseline`, which must never be applied to the v1 production database.
# Production moves to Supabase at go-live (RUNBOOK); until then only -Status runs.
if (-not $Status) {
    throw 'migrate-hosted.ps1 is frozen since the v2 baseline (IMPLEMENTATION-PLAN 2.4). Only -Status is allowed. See docs/RUNBOOK.md.'
}

# Locate plos-app root regardless of where the script is run from.
# $PSScriptRoot = <repo>\plos-app\scripts\db  → going up 2 levels lands in <repo>\plos-app.
$appRoot  = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$envFile  = Join-Path $appRoot '.env.production.hosted.local'

if (-not (Test-Path $envFile)) {
    Write-Host ''
    Write-Host '[ERROR] .env.production.hosted.local not found.' -ForegroundColor Red
    Write-Host "        Expected at: $envFile"
    Write-Host '        Copy plos-app/.env.production.hosted.example and fill in real Neon values.'
    Write-Host '        This file MUST NOT be committed (covered by .env.*.local).'
    Write-Host ''
    exit 1
}

# Hard sanity: refuse to run unless the URL actually points to a hosted DB.
$content = Get-Content $envFile -Raw
$pattern = 'DATABASE_URL\s*=\s*"?(?<url>[^"\r\n]+)"?'
$match = [regex]::Match($content, $pattern)
if (-not $match.Success) {
    Write-Host '[ERROR] DATABASE_URL not found in .env.production.hosted.local' -ForegroundColor Red
    exit 1
}
$dbUrl = $match.Groups['url'].Value
if ($dbUrl -match 'localhost' -or $dbUrl -match '127\.0\.0\.1') {
    Write-Host ''
    Write-Host '[REFUSED] DATABASE_URL points to localhost.' -ForegroundColor Red
    Write-Host '          This script ONLY runs against a hosted DB (Neon).'
    Write-Host '          For local migrations use:  npm run db:dev:migrate'
    Write-Host ''
    exit 1
}

# Show which host we're about to touch (mask credentials).
$masked = $dbUrl -replace ':[^@]+@', ':***@'
Write-Host ''
Write-Host '─────────────────────────────────────────────────────────' -ForegroundColor Cyan
Write-Host ' PLOS hosted migration ' -ForegroundColor Cyan -NoNewline
Write-Host '— Neon' -ForegroundColor DarkCyan
Write-Host '─────────────────────────────────────────────────────────' -ForegroundColor Cyan
Write-Host " Target:  $masked"
Write-Host " Env:     $envFile"
Write-Host ''

Push-Location $appRoot
try {
    if ($Reset) {
        Write-Host '[DANGER] -Reset will DROP every table on the hosted DB and re-apply migrations from scratch.' -ForegroundColor Yellow
        $confirm = Read-Host 'Type the word "RESET" to proceed'
        if ($confirm -ne 'RESET') {
            Write-Host 'Aborted.' -ForegroundColor Yellow
            exit 0
        }
        & npx dotenv -e $envFile -- prisma migrate reset --force --skip-seed
        exit $LASTEXITCODE
    }

    if ($Status) {
        & npx dotenv -e $envFile -- prisma migrate status
        exit $LASTEXITCODE
    }

    if ($DryRun) {
        Write-Host '[DRY RUN] prisma migrate status (no writes will occur):' -ForegroundColor Yellow
        & npx dotenv -e $envFile -- prisma migrate status
        exit $LASTEXITCODE
    }

    # Default action — deploy all pending migrations.
    Write-Host '[RUN] prisma migrate deploy' -ForegroundColor Green
    & npx dotenv -e $envFile -- prisma migrate deploy
    $code = $LASTEXITCODE

    if ($code -eq 0) {
        Write-Host ''
        Write-Host '[OK] Hosted migrations applied successfully.' -ForegroundColor Green
        Write-Host '     Next: verify the Vercel deploy can connect — visit https://plos.cloud101.in'
    } else {
        Write-Host ''
        Write-Host "[FAIL] prisma migrate deploy exited with code $code" -ForegroundColor Red
    }
    exit $code
}
finally {
    Pop-Location
}
