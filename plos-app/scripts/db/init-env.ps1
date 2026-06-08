# ============================================================
# PLOS — Generate fresh .env.local + .env.production.local
# Owned by: LocalDBAgent
#
# Run this ONCE on the local-DB PC after `git pull`. It writes
# both env files with cryptographically-random NEXTAUTH_SECRET
# and CRON_SECRET values. Safe to re-run — will refuse to
# overwrite existing files unless you pass -Force.
#
# Usage:
#   pwsh -File scripts/db/init-env.ps1            # creates if missing
#   pwsh -File scripts/db/init-env.ps1 -Force     # overwrites
# ============================================================

param(
    [switch]$Force
)

$ErrorActionPreference = 'Stop'

function New-RandomBase64 {
    param([int]$Bytes = 32)
    $rng = [System.Security.Cryptography.RNGCryptoServiceProvider]::new()
    $buf = New-Object byte[] $Bytes
    $rng.GetBytes($buf)
    return [Convert]::ToBase64String($buf)
}

function New-RandomHex {
    param([int]$Bytes = 32)
    $rng = [System.Security.Cryptography.RNGCryptoServiceProvider]::new()
    $buf = New-Object byte[] $Bytes
    $rng.GetBytes($buf)
    return -join ($buf | ForEach-Object { '{0:x2}' -f $_ })
}

$repoRoot   = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$envLocal   = Join-Path $repoRoot '.env.local'
$envProd    = Join-Path $repoRoot '.env.production.local'

$devSecret  = New-RandomBase64
$prodSecret = New-RandomBase64
$devCron    = New-RandomHex
$prodCron   = New-RandomHex

$envLocalContent = @"
# ============================================================
# PLOS - LOCAL DEV ENVIRONMENT (auto-generated)
# DO NOT COMMIT THIS FILE
# Regenerate with: pwsh -File scripts/db/init-env.ps1 -Force
# ============================================================

# --- Database (DEV instance on port 5432) ---
DATABASE_URL="postgresql://plos_dev_user:plos_dev_password@localhost:5432/plos_dev"
DIRECT_URL="postgresql://plos_dev_user:plos_dev_password@localhost:5432/plos_dev"

# --- Auth ---
NEXTAUTH_URL="http://localhost:3000"
NEXTAUTH_SECRET="$devSecret"
AUTH_TRUST_HOST=true

# --- App ---
NEXT_PUBLIC_APP_URL="http://localhost:3000"
NODE_ENV="development"
SESSION_COOKIE_NAME="plos.session-token"

# --- AI providers ---
DEFAULT_AI_PROVIDER="gemini"
DEFAULT_AI_MODEL="gemini-flash-latest"
AI_FALLBACK_CHAIN=""
GEMINI_API_KEY=""
OPENAI_API_KEY=""
ANTHROPIC_API_KEY=""
OLLAMA_BASE_URL=""
GROQ_API_KEY=""

# --- Quotas ---
DAILY_GEMINI_CALL_BUDGET="800"
RPM_BUDGET="12"

# --- Email (Resend) ---
RESEND_API_KEY=""
EMAIL_FROM="PLOS <onboarding@resend.dev>"

# --- Cron ---
CRON_SECRET="$devCron"

# --- Persona seeding ---
PERSONA_SEED_DIR="prisma/personas"
"@

$envProdContent = @"
# ============================================================
# PLOS - LOCAL PRODUCTION MIRROR (auto-generated)
# Points at the Docker Postgres on port 5433.
# DO NOT COMMIT THIS FILE
# Regenerate with: pwsh -File scripts/db/init-env.ps1 -Force
# ============================================================

# --- Database (PROD instance on port 5433 via Docker) ---
DATABASE_URL="postgresql://plos_prod_user:plos_prod_password@localhost:5433/plos_prod"
DIRECT_URL="postgresql://plos_prod_user:plos_prod_password@localhost:5433/plos_prod"

# --- Auth ---
NEXTAUTH_URL="http://localhost:3000"
NEXTAUTH_SECRET="$prodSecret"
AUTH_TRUST_HOST=true

# --- App ---
NEXT_PUBLIC_APP_URL="http://localhost:3000"
NODE_ENV="production"
SESSION_COOKIE_NAME="plos.session-token"

# --- AI providers ---
DEFAULT_AI_PROVIDER="gemini"
DEFAULT_AI_MODEL="gemini-flash-latest"
AI_FALLBACK_CHAIN=""
GEMINI_API_KEY=""
OPENAI_API_KEY=""
ANTHROPIC_API_KEY=""
OLLAMA_BASE_URL=""
GROQ_API_KEY=""

# --- Quotas ---
DAILY_GEMINI_CALL_BUDGET="800"
RPM_BUDGET="12"

# --- Email (Resend) ---
RESEND_API_KEY=""
EMAIL_FROM="PLOS <onboarding@resend.dev>"

# --- Cron ---
CRON_SECRET="$prodCron"

# --- Persona seeding ---
PERSONA_SEED_DIR="prisma/personas"
"@

function Write-EnvFile {
    param([string]$Path, [string]$Content, [string]$Label)

    if ((Test-Path $Path) -and -not $Force) {
        Write-Host "  [SKIP]  $Label exists. Use -Force to overwrite." -ForegroundColor Yellow
        return
    }
    Set-Content -LiteralPath $Path -Value $Content -Encoding UTF8 -NoNewline
    Write-Host "  [WRITE] $Label" -ForegroundColor Green
}

Write-Host ''
Write-Host 'PLOS env-file generator' -ForegroundColor Cyan
Write-Host '=======================' -ForegroundColor Cyan
Write-EnvFile -Path $envLocal -Content $envLocalContent -Label '.env.local'
Write-EnvFile -Path $envProd  -Content $envProdContent  -Label '.env.production.local'
Write-Host ''
Write-Host 'Done. Both files are gitignored.' -ForegroundColor Green
Write-Host 'If you need to migrate live Supabase data, see scripts/db/dump-supabase.ps1.'
