@echo off
REM ============================================================
REM PLOS — Nudge Engine cron trigger (Windows batch)
REM ------------------------------------------------------------
REM Calls POST /api/cron/nudges with the CRON_SECRET header.
REM
REM Usage (manual):    run-nudges.bat
REM Usage (scheduled): register with `schtasks` — see README.md
REM
REM Env vars consumed:
REM   CRON_SECRET    required — must match server's .env.local
REM   PLOS_BASE_URL  optional — defaults to http://localhost:3000
REM ============================================================

setlocal

if "%PLOS_BASE_URL%"=="" set PLOS_BASE_URL=http://localhost:3000

if "%CRON_SECRET%"=="" (
  echo [run-nudges] ERROR: CRON_SECRET env var is not set.
  echo Set it for this shell:  set CRON_SECRET=your-secret-here
  echo Or set it system-wide:  setx CRON_SECRET "your-secret-here"
  exit /b 1
)

echo [run-nudges] POST %PLOS_BASE_URL%/api/cron/nudges
curl -sS -X POST "%PLOS_BASE_URL%/api/cron/nudges" ^
  -H "x-cron-secret: %CRON_SECRET%" ^
  -H "content-type: application/json"

echo.
endlocal
