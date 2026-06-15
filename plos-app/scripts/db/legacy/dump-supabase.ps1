# ============================================================
# PLOS - Dump live Supabase DB to a local snapshot file
# Owned by: LocalDBAgent
#
# Requires:
#   - psql + pg_dump on PATH (Postgres 16 install)
#   - Internet access to your Supabase instance
#
# Usage:
#   # Pass the Supabase URL inline (DIRECT URL, port 5432 — NOT the pooler):
#   pwsh -File scripts/db/dump-supabase.ps1 `
#     -SupabaseUrl "postgresql://postgres.xxxx:PASS@aws-1-ap-southeast-2.pooler.supabase.com:5432/postgres"
#
#   # OR read from .env.supabase.backup (which stores the OLD .env.local
#   #   from before the local-DB migration):
#   pwsh -File scripts/db/dump-supabase.ps1 -FromBackup
#
# Output:
#   prisma/snapshots/supabase-YYYYMMDD-HHmmss.sql
#   (gitignored)
# ============================================================

param(
    [string]$SupabaseUrl,
    [switch]$FromBackup
)

$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)

# ─── Resolve the source URL ───────────────────────────────────────────────────
if ($FromBackup) {
    $backupFile = Join-Path $repoRoot '.env.supabase.backup'
    if (-not (Test-Path $backupFile)) {
        Write-Host "ERROR: .env.supabase.backup not found at $backupFile" -ForegroundColor Red
        Write-Host 'Either pass -SupabaseUrl "<url>" or place the backup file at the repo root.' -ForegroundColor Yellow
        exit 1
    }
    $line = Get-Content $backupFile | Where-Object { $_ -match '^\s*DIRECT_URL\s*=' } | Select-Object -First 1
    if (-not $line) {
        Write-Host 'ERROR: DIRECT_URL not found in .env.supabase.backup' -ForegroundColor Red
        exit 1
    }
    $SupabaseUrl = ($line -replace '^[^=]+=', '').Trim().Trim('"').Trim("'")
}

if (-not $SupabaseUrl) {
    Write-Host 'ERROR: provide either -SupabaseUrl "<url>" or -FromBackup' -ForegroundColor Red
    exit 1
}

# Warn if URL looks like a pooler URL (port 6543 / "pooler" hostname / pgbouncer arg)
if ($SupabaseUrl -match ':6543' -or $SupabaseUrl -match 'pgbouncer' -or $SupabaseUrl -match 'pooler') {
    Write-Host 'WARNING: URL looks like a Supabase pooler URL. pg_dump needs the DIRECT connection (port 5432).' -ForegroundColor Yellow
    Write-Host 'Continuing anyway in 3s — Ctrl+C to abort.' -ForegroundColor Yellow
    Start-Sleep -Seconds 3
}

# ─── Prepare snapshot dir ─────────────────────────────────────────────────────
$snapshotDir = Join-Path $repoRoot 'prisma\snapshots'
if (-not (Test-Path $snapshotDir)) {
    New-Item -ItemType Directory -Path $snapshotDir -Force | Out-Null
}

$timestamp   = Get-Date -Format 'yyyyMMdd-HHmmss'
$snapshot    = Join-Path $snapshotDir "supabase-$timestamp.sql"

# ─── Verify pg_dump ───────────────────────────────────────────────────────────
$pgDump = Get-Command pg_dump -ErrorAction SilentlyContinue
if (-not $pgDump) {
    Write-Host 'ERROR: pg_dump not on PATH. Install Postgres 16 and ensure C:\Program Files\PostgreSQL\16\bin is in PATH.' -ForegroundColor Red
    exit 1
}

# ─── Dump ─────────────────────────────────────────────────────────────────────
Write-Host ''
Write-Host "Dumping Supabase -> $snapshot" -ForegroundColor Cyan
Write-Host '(This can take a minute on slow connections.)' -ForegroundColor DarkGray
Write-Host ''

# --no-owner --no-acl makes the dump portable to a different owner (plos_dev_user)
# --schema=public limits to user data (skips Supabase auth.* schemas)
& pg_dump `
    --dbname="$SupabaseUrl" `
    --schema=public `
    --no-owner `
    --no-acl `
    --no-publications `
    --no-subscriptions `
    --format=plain `
    --file="$snapshot"

if ($LASTEXITCODE -ne 0) {
    Write-Host 'pg_dump FAILED. See output above.' -ForegroundColor Red
    exit 1
}

$size = (Get-Item $snapshot).Length
Write-Host ''
Write-Host "[OK] Snapshot written: $snapshot ($size bytes)" -ForegroundColor Green
Write-Host 'Next step:  pwsh -File scripts/db/restore-local.ps1 -Snapshot "' $snapshot '"' -ForegroundColor Cyan
