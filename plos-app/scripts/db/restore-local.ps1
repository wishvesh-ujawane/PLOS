# ============================================================
# PLOS - Restore a SQL snapshot into the local plos_dev DB
# Owned by: LocalDBAgent
#
# IMPORTANT: This is DESTRUCTIVE - it drops + recreates the public
# schema in plos_dev before importing. The PROD mirror (plos_prod)
# is intentionally NOT touched - per the migration plan, prod stays
# empty / clean.
#
# Usage:
#   pwsh -File scripts/db/restore-local.ps1 -Snapshot prisma/snapshots/supabase-20260608-120000.sql
#
#   # Restore into plos_test instead:
#   pwsh -File scripts/db/restore-local.ps1 -Snapshot <file> -Target test
# ============================================================

param(
    [Parameter(Mandatory = $true)]
    [string]$Snapshot,

    [ValidateSet('dev', 'test')]
    [string]$Target = 'dev'
)

$ErrorActionPreference = 'Stop'

if (-not (Test-Path $Snapshot)) {
    Write-Host "ERROR: snapshot file not found: $Snapshot" -ForegroundColor Red
    exit 1
}

$psql = Get-Command psql -ErrorAction SilentlyContinue
if (-not $psql) {
    Write-Host 'ERROR: psql not on PATH.' -ForegroundColor Red
    exit 1
}

$db   = if ($Target -eq 'dev') { 'plos_dev' } else { 'plos_test' }
$user = 'plos_dev_user'
$pass = 'plos_dev_password'

Write-Host ''
Write-Host "About to DROP + RECREATE schema 'public' in $db, then load $Snapshot." -ForegroundColor Yellow
$confirmation = Read-Host 'Type the database name to confirm'
if ($confirmation -ne $db) {
    Write-Host 'Cancelled.' -ForegroundColor Red
    exit 1
}

$env:PGPASSWORD = $pass
try {
    Write-Host "Resetting schema in $db..." -ForegroundColor Cyan
    & psql -U $user -d $db -h localhost -p 5432 -v ON_ERROR_STOP=1 -c 'DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public; GRANT ALL ON SCHEMA public TO plos_dev_user;'
    if ($LASTEXITCODE -ne 0) { throw 'schema reset failed' }

    Write-Host "Restoring snapshot into $db..." -ForegroundColor Cyan
    & psql -U $user -d $db -h localhost -p 5432 -v ON_ERROR_STOP=1 -f $Snapshot
    if ($LASTEXITCODE -ne 0) { throw 'restore failed' }

    Write-Host ''
    Write-Host "[OK] Snapshot restored into $db." -ForegroundColor Green
    Write-Host 'Next steps:' -ForegroundColor Cyan
    Write-Host "  1. npm run db:dev:push        # bring schema to current Prisma schema"
    Write-Host '  2. npm run dev                 # start app against plos_dev'
} finally {
    Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
}
