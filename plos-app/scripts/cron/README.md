# PLOS Cron Scripts

Triggers for server-side cron jobs. PLOS deliberately keeps the trigger source
swappable — the same `POST /api/cron/nudges` endpoint works from:

- **Windows Task Scheduler** (local dev) — the scripts in this folder
- **Vercel Cron** (production) — `vercel.json` (not configured yet)
- **GitHub Actions** (any other host) — workflow `cron:` step
- **curl** (manual / debugging)

Every cron endpoint is gated by the `x-cron-secret` header which must match
the `CRON_SECRET` value in `.env.local` (or the host's env settings).

---

## Available scripts

| Script | What it does |
|---|---|
| `run-nudges.bat`     | Triggers the nudge generator. Reads `CRON_SECRET` from the shell env. |
| `run-nudges.ps1`     | Same, but reads `CRON_SECRET` from `.env.local` if not set in the env. Recommended for scheduled tasks. |

---

## One-time setup: register with Windows Task Scheduler

Run **once** in an elevated PowerShell from anywhere:

```powershell
schtasks /Create `
  /SC DAILY /ST 07:00 `
  /TN "PLOS Nudges" `
  /TR "powershell -NoProfile -ExecutionPolicy Bypass -File C:\PLOS\plos-app\scripts\cron\run-nudges.ps1"
```

Verify it's registered:

```powershell
schtasks /Query /TN "PLOS Nudges"
```

Run it on-demand (test):

```powershell
schtasks /Run /TN "PLOS Nudges"
```

Remove it:

```powershell
schtasks /Delete /TN "PLOS Nudges" /F
```

> **Note.** Local Task Scheduler fires only while the machine is on. The
> dashboard also calls `generate` once per browser per day on mount as a
> self-healing fallback when scheduled runs are missed.

---

## Manual one-off

```powershell
# Reads .env.local automatically
pwsh -File scripts/cron/run-nudges.ps1
```

```cmd
:: Requires CRON_SECRET in the shell env
set CRON_SECRET=your-secret-here
scripts\cron\run-nudges.bat
```

```bash
# Plain curl (any shell)
curl -X POST http://localhost:3000/api/cron/nudges \
  -H "x-cron-secret: $CRON_SECRET"
```

---

## Vercel cron (future, when prod ships)

Add to `vercel.json`:

```json
{
  "crons": [
    { "path": "/api/cron/nudges", "schedule": "0 7 * * *" }
  ]
}
```

Vercel automatically signs cron requests with the `Authorization: Bearer
<CRON_SECRET>` header in newer revisions, so the endpoint will need a small
header-check shim when that ships. For now, the local Windows scripts and
manual curl are the supported paths.
