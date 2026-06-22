# ============================================================
# PLOS — Verify all three database connections
# Owned by: LocalDBAgent
#
# Usage: pwsh -File scripts/db/verify.ps1
# Returns exit code 0 if all three are reachable, 1 otherwise.
# ============================================================

$ErrorActionPreference = 'Stop'

function Test-PgConnection {
    param(
        [string]$Label,
        [string]$User,
        [string]$Password,
        [string]$Database,
        [int]$Port
    )
    $env:PGPASSWORD = $Password
    try {
        $output = & psql -U $User -d $Database -h localhost -p $Port -t -A -c "SELECT 'ok';" 2>&1
        if ($LASTEXITCODE -eq 0 -and $output -match 'ok') {
            Write-Host ("  [OK]    {0,-12} -> {1}@localhost:{2}/{3}" -f $Label, $User, $Port, $Database) -ForegroundColor Green
            return $true
        } else {
            Write-Host ("  [FAIL]  {0,-12} -> {1}@localhost:{2}/{3}" -f $Label, $User, $Port, $Database) -ForegroundColor Red
            Write-Host ("          Error: {0}" -f ($output -join '; ')) -ForegroundColor DarkRed
            return $false
        }
    } finally {
        Remove-Item Env:PGPASSWORD -ErrorAction SilentlyContinue
    }
}

Write-Host ''
Write-Host 'PLOS Local Database — connection check' -ForegroundColor Cyan
Write-Host '======================================' -ForegroundColor Cyan

$psql = Get-Command psql -ErrorAction SilentlyContinue
if (-not $psql) {
    Write-Host '  [FAIL]  psql not on PATH. Install Postgres 16 and add C:\Program Files\PostgreSQL\16\bin to PATH.' -ForegroundColor Red
    exit 1
}

$results = @()
$results += Test-PgConnection -Label 'DEV'  -User 'plos_dev_user'  -Password 'plos_dev_password'  -Database 'plos_dev'  -Port 5432
$results += Test-PgConnection -Label 'TEST' -User 'plos_dev_user'  -Password 'plos_dev_password'  -Database 'plos_test' -Port 5432
$results += Test-PgConnection -Label 'PROD' -User 'plos_prod_user' -Password 'plos_prod_password' -Database 'plos_prod' -Port 5433

Write-Host ''
if ($results -contains $false) {
    Write-Host 'One or more connections failed. See docs/MIGRATION-RUNBOOK.md for help.' -ForegroundColor Yellow
    exit 1
}
Write-Host 'All three databases reachable. You may proceed.' -ForegroundColor Green
exit 0
