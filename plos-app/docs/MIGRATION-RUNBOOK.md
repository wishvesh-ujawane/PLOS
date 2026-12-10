# PLOS — Local Database Migration Runbook

> **Purpose** — End-to-end procedure for migrating PLOS from remote
> Supabase to local Postgres, and bootstrapping the Playwright E2E suite.
> Owner: [LocalDBAgent](.github/agents/LocalDBAgent.agent.md)

This runbook is **idempotent**. Re-running any step is safe.

> 💡 **About PowerShell:** All scripts work with Windows PowerShell 5.1 (the built-in `powershell.exe`) which ships with every Windows install. The runbook uses `powershell` throughout. If you happen to have PowerShell 7+ installed, you can substitute `pwsh` — either works. **Do not type the connection-string lines in the "expected output" blocks** — they are example output from the script, not commands.

---

## Pre-flight

You need the **local-DB PC** (the one with admin rights to install software). All commands below are PowerShell from `c:\PLOS\plos-app` unless stated.

```powershell
cd c:\PLOS\plos-app
git pull
```

You should see:
- `scripts/db/` with 5 files (bootstrap.sql, init-env.ps1, verify.ps1, dump-supabase.ps1, restore-local.ps1)
- `e2e/` with 14 files (config + helpers + 12 specs)
- `docker-compose.prod-db.yml`
- `playwright.config.ts`

---

## Phase A — Install software

### A.1  PostgreSQL 16 (native Windows)
1. Download: https://www.postgresql.org/download/windows/ → EnterpriseDB installer
2. Run installer:
   - Install dir: default
   - Components: **PostgreSQL Server, pgAdmin 4, Command Line Tools** (uncheck Stack Builder)
   - Password for `postgres` superuser: pick one and save it
   - Port: **5432** (default)
3. Add `C:\Program Files\PostgreSQL\16\bin` to your user PATH
4. Close + reopen PowerShell
5. Verify: `psql --version` → should print `psql (PostgreSQL) 16.x`

### A.2  Docker Desktop
1. Download: https://www.docker.com/products/docker-desktop/
2. Install with WSL 2 backend. Reboot if asked.
3. Launch Docker Desktop and wait for "Docker Desktop is running"
4. Verify: `docker --version` → should print `Docker version ...`

---

## Phase B — Create databases

```powershell
# Creates plos_dev + plos_test + plos_dev_user role
psql -U postgres -h localhost -p 5432 -f scripts/db/bootstrap.sql
```

When prompted for the `postgres` password, use the one you set during install.

Expected output (last few lines):
```
 database  |     owner
-----------+---------------
 plos_dev  | plos_dev_user
 plos_test | plos_dev_user
```

Then start the PROD Docker container:
```powershell
docker compose -f docker-compose.prod-db.yml up -d
docker compose -f docker-compose.prod-db.yml ps
# Should show plos-prod-db as "Up (healthy)" — wait ~10s if status is still "starting"
```

### Verify all three are reachable
```powershell
powershell -File scripts/db/verify.ps1
```

**Expected output (do NOT paste these lines as commands — they are what the script prints):**
```text
  [OK]    DEV          -> plos_dev_user@localhost:5432/plos_dev
  [OK]    TEST         -> plos_dev_user@localhost:5432/plos_test
  [OK]    PROD         -> plos_prod_user@localhost:5433/plos_prod
All three databases reachable. You may proceed.
```

If any FAIL, see Troubleshooting at the bottom.

---

## Phase C — Generate env files

```powershell
powershell -File scripts/db/init-env.ps1
```

This creates `.env.local` + `.env.production.local` with fresh random secrets. Both are gitignored. To re-roll secrets later: add `-Force`.

`.env.test` is already in the repo (committed — no real secrets).

---

## Phase D — Install npm deps + push schema

```powershell
npm install                  # picks up new @playwright/test devDep
npm run db:dev:push          # creates all Prisma tables in plos_dev
npm run db:prod:push         # creates all Prisma tables in plos_prod (empty)
npm run db:test:setup        # creates all Prisma tables in plos_test (force-reset)
```

If `db:dev:push` succeeds, your schema is live in `plos_dev`. You can now run the app:

```powershell
npm run dev
# Open http://localhost:3000 → sign up → smoke test 3 modules
```

---

## Phase E — (Optional) Migrate live Supabase data into `plos_dev`

Only do this if you want to keep your existing Supabase data. PROD stays empty per the migration plan.

### E.1  Prepare a Supabase URL backup
The old `.env.local` (with the Supabase URL) was preserved on the source PC at `.env.supabase.backup` but is **gitignored**, so it's not on this PC. Create it manually:

```powershell
# Paste your real Supabase DIRECT URL (port 5432, NOT pooler 6543)
@'
DIRECT_URL="postgresql://postgres.<project>:<password>@<host>.supabase.com:5432/postgres"
'@ | Set-Content .env.supabase.backup
```

### E.2  Dump from Supabase
```powershell
powershell -File scripts/db/legacy/dump-supabase.ps1 -FromBackup
# Writes prisma/snapshots/supabase-YYYYMMDD-HHmmss.sql
```

### E.3  Restore into `plos_dev`
```powershell
# This is DESTRUCTIVE — drops + recreates the public schema in plos_dev
powershell -File scripts/db/restore-local.ps1 -Snapshot prisma/snapshots/supabase-YYYYMMDD-HHmmss.sql
# When prompted, type:   plos_dev
```

### E.4  Re-align Prisma schema (in case Supabase had extra columns)
```powershell
npm run db:dev:push
```

---

## Phase F — Smoke tests against `plos_dev`

```powershell
npm run dev
# In a browser: visit http://localhost:3000
# 1. Sign in with your migrated user (or sign up fresh)
# 2. Open /tasks  → create a task → reload → still there?
# 3. Open /habits → create a habit → reload → still there?
# 4. Open /planning → see today's panel?
```

---

## Phase G — Production-mirror smoke test

```powershell
npm run build
npm run start            # uses .env.production.local → plos_prod on :5433
# Visit http://localhost:3000 → sign up (fresh DB) → smoke 3 modules
# Stop server: Ctrl+C
```

---

## Phase H — Playwright E2E suite

### H.1  Install browsers
```powershell
npx playwright install --with-deps chromium
```

### H.2  Run the suite
```powershell
npm run test:e2e
```

The first run will:
1. Read `.env.test` (DATABASE_URL → `plos_test`)
2. Run `prisma migrate reset --force` (wipes `plos_test` and applies the migrations; Prisma 7 no longer seeds or generates here)
3. Seed the canonical E2E user (`plos-e2e@test.local`)
4. Start `npm run dev` if not already running
5. Execute all 12 module specs (M0–M11)

Expected: all specs green. Open `playwright-report/index.html` for details.

### H.3  Useful variants
```powershell
npm run test:e2e:ui        # interactive UI mode
npm run test:e2e:headed    # see the browser
npm run test:e2e:debug     # step through with the inspector
npx playwright test e2e/m02-tasks.spec.ts  # one spec
```

---

## Done. What now?

- [ ] Confirm `powershell -File scripts/db/verify.ps1` returns green
- [ ] Confirm `npm run dev` connects to `plos_dev` (check the terminal — no `supabase.com` in the connection log)
- [ ] Confirm `npm run test:e2e` shows 12 specs green
- [ ] **Rotate your old Supabase password** in the Supabase dashboard (the old one was in `.env.local` and may have been committed in older history — best practice to rotate after migration)
- [ ] Delete the Supabase project itself only after you have confirmed all data is in `plos_dev` and you've kept the `.sql` snapshot somewhere safe

---

## Troubleshooting

### `pwsh: The term 'pwsh' is not recognized`
You don't have PowerShell 7 installed. **You don't need it** — every `pwsh` in this runbook can be replaced with `powershell` (which ships with Windows). Example: `powershell -File scripts/db/verify.ps1`.
Optional: install PowerShell 7 via `winget install --id Microsoft.PowerShell` if you prefer the newer shell.

### `'plos_dev_user@localhost:...' is not recognized as the name of a cmdlet`
You pasted an *output line* from the runbook into the terminal. Connection-string lines like `plos_dev_user@localhost:5432/plos_dev` are what the verify script **prints** — they are not commands you run. The only thing you run is `powershell -File scripts/db/verify.ps1`.

### `psql: command not found`
PATH not refreshed. Close all PowerShell windows. Open a NEW one. Try `psql --version` again.

### `connection refused` on port 5432
Postgres service not running. Open Services (`services.msc`) → find `postgresql-x64-16` → Start.

### `connection refused` on port 5433
Docker container not up. Run `docker compose -f docker-compose.prod-db.yml up -d` and wait 10s.

### `pg_dump: server version: 17.x; pg_dump version: 16.x`
Supabase is on Postgres 17. Two options:
- Install Postgres 17 client tools alongside 16, OR
- Use `pg_dump` from Docker: `docker run --rm -it postgres:17 pg_dump <url>`

### `Prisma error: P1001 — Can't reach database server`
Check `.env.local` DATABASE_URL is exactly `postgresql://plos_dev_user:plos_dev_password@localhost:5432/plos_dev`. Re-run `powershell -File scripts/db/init-env.ps1 -Force` to regenerate.

### Hosted: `prepared statement "s0" already exists` during migration
You swapped the two Neon URLs. `DIRECT_URL` must point to the **non-pooler** host (no `-pooler.` in the hostname) and must **NOT** carry `pgbouncer=true`. `DATABASE_URL` is the pooled URL and must carry `pgbouncer=true&connection_limit=1`. Fix `.env.production.hosted.local` and re-run `.\scripts\db\migrate-hosted.ps1 -Status`.

### Hosted: `password authentication failed for user "neondb_owner"`
Either the password is wrong (copy-paste truncation) or the role was reset in Neon since you copied the URL. Get a fresh URL from Neon → Connection Details, paste it back into **both** `DATABASE_URL` and `DIRECT_URL` (remembering the pooler / non-pooler hostname difference and the `pgbouncer=true` suffix on `DATABASE_URL` only).

### Hosted: `prisma:error Environment variable not found: DATABASE_URL` at runtime (Vercel)
The env var either isn't set in Vercel, or is scoped to the wrong environment (e.g. only "Production" while you're hitting a "Preview" deploy URL like `plos-<hash>-…vercel.app`).

**Fix:**
1. Vercel → Project → Settings → Environment Variables 
2. Find `DATABASE_URL` — the right column must show **all three** pills: `Production`, `Preview`, `Development`. If any are missing, click ⋯ → Edit → tick the missing scopes → Save.
3. Repeat the scope check for every key in I.5 (`DIRECT_URL`, `NEXTAUTH_SECRET`, all AI keys, `RESET_SECRET`, `CRON_SECRET`, etc.).
4. If `DATABASE_URL` is missing entirely, re-add it. **Paste the raw URL with NO surrounding double quotes.**
5. Trigger a fresh deploy: Deployments tab → ⋯ on the latest → **Redeploy** → uncheck "Use existing build cache". Env var changes don't apply to existing deploys.

### Hosted: Vercel build fails with ESLint `prefer-const` or `no-unused-vars`
Next.js production builds run `next lint` and treat lint errors as build failures (warnings are fine). `npm run dev` doesn't trigger this strictness, so the office PC won't catch it. Fix the specific error reported, commit, and push — Vercel rebuilds automatically.

### Hosted: Vercel build fails with `Type error: Property 'X' does not exist on type 'Y'`
TypeScript strict mode runs against the production build. Read the file/line shown, add the missing field to the type (or pass the missing argument at the call site), commit, push.

### Hosted: `Failed to compile` warnings about `useMemo` dependencies
These are **warnings, not errors** — they do not fail the build. Ignore them or refactor at leisure. Only `Error:` lines in the build log fail the build.

### E2E setup fails with `DATABASE_URL must end in /plos_test`
The `dotenv -e .env.test --` wrapper isn't picking up `.env.test`. Verify the file exists at the repo root and contains a `DATABASE_URL=...plos_test` line.

### Playwright `webServer` timeout
The test runner couldn't start the dev server. Open another terminal, run `npm run dev` manually, then re-run `npm run test:e2e` — the runner will reuse the existing server.

---

## Phase I — Hosted deploy (Neon + Vercel, ADL #34 / #35 / #36)

> 🏠 **Home PC only.** Office PC cannot run Prisma; provisioning + migrations all happen here.

### I.1  Create the Neon project (browser, ~5 min)

1. Go to https://neon.tech → "Sign up" → use GitHub (recommended)
2. New project:
   - Name: `plos-hosted`
   - Postgres version: **17** (latest)
   - Region: **AWS Singapore (`ap-southeast-1`)** — closest to IN
   - Database name: `plos_hosted`
3. Once created, open **Connection Details** (sidebar or main dashboard)

### I.1a  Grab the connection strings

Neon's UI shows the same URL formatted for multiple frameworks (Next.js / Prisma / Drizzle / psql / …). **Pick the `psql` tab** (or "Connection string") — it gives the raw `postgresql://…` URL with no wrapping code. Every other tab is the same URL embedded in a framework snippet; you don't need those because the wiring already exists in this repo.

You need **two** versions of the URL:

| Neon UI label | Hostname pattern | What it becomes |
|---|---|---|
| **Pooled connection** *(usually shown by default)* | host contains `-pooler.` | `DATABASE_URL` |
| **Direct connection** *(toggle "Pooled connection" OFF, or click "Show direct connection")* | host does NOT contain `-pooler.` | `DIRECT_URL` |

Both look like:
```
postgresql://neondb_owner:<PASSWORD>@ep-cool-poetry-aovnl8ui[-pooler].c-2.ap-southeast-1.aws.neon.tech/plos_hosted?sslmode=require&channel_binding=require
```

`channel_binding=require` is normal — leave it. `sslmode=require` is mandatory.

> ⚠️ **Treat the password as a secret from this moment on.** Never paste a Neon URL into chat, screenshots, GitHub issues, or anywhere outside `.env.production.hosted.local`. If you suspect a leak: Neon → Roles → `neondb_owner` → **Reset password**, then update both URLs in your env file.

### I.2  Wire the home PC to talk to Neon (one-time)

```powershell
cd c:\PLOS\plos-app
Copy-Item .env.production.hosted.example .env.production.hosted.local
notepad .env.production.hosted.local
```

Fill in **`DATABASE_URL` and `DIRECT_URL` exactly like this**:

```env
# Pooled — add &pgbouncer=true&connection_limit=1 (Prisma needs this hint).
DATABASE_URL="postgresql://neondb_owner:<PASSWORD>@ep-...-pooler.c-2.ap-southeast-1.aws.neon.tech/plos_hosted?sslmode=require&channel_binding=require&pgbouncer=true&connection_limit=1"

# Direct — same URL minus the -pooler. NO pgbouncer suffix here.
DIRECT_URL="postgresql://neondb_owner:<PASSWORD>@ep-....c-2.ap-southeast-1.aws.neon.tech/plos_hosted?sslmode=require&channel_binding=require"
```

**Why the two are different:**
- `DATABASE_URL` (pooled) → runtime queries from short-lived Vercel functions. PgBouncer keeps the connection count low. Prisma needs `pgbouncer=true&connection_limit=1` so it doesn't try to use prepared statements (PgBouncer in transaction mode rejects them).
- `DIRECT_URL` (direct) → only used by `prisma migrate deploy`. Migrations need real prepared statements, so it must bypass PgBouncer.

**Critical formatting rules:**
- ✅ **Wrap both URLs in double quotes** — they contain `&`, which PowerShell + many dotenv parsers treat as a control character if unquoted.
- ❌ Do **not** add `pgbouncer=true` to `DIRECT_URL`.
- ❌ Do **not** put either URL anywhere except `.env.production.hosted.local`. Audit's scan 15 (ADL #35) treats `*.neon.tech` outside that file as a 🔴 Critical violation.

Generate the three secrets (built-in PowerShell — no extra tools):

```powershell
# NEXTAUTH_SECRET — base64(32 bytes)
[Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))

# CRON_SECRET — hex(32 bytes)
-join ((1..32 | ForEach-Object { '{0:x2}' -f (Get-Random -Maximum 256) }))

# RESET_SECRET — hex(32 bytes). ADL #36. Keep safe — this is the admin password-reset key.
-join ((1..32 | ForEach-Object { '{0:x2}' -f (Get-Random -Maximum 256) }))
```

Paste each output into the matching line in `.env.production.hosted.local`. Then add:
- `GEMINI_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY` — from each provider's dashboard

Verify the file is gitignored (must print **nothing**):

```powershell
git status --short | Select-String 'hosted\.local'
```

### I.3  Apply migrations to Neon (one-time + on every schema change)

```powershell
.\scripts\db\migrate-hosted.ps1 -Status     # confirm Neon is reachable, no migrations applied yet
.\scripts\db\migrate-hosted.ps1             # applies every migration in prisma/migrations/
```

Expected output:
```
[OK] Hosted migrations applied successfully.
```

To verify, open Neon's SQL Editor and run:
```sql
SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY 1;
```
You should see every PLOS table (`User`, `Task`, `Habit`, `Nudge`, etc.).

### I.4  Vercel project setup (browser, ~10 min)

1. https://vercel.com → "Add New… → Project"
2. Import the `wishvesh-ujawane/PLOS` GitHub repo
3. **Root Directory**: `plos-app`  (subfolder containing `package.json`)
4. Framework Preset: **Next.js** (auto-detected)
5. Build command: leave default (`next build`)
6. Output: leave default
7. **Production Branch**: `production-main`  *(important — do NOT use `main` until ready)*

### I.5  Vercel environment variables

In Settings → Environment Variables, add every key from `.env.production.hosted.example` with the real values you put in `.env.production.hosted.local` (step I.2).

> ⚠️ **Critical rules** — getting any of these wrong produces the runtime error `Environment variable not found: DATABASE_URL` (or similar):
>
> 1. **Scope to all three environments**: tick **Production**, **Preview**, **and Development** for every var. If you only tick Production, Preview deploys (the `plos-<hash>-…vercel.app` URLs Vercel generates on every commit) will 500 with "env var not found".
> 2. **No surrounding quotes**: Vercel's UI stores the raw value. Pasting `"postgresql://…"` (with quotes) saves the quotes as part of the connection string and breaks Prisma. Strip outer `"…"` before saving.
> 3. **No `NEXT_PUBLIC_` prefix**: every secret here is server-only. Checking `NEXT_PUBLIC_*` would leak it to the browser bundle.
> 4. **Do not set `NODE_ENV`**: Vercel sets it automatically (Production/Preview/Development → `production`). Setting it manually causes subtle bugs.
> 5. **Env var changes don't apply to existing deploys**: after editing any var, you MUST trigger a fresh deploy (Deployments → three-dots → Redeploy → uncheck "Use existing build cache"). The current broken build will stay broken until you do.

Required entries:

| Key | Value source | Notes |
|---|---|---|
| `DATABASE_URL` | Neon **pooled** URL (I.1a) | Hostname has `-pooler.`; URL ends with `?sslmode=require&channel_binding=require&pgbouncer=true&connection_limit=1` |
| `DIRECT_URL` | Neon **direct** URL (I.1a) | Hostname has NO `-pooler.`; URL ends with `?sslmode=require&channel_binding=require` (NO `pgbouncer`, NO `connection_limit`) |
| `NEXTAUTH_SECRET` | Same value as I.2 | 32-byte base64 |
| `NEXTAUTH_URL` | `https://plos.cloud101.in` | Final domain (use the `*.vercel.app` URL temporarily if domain isn't attached yet) |
| `AUTH_TRUST_HOST` | `true` | Required for NextAuth v5 behind Vercel's proxy |
| `DEFAULT_AI_PROVIDER` | `gemini` | ADL #34 — first provider tried |
| `AI_FALLBACK_CHAIN` | `openai,anthropic` | Comma-separated, no spaces — order matters |
| `GEMINI_API_KEY` | https://aistudio.google.com → Get API key | Server-only |
| `GEMINI_MODEL` | `gemini-1.5-flash` *(or `gemini-2.0-flash`)* | Optional override |
| `OPENAI_API_KEY` | https://platform.openai.com → API keys | Server-only |
| `OPENAI_MODEL` | `gpt-4o-mini` | Optional override |
| `ANTHROPIC_API_KEY` | https://console.anthropic.com → API keys | Server-only |
| `ANTHROPIC_MODEL` | `claude-3-5-sonnet-latest` | Optional override |
| `CRON_SECRET` | Same value as I.2 | 32-byte hex; used by `/api/cron/*` |
| `RESET_SECRET` | Same value as I.2 | ≥16 chars; gates `/api/auth/reset-password` (ADL #36) |

❌ **Never** add `OLLAMA_BASE_URL` or `OLLAMA_MODEL` — Vercel cannot reach a home-PC daemon. Ollama stays local-only.
❌ **Never** prefix any of these with `NEXT_PUBLIC_`.
❌ **Never** set `NODE_ENV` manually.

**Verification before triggering a deploy:**

In the Vercel env var list, each row's right column should show three pills: `Production`, `Preview`, `Development`. If any row shows only one or two, click the three dots → Edit → tick the missing scopes → Save.

### I.6  First deploy

Vercel auto-deploys when you push to `production-main`. Either:
- Push any commit (e.g. the doc-cleanup batch), OR
- In Vercel UI: Deployments → "Redeploy" the latest commit on `production-main`

The build runs `prisma generate` + `next build`. It does **NOT** run `prisma migrate deploy` — that's intentional (you control schema from the home PC).

### I.7  Custom domain `plos.cloud101.in`

1. Vercel → Project → Settings → Domains → "Add"
2. Enter `plos.cloud101.in`
3. Vercel shows you the required DNS record:
   ```
   Type:  CNAME
   Name:  plos
   Value: cname.vercel-dns.com
   ```
4. Add that record in the **cloud101.in** DNS control panel
5. Back in Vercel, click "Refresh" — within a few minutes the TLS certificate provisions automatically
6. Visit https://plos.cloud101.in → should load the login page

### I.8  Production smoke test (~5 min)

1. https://plos.cloud101.in/register — create your real account
2. /login → log in
3. /settings → "AI Provider" card shows Gemini, OpenAI, Anthropic all enabled; Ollama disabled (correct — Vercel can't reach Ollama)
4. /chat → send a message → reply streams from Gemini, header shows `· gemini · gemini-2.0-flash`
5. /tasks → create a task → reload → still there (Neon is persisting)
6. /planning → renders today's template

### I.9  Going forward — typical change cycle

| Change | Who | Command |
|---|---|---|
| Code-only change | office or home PC | `git push` → Vercel auto-deploys |
| New Prisma migration | home PC only | `npm run db:dev:migrate` (local) → push → `.\scripts\db\migrate-hosted.ps1` (Neon) → Vercel auto-deploys |
| Need to reset a forgotten password | home PC only | `.\scripts\auth\admin-reset.ps1 -Email you@cloud101.in -NewPassword 'new'` *(lands in Batch 3)* |
| Update a Vercel env var | browser | Vercel UI → Settings → Env Vars → save → click "Redeploy" on latest |

### I.10  Emergency recovery

| Disaster | Recovery |
|---|---|
| Lost `RESET_SECRET` | Neon SQL console: `UPDATE "User" SET "passwordHash"='<bcrypt of new pw>' WHERE email='…'` |
| Cloud AI burning credit | Vercel UI → blank out `DEFAULT_AI_PROVIDER` → redeploy; chat returns 503 until restored |
| Schema migration failed mid-way on Neon | `.\scripts\db\migrate-hosted.ps1 -Status` to see partial state; either resolve manually or `-Reset` (DESTROYS data) |
| Need to roll back a bad deploy | Vercel UI → Deployments → click previous green deploy → "Promote to Production" |

### I.11  Local dev remains unchanged

After all this, `npm run dev` on the home PC still:
- Connects to `plos_dev` @ `localhost:5432` (not Neon)
- Uses local Ollama (not Gemini)
- Reads `.env.local` (not `.env.production.hosted.local`)

The two environments are deliberately isolated. The only file you ever touch on both sides is `prisma/schema.prisma` — migrations flow `local dev → push → hosted` via Step I.9.
