# ============================================================
# PLOS — Admin password reset against the HOSTED deploy.
# ADL ref: #36 (RESET_SECRET-gated password reset in production).
#
# Usage (HOME PC ONLY):
#   .\scripts\auth\admin-reset.ps1 -Email "you@bytetobrain.com"
#       Prompts for a new password securely (no echo).
#
#   .\scripts\auth\admin-reset.ps1 -Email "you@bytetobrain.com" -NewPassword "letmein!!"
#       Inline password (for one-liners; the secure prompt form is preferred).
#
#   .\scripts\auth\admin-reset.ps1 -Email "you@bytetobrain.com" -DryRun
#       Print the request that WOULD be sent. No write.
#
# Requires `.env.production.hosted.local` in plos-app/ with:
#   - RESET_SECRET           (matches the Vercel env var)
#   - PLOS_PROD_URL          (default: https://plos.bytetobrain.com)
#
# This script is intentionally home-PC-only and not aliased in package.json.
# ============================================================

[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$Email,

    [string]$NewPassword,

    [string]$Url,

    [switch]$DryRun
)

$ErrorActionPreference = 'Stop'

# Locate plos-app root regardless of where the script is run from.
# $PSScriptRoot = <repo>\plos-app\scripts\auth  → going up 2 levels lands in <repo>\plos-app.
$appRoot  = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$envFile  = Join-Path $appRoot '.env.production.hosted.local'

if (-not (Test-Path $envFile)) {
    Write-Host ''
    Write-Host '[ERROR] .env.production.hosted.local not found.' -ForegroundColor Red
    Write-Host "        Expected at: $envFile"
    Write-Host '        Copy plos-app/.env.production.hosted.example and fill RESET_SECRET.'
    Write-Host ''
    exit 1
}

# Parse RESET_SECRET and PLOS_PROD_URL from the env file.
$content = Get-Content $envFile -Raw

function Get-EnvValue {
    param([string]$Key, [string]$Body)
    $pattern = "$Key\s*=\s*`"?(?<v>[^`"`r`n]+)`"?"
    $m = [regex]::Match($Body, $pattern)
    if ($m.Success) { return $m.Groups['v'].Value.Trim() }
    return $null
}

$secret = Get-EnvValue -Key 'RESET_SECRET' -Body $content
if (-not $secret -or $secret.StartsWith('<')) {
    Write-Host '[ERROR] RESET_SECRET is missing or still a placeholder in .env.production.hosted.local' -ForegroundColor Red
    exit 1
}

$targetUrl = if ($Url) { $Url } else {
    $configured = Get-EnvValue -Key 'PLOS_PROD_URL' -Body $content
    if ($configured) { $configured } else {
        $nextAuthUrl = Get-EnvValue -Key 'NEXTAUTH_URL' -Body $content
        if ($nextAuthUrl) { $nextAuthUrl } else { 'https://plos.bytetobrain.com' }
    }
}

if ($targetUrl -match 'localhost' -or $targetUrl -match '127\.0\.0\.1') {
    Write-Host '[REFUSED] Target URL points to localhost.' -ForegroundColor Red
    Write-Host '          This script ONLY runs against the hosted deploy.'
    Write-Host '          For local dev, use the /forgot page in the browser.'
    exit 1
}

# Acquire password securely if not provided inline.
if (-not $NewPassword) {
    $secure = Read-Host "New password for $Email" -AsSecureString
    $confirm = Read-Host "Confirm new password" -AsSecureString

    $bstr1 = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    $bstr2 = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($confirm)
    try {
        $p1 = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr1)
        $p2 = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr2)
    } finally {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr1)
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr2)
    }

    if ($p1 -ne $p2) {
        Write-Host '[ERROR] Passwords do not match.' -ForegroundColor Red
        exit 1
    }
    if ($p1.Length -lt 8) {
        Write-Host '[ERROR] Password must be at least 8 characters.' -ForegroundColor Red
        exit 1
    }
    $NewPassword = $p1
}

$resetEndpoint = ($targetUrl.TrimEnd('/')) + '/api/auth/reset-password'

Write-Host ''
Write-Host '─────────────────────────────────────────────────────────' -ForegroundColor Cyan
Write-Host ' PLOS admin reset' -ForegroundColor Cyan -NoNewline
Write-Host ' — ADL #36' -ForegroundColor DarkCyan
Write-Host '─────────────────────────────────────────────────────────' -ForegroundColor Cyan
Write-Host " Target:  $resetEndpoint"
Write-Host " Email:   $Email"
Write-Host " Secret:  $($secret.Substring(0,4))…$($secret.Substring($secret.Length-4))"
Write-Host ''

if ($DryRun) {
    Write-Host '[DRY RUN] Request that WOULD be sent (password masked):' -ForegroundColor Yellow
    Write-Host '  POST ' -NoNewline; Write-Host $resetEndpoint
    Write-Host '  Authorization: Bearer ***'
    Write-Host '  Content-Type: application/json'
    Write-Host "  Body: { `"email`": `"$Email`", `"password`": `"***`" }"
    exit 0
}

$headers = @{
    'Authorization' = "Bearer $secret"
    'Content-Type'  = 'application/json'
}

$body = @{ email = $Email; password = $NewPassword } | ConvertTo-Json -Compress

try {
    $response = Invoke-RestMethod -Method POST -Uri $resetEndpoint -Headers $headers -Body $body -ErrorAction Stop
    Write-Host '[OK] Password reset succeeded.' -ForegroundColor Green
    Write-Host ('     User ID: ' + $response.userId)
    Write-Host '     All existing sessions for this user were invalidated.'
    Write-Host ''
    Write-Host 'NOTE: a fresh session cookie was returned to this script and discarded.'
    Write-Host '      You still need to sign in at the website with the new password.'
    exit 0
} catch {
    Write-Host '[FAIL] Reset request failed.' -ForegroundColor Red
    $err = $_.Exception
    if ($err.Response) {
        try {
            $reader = New-Object System.IO.StreamReader($err.Response.GetResponseStream())
            $payload = $reader.ReadToEnd()
            Write-Host ("       HTTP $([int]$err.Response.StatusCode): $payload") -ForegroundColor Red
        } catch {
            Write-Host ('       ' + $err.Message) -ForegroundColor Red
        }
    } else {
        Write-Host ('       ' + $err.Message) -ForegroundColor Red
    }
    exit 1
}
