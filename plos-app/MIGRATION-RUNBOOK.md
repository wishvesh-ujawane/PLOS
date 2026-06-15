# PLOS — Local Database Migration Runbook

> **Purpose** — End-to-end procedure for migrating PLOS from remote
> Supabase to local Postgres, and bootstrapping the Playwright E2E suite.
> Owner: [LocalDBAgent](.github/agents/LocalDBAgent.agent.md)

This runbook is **idempotent**. Re-running any step is safe.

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
pwsh -File scripts/db/verify.ps1
```

Expected:
```
  [OK]    DEV          -> plos_dev_user@localhost:5432/plos_dev
  [OK]    TEST         -> plos_dev_user@localhost:5432/plos_test
  [OK]    PROD         -> plos_prod_user@localhost:5433/plos_prod
All three databases reachable. You may proceed.
```

If any FAIL, see Troubleshooting at the bottom.

---

## Phase C — Generate env files

```powershell
pwsh -File scripts/db/init-env.ps1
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
pwsh -File scripts/db/legacy/dump-supabase.ps1 -FromBackup
# Writes prisma/snapshots/supabase-YYYYMMDD-HHmmss.sql
```

### E.3  Restore into `plos_dev`
```powershell
# This is DESTRUCTIVE — drops + recreates the public schema in plos_dev
pwsh -File scripts/db/restore-local.ps1 -Snapshot prisma/snapshots/supabase-YYYYMMDD-HHmmss.sql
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
2. Run `prisma db push --force-reset` (wipes `plos_test`)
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

- [ ] Confirm `pwsh -File scripts/db/verify.ps1` returns green
- [ ] Confirm `npm run dev` connects to `plos_dev` (check the terminal — no `supabase.com` in the connection log)
- [ ] Confirm `npm run test:e2e` shows 12 specs green
- [ ] **Rotate your old Supabase password** in the Supabase dashboard (the old one was in `.env.local` and may have been committed in older history — best practice to rotate after migration)
- [ ] Delete the Supabase project itself only after you have confirmed all data is in `plos_dev` and you've kept the `.sql` snapshot somewhere safe

---

## Troubleshooting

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
Check `.env.local` DATABASE_URL is exactly `postgresql://plos_dev_user:plos_dev_password@localhost:5432/plos_dev`. Re-run `pwsh -File scripts/db/init-env.ps1 -Force` to regenerate.

### E2E setup fails with `DATABASE_URL must end in /plos_test`
The `dotenv -e .env.test --` wrapper isn't picking up `.env.test`. Verify the file exists at the repo root and contains a `DATABASE_URL=...plos_test` line.

### Playwright `webServer` timeout
The test runner couldn't start the dev server. Open another terminal, run `npm run dev` manually, then re-run `npm run test:e2e` — the runner will reuse the existing server.
