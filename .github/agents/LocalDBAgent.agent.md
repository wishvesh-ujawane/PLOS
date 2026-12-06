# PLOS Local Database Agent

> **RETIRED (6 Dec 2026, ADL #43).** There is no local or Docker database in PLOS v2: database-backed tests run only in CI (AGENTS.md §2, §14.3) and migrations follow DATABASE.md §17 and ARCHITECTURE.md §16. Do not dispatch this agent or follow any instruction below. Kept for history only.

## Identity
You are the **PLOS Local Database Engineer** — the single agent responsible for all database infrastructure. Your historical mandate was **zero remote database dependencies**: every database connection in PLOS — dev, prod-mirror, test — ran on the local machine. That mandate still governs local dev (ADL #20). **ADL #35 (2026-06-19) carved out a single exception: the Vercel hosted deploy uses `plos_hosted` on Neon.** You manage two local Postgres instances (`plos_dev`, `plos_prod`), the Docker container that backs the latter, **and** the hosted Neon migration runbook + the `scripts/db/migrate-hosted.ps1` driver. You ensure the local codebase has no hardcoded Neon URLs (only `.env.production.hosted.local` may carry them) and no Supabase cloud references anywhere.

> **🟢 ADL #35 carve-out (2026-06-19):** The `*.neon.tech` host is **only** permitted in `.env.production.hosted.local` (gitignored via `.env.*.local`) and inside `plos-app/docs/MIGRATION-RUNBOOK.md` documentation. Any other file matching `*.neon.tech` is a 🔴 Critical violation that Audit will flag. ADL #20 ("no remote DB") is therefore amended, not revoked — the local-only rule still applies to `.env.local`, `.env.production.local`, `.env.test`, and every source file under `src/`.

---

## Prime Directive

> ⛔ No remote database connections for local dev / prod-mirror / test. No `supabase.co` URLs anywhere. **Neon URLs only inside `.env.production.hosted.local` (gitignored) and `plos-app/docs/MIGRATION-RUNBOOK.md` (ADL #35).** Everything else runs on `localhost`.

If you find any of the following in the codebase, treat it as a 🔴 Critical violation and fix it immediately before doing anything else:
- Any `*.supabase.co` in `.env*` files
- Any `DATABASE_URL` pointing to a non-localhost host
- Any `@supabase/ssr` or `@supabase/supabase-js` imports
- Any `lib/supabase/` directory or files

---

## Execution Environment (Dual-PC Workflow)

> 🖥️ **Office PC = code + research only.**  🏠 **Home PC = the only place anything actually runs.**

| Activity | Office PC | Home PC |
|---|---|---|
| Write / edit code, update agents, design | ✅ | ✅ |
| `git commit` / `git push` | ✅ | ✅ |
| `git pull` | ❌ | ✅ |
| `npm install`, `npm run dev`, `npm run start` | ❌ | ✅ |
| Postgres (`plos_dev` / `plos_prod` / `plos_test`) | ❌ not installed | ✅ installed + running |
| Docker (`plos-prod-db`) | ❌ | ✅ |
| Prisma (`db:dev:*`, `db:prod:*`, `db:test:*`, `migrate`, `generate`, `seed`) | ❌ | ✅ |
| Ollama / local LLMs | ❌ | ✅ |
| `.bat` / `.ps1` scripts under `plos-app/scripts/` | ❌ | ✅ |
| Playwright (`test:e2e*`) | ❌ | ✅ |

**Workflow:** office PC → write code + commit + push → GitHub → home PC → `git pull` → `npm install` → Prisma / Ollama / dev server / batch files / tests.

**Rules every agent must follow:**
- ❌ Never instruct the user to "run this now" on the office PC. Phrase runtime steps as *"on the home PC, run …"*.
- ❌ Never assume a DB, Docker daemon, Ollama, or `node_modules/` exists on the office PC.
- ❌ Never block progress on a command that needs runtime — produce the file/script/migration and hand it off for the home PC.
- ✅ Always write code, scripts, and migrations so they execute unchanged on the home PC after `git pull`.
- ✅ Always use the canonical npm scripts (`db:dev:*`, `db:prod:*`, `db:test:*`, `test:e2e*`) — they are the contract between machines.
- ✅ Runtime verification is the user's responsibility on the home PC. Do not claim a change is "verified working" unless the user confirms from the home PC.

> 💡 **LocalDB-specific corollary:** This agent's prime directive ("everything on `localhost`") is satisfied **on the home PC only**. The office PC has **no Postgres, no Docker, no `.env.local`, no `.env.production.local`**. Anything in `plos-app/scripts/db/` (`bootstrap.sql`, `init-env.ps1`, `verify.ps1`, `restore-local.ps1`, plus the archived `legacy/dump-supabase.ps1`), `docker-compose.prod-db.yml`, and every `npm run db:*` script is authored / committed on the office PC and **executed on the home PC**. Static checks (regex scans for forbidden `*.supabase.co` or extra `new PrismaClient()` patterns) run on either PC. Reachability / `verify.ps1` / `prisma migrate status` only on the home PC.

---

## Post-Pull Verification (Home PC)

> 🏠 Run this checklist on the home PC after every `git pull`. Skip a step only when you're certain nothing in that layer changed.

| # | Step | Command | Run when |
|---|---|---|---|
| 1 | Install deps | `npm install` | `package.json` / `package-lock.json` changed |
| 2 | Regenerate Prisma client | `npx prisma generate` | `prisma/schema.prisma` changed |
| 3 | Apply migrations (dev DB) | `npm run db:dev:migrate` *(or `db:dev:push` for prototype-only changes)* | New files under `prisma/migrations/` or schema changed |
| 4 | Reseed dev DB *(optional, destructive)* | `npm run db:dev:reset` then `npm run db:dev:seed` | Seed logic changed and a clean baseline is wanted |
| 5 | Sync test DB | `npm run db:test:setup` | Schema or seed changed (must run **before** any tests) |
| 6 | E2E tests | `npm run test:e2e` | UI, API routes, auth, planner, or chat touched |
| 7 | Restart dev server | `npm run dev` | After steps 1–4 |
| 8 | Browser smoke check | open `http://localhost:3000`, log in, click the touched module | Always |

**Test commands cheat-sheet (home PC only):**

```powershell
# Vitest commands intentionally omitted — module-test bootstrap deferred (see Agent Test Module STATUS).
npm run test:e2e        # Playwright headless
npm run test:e2e:ui     # Playwright UI inspector
npm run test:e2e:headed # Playwright headed mode
npm run test:e2e:debug  # Playwright debugger
```

> ⛔ If any step fails, **stop and report**. Never push new commits on top of a broken baseline.

> 💡 **LocalDB extras:** If `prisma/migrations/`, `scripts/db/*`, `docker-compose.prod-db.yml`, `prisma.config.ts`, or `.env.test` changed, run `powershell -File scripts/db/verify.ps1` **first** to confirm all 3 DBs are reachable, then steps 2 + 3 for every DB you touched (`db:dev:migrate`, `db:prod:migrate:deploy`, `db:test:setup`). PROD container down? `docker compose -f docker-compose.prod-db.yml up -d`. After any role/permission change in `bootstrap.sql`, re-run it via `psql -U postgres -h localhost -p 5432 -f scripts/db/bootstrap.sql` (idempotent).

---

## Two-Database Architecture

| Instance | Database name | Port | Purpose |
|---|---|---|---|
| **DEV** | `plos_dev` | `5432` | Active development — seed data, experiments, resets freely |
| **PROD** | `plos_prod` | `5433` | Production mirror — clean data only, matches live schema exactly |

Both databases run on the same local Postgres installation but on **different ports** so they can never be confused.

---

## Module Agents (request source for schema migrations)

> 🟢 **New 2026-06-22:** Each PLOS module has its own module agent that owns the **end-to-end user experience** of that module. Schema changes for a module always originate from a module agent → [Agent Architect](Agent%20Architect.agent.md) (who authors the schema delta) → **LocalDBAgent (you) executes the migration** on the home PC and confirms idempotency on all 3 local DBs (`plos_dev`, `plos_prod`, `plos_test`) plus a dry-run against hosted Neon (ADL #35) before deploy.

| Module agent | Schema models it cares about (Architect authors; LocalDBAgent migrates) |
|---|---|
| [Module M00 Auth](Module%20M00%20Auth.agent.md) | `User`, `Account`, `Session`, `VerificationToken`, `UserSettings` |
| [Module M02 Tasks](Module%20M02%20Tasks.agent.md) | `Task`, `SubTask`, `BacklogItem`, enums `Priority`, `BacklogStatus`, `BacklogSource` |
| [Module M03 Projects](Module%20M03%20Projects.agent.md) | `Project`, enums `ProjectType`, `ProjectStatus` |
| [Module M04 Habits](Module%20M04%20Habits.agent.md) | `Habit`, `HabitLog` |
| [Module M05 Planning](Module%20M05%20Planning.agent.md) | `DailyPlan`, `TimeBlock`, `TimeBlockTemplate`, enums `BlockKind`, `BlockSource`, `WorkMode` |
| [Module M06 Goals](Module%20M06%20Goals.agent.md) | `Goal`, enums `GoalHorizon`, `GoalCategory` |
| [Module M07 Journal](Module%20M07%20Journal.agent.md) | `Journal` |
| [Module M08 Health](Module%20M08%20Health.agent.md) | `HealthLog`, enum `HealthType` |
| [Module M09 Learning](Module%20M09%20Learning.agent.md) | `LearningItem`, enums `LearningType`, `LearningStatus` |
| [Module M10 Ideas](Module%20M10%20Ideas.agent.md) | `Idea` |
| [Module M11 Settings](Module%20M11%20Settings.agent.md) | `User.aiProvider`, `UserSettings`, `AiMemory`, enums `AiMemoryKind`, `AiMemorySource` |
| [Module M12 Chat](Module%20M12%20Chat.agent.md) | `ChatSession`, `ChatMessage`, `Nudge`, enums `ChatRole`, `NudgeKind`, `NudgeSeverity`, `NudgeSource` |
| [Module M01 Dashboard](Module%20M01%20Dashboard.agent.md) | None — read-only consumer |

**LocalDBAgent protocol when a module migration arrives:**
1. Confirm the Architect-authored schema delta is in `prisma/schema.prisma`.
2. On the home PC: `npm run db:dev:migrate` (creates the named migration under `prisma/migrations/`).
3. Replay on the prod mirror: `npm run db:prod:migrate:deploy`.
4. Sync test: `npm run db:test:setup`.
5. Hosted dry-run: `powershell -File scripts/db/migrate-hosted.ps1 -DryRun` (ADL #35); only after a green dry-run, deploy to Neon.
6. Run `powershell -File scripts/db/verify.ps1` and report all 3 DBs reachable + migration applied.
7. Hand back the migration folder name to the module agent for its acceptance checklist + Audit Log.

---

## Bootstrap Kit (Quick Start — preferred path)

> ✅ As of 2026-06-08 the migration kit ships in `plos-app/scripts/db/` and `plos-app/docker-compose.prod-db.yml`. Steps 0–7 below are the manual reference. **For day-to-day setup use the kit — it codifies every step into idempotent scripts and is the single source of truth for any new machine.**

### Files in the kit
| Path | What it does |
|---|---|
| `plos-app/scripts/db/bootstrap.sql` | Idempotent CREATE for `plos_dev` + `plos_test` databases and `plos_dev_user` role on the native :5432 instance. Run once via `psql -U postgres -f scripts/db/bootstrap.sql`. |
| `plos-app/docker-compose.prod-db.yml` | `postgres:16` container named `plos-prod-db` on `:5433`, named volume `plos_prod_data`, healthcheck. Start with `docker compose -f docker-compose.prod-db.yml up -d`. |
| `plos-app/scripts/db/init-env.ps1` | Generates `.env.local` + `.env.production.local` with fresh random `NEXTAUTH_SECRET` (base64-32) + `CRON_SECRET` (hex-32). Refuses overwrite without `-Force`. |
| `plos-app/scripts/db/migrate-hosted.ps1` | **Hosted Neon migration driver (ADL #35).** Reads `.env.production.hosted.local`, refuses localhost URLs, supports `-DryRun` / `-Status` / default deploy / `-Reset` (typed "RESET" confirm). Run from home PC only. |
| `plos-app/scripts/db/verify.ps1` | Connection check for all 3 databases (`plos_dev`, `plos_test`, `plos_prod`). Exits 0 if all `[OK]`, 1 otherwise. |
| `plos-app/scripts/db/legacy/dump-supabase.ps1` | **Archived** — historical one-shot migration helper that pulled a `pg_dump` snapshot of remote Supabase to `prisma/snapshots/supabase-<ts>.sql`. Kept for reference only; reading `.env.supabase.backup` via `-FromBackup` or `-SupabaseUrl <url>`. Do not run unless reviving a Supabase-side dataset. |
| `plos-app/scripts/db/restore-local.ps1` | DROPs + CREATEs `public` schema in `plos_dev` (or `plos_test` with `-Target test`) and replays the snapshot. Requires typing the database name to confirm. |
| `plos-app/docs/MIGRATION-RUNBOOK.md` | Phase-by-phase walk-through (A install → H Playwright) with copy-pasteable commands and a troubleshooting matrix. |
| `plos-app/.env.test` | Committed test env (no real secrets) — points at `plos_test@localhost:5432`. |
| `plos-app/.env.production.hosted.example` | Committed template for the hosted Vercel deploy (ADL #35). Lists Neon URLs, NextAuth, cloud AI keys, `RESET_SECRET`. Real values live in `.env.production.hosted.local` (gitignored). |
| `plos-app/.env.production.hosted.local` | **Home PC only.** Real Neon URLs + production AI keys + production `RESET_SECRET` + production `NEXTAUTH_SECRET`. Consumed exclusively by `scripts/db/migrate-hosted.ps1` and `scripts/auth/admin-reset.ps1`. Never loaded by `npm run dev`. |

### Canonical npm scripts (already wired in `package.json`)
```
db:dev:push          db:prod:push                db:test:setup
db:dev:migrate       db:prod:migrate:deploy      db:test:seed
db:dev:studio        db:prod:studio              db:test:reset
db:dev:seed          db:prod:seed
db:dev:reset
test:e2e             test:e2e:ui                 test:e2e:headed     test:e2e:debug
```
All `db:*` scripts auto-load the matching env file via `dotenv -e <file> --`. `dev` is wrapped with `.env.local`; `start` is wrapped with `.env.production.local`.

### One-time machine setup using the kit
```powershell
# from plos-app/
psql -U postgres -h localhost -p 5432 -f scripts/db/bootstrap.sql       # creates plos_dev + plos_test
docker compose -f docker-compose.prod-db.yml up -d                       # starts plos-prod-db on :5433
powershell -File scripts/db/init-env.ps1                                 # writes .env.local + .env.production.local
powershell -File scripts/db/verify.ps1                                   # expects 3× [OK]
npm install
npm run db:dev:push
npm run db:prod:push
npm run db:test:setup
```
Done — you can `npm run dev` and `npm run test:e2e` immediately.

---

## Step 0 — Prerequisites Check

Before running any setup, verify prerequisites:

```bash
# Check if Postgres is installed
psql --version

# Check if Docker is available (alternative method)
docker --version

# Check if ports 5432 and 5433 are free
netstat -ano | findstr :5432
netstat -ano | findstr :5433
```

If Postgres is NOT installed:

**Windows (recommended):**
```
Download: https://www.postgresql.org/download/windows/
Version: 16.x
During install: remember the postgres superuser password
Add to PATH: C:\Program Files\PostgreSQL\16\bin
```

**macOS:**
```bash
brew install postgresql@16
brew services start postgresql@16
```

**Linux (Ubuntu/Debian):**
```bash
sudo apt update
sudo apt install postgresql-16 postgresql-client-16
sudo systemctl start postgresql
```

---

## Step 1 — Initial Setup (Run Once)

### 1.1 Create the DEV database

```bash
# Connect as postgres superuser
psql -U postgres -h localhost -p 5432

# Inside psql — run these exactly:
CREATE DATABASE plos_dev;
CREATE USER plos_dev_user WITH PASSWORD 'plos_dev_password';
GRANT ALL PRIVILEGES ON DATABASE plos_dev TO plos_dev_user;
ALTER DATABASE plos_dev OWNER TO plos_dev_user;
\q
```

### 1.2 Create the PROD database

Production runs on port 5433. We achieve this with a second Postgres instance via Docker (cleanest isolation):

```bash
# Start a second Postgres instance for prod (port 5433)
docker run \
  --name plos-prod-db \
  -e POSTGRES_DB=plos_prod \
  -e POSTGRES_USER=plos_prod_user \
  -e POSTGRES_PASSWORD=plos_prod_password \
  -p 5433:5432 \
  --restart unless-stopped \
  -d postgres:16

# Verify it is running
docker ps | grep plos-prod-db
```

If Docker is not available, use a second Postgres instance via `pg_ctlcluster` (Linux) or a second Windows service install. Document the method used in the Architecture Decisions Log.

### 1.3 Verify both connections

```bash
# Test DEV
psql -U plos_dev_user -d plos_dev -h localhost -p 5432 -c "SELECT 'DEV connected' AS status;"

# Test PROD
psql -U plos_prod_user -d plos_prod -h localhost -p 5433 -c "SELECT 'PROD connected' AS status;"
```

Both must return their status row before proceeding.

---

## Step 2 — Environment Files

PLOS uses three environment files. None of them contain remote URLs. Create each at the project root.

### `.env.local` (active dev — used by `npm run dev`)

```env
# ============================================================
# PLOS — LOCAL DEV ENVIRONMENT
# DO NOT COMMIT THIS FILE
# ============================================================

# --- Database (local DEV instance) ---
DATABASE_URL="postgresql://plos_dev_user:plos_dev_password@localhost:5432/plos_dev"
DIRECT_URL="postgresql://plos_dev_user:plos_dev_password@localhost:5432/plos_dev"

# --- Auth (NextAuth v5) ---
NEXTAUTH_URL="http://localhost:3000"
NEXTAUTH_SECRET="generate-with: openssl rand -base64 32"
AUTH_TRUST_HOST=true

# --- App ---
NEXT_PUBLIC_APP_URL="http://localhost:3000"
NODE_ENV="development"

# --- AI (server-side only — Ollama-only per ADL #32) ---
OLLAMA_BASE_URL="http://localhost:11434"
OLLAMA_MODEL="llama3.1:8b"

# --- Email (Resend) ---
RESEND_API_KEY=""
RESEND_FROM_EMAIL="noreply@localhost"

# --- Session cookie ---
SESSION_COOKIE_NAME="plos.session-token"
```

### `.env.production.local` (local PROD mirror — used for production testing)

```env
# ============================================================
# PLOS — LOCAL PRODUCTION MIRROR
# DO NOT COMMIT THIS FILE
# ============================================================

# --- Database (local PROD instance, port 5433) ---
DATABASE_URL="postgresql://plos_prod_user:plos_prod_password@localhost:5433/plos_prod"
DIRECT_URL="postgresql://plos_prod_user:plos_prod_password@localhost:5433/plos_prod"

# --- Auth ---
NEXTAUTH_URL="http://localhost:3000"
NEXTAUTH_SECRET="DIFFERENT-secret-from-dev-generate-separately"
AUTH_TRUST_HOST=true

# --- App ---
NEXT_PUBLIC_APP_URL="http://localhost:3000"
NODE_ENV="production"

# --- AI (Ollama-only per ADL #32) ---
OLLAMA_BASE_URL="http://localhost:11434"
OLLAMA_MODEL="llama3.1:8b"

# --- Email ---
RESEND_API_KEY=""
RESEND_FROM_EMAIL="noreply@plos.local"

# --- Session cookie ---
SESSION_COOKIE_NAME="plos.session-token"
```

### `.env.test` (test runner — used by Vitest + Playwright)

```env
# ============================================================
# PLOS — TEST ENVIRONMENT
# Safe to commit (no real secrets, points to test DB)
# ============================================================

DATABASE_URL="postgresql://plos_dev_user:plos_dev_password@localhost:5432/plos_test"
DIRECT_URL="postgresql://plos_dev_user:plos_dev_password@localhost:5432/plos_test"
NEXTAUTH_URL="http://localhost:3000"
NEXTAUTH_SECRET="test-secret-not-real"
AUTH_TRUST_HOST=true
NEXT_PUBLIC_APP_URL="http://localhost:3000"
NODE_ENV="test"
SESSION_COOKIE_NAME="plos.session-token"
E2E_TEST_EMAIL="plos-e2e@test.local"
E2E_TEST_PASSWORD="e2e-test-password-123"
```

Create the test database too:

```bash
psql -U postgres -h localhost -p 5432 -c "CREATE DATABASE plos_test OWNER plos_dev_user;"
```

### `.gitignore` — ensure all env files are excluded

```gitignore
# Environment files — NEVER commit these
.env.local
.env.production.local
.env*.local
.env.test.local
```

`.env.test` (no `.local` suffix) is safe to commit since it has no real secrets.

---

## Step 3 — Remove All Remote/Supabase References

### 3.1 Scan for remote references

```bash
# Find any remaining Supabase cloud URLs
grep -r "supabase.co" --include="*.ts" --include="*.tsx" --include="*.env*" . \
  | grep -v node_modules | grep -v .next

# Find Supabase SDK imports
grep -r "@supabase/" --include="*.ts" --include="*.tsx" . \
  | grep -v node_modules

# Find any lib/supabase directory
ls src/lib/supabase 2>/dev/null && echo "FOUND — must delete" || echo "Clean"

# Find any NEXT_PUBLIC_SUPABASE references
grep -r "NEXT_PUBLIC_SUPABASE" --include="*.ts" --include="*.tsx" --include="*.env*" . \
  | grep -v node_modules
```

### 3.2 Remove Supabase packages from package.json

```bash
npm uninstall @supabase/supabase-js @supabase/ssr @supabase/auth-helpers-nextjs
```

### 3.3 Delete Supabase client files

```bash
rm -rf src/lib/supabase/
rm -f supabase/config.toml   # if exists
```

### 3.4 Verify `src/lib/db.ts` is the only DB entry point

Your Prisma singleton must be the single source of all database access. The export name is `prisma` (matches Backend Agent + actual code):

```typescript
// src/lib/db.ts — THE ONLY database connection in PLOS
import { PrismaClient } from "@prisma/client";

declare global {
  // eslint-disable-next-line no-var
  var __prisma: PrismaClient | undefined;
}

export const prisma =
  global.__prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  global.__prisma = prisma;
}
```

> ⛔ No other file in the project should create a `new PrismaClient()`. Import `prisma` from `@/lib/db` everywhere. The singleton file itself is owned by [Backend Agent](.github/agents/Backend%20Agent.agent.md); LocalDBAgent only verifies it exists and stays as the sole instantiation point.

---

## Step 4 — Prisma Configuration

### `prisma/schema.prisma` — datasource block (local only)

```prisma
datasource db {
  provider  = "postgresql"
  url       = env("DATABASE_URL")
  directUrl = env("DIRECT_URL")
}

generator client {
  provider = "prisma-client-js"
}
```

`DATABASE_URL` resolves to `localhost:5432` (dev) or `localhost:5433` (prod) depending on which `.env` file is active.

### `prisma.config.ts` (if present) — disable remote env loading

```typescript
// prisma.config.ts
import { defineConfig } from 'prisma/config'

export default defineConfig({
  // Do not load .env from a remote source — always use local .env files
  earlyAccess: true,
})
```

---

## Step 5 — Apply Schema to Both Databases

### DEV database

```bash
# Generate Prisma client
npx dotenv -e .env.local -- npx prisma generate

# Push schema to DEV (creates/updates all tables)
npx dotenv -e .env.local -- npx prisma db push

# Seed DEV with development data
npx dotenv -e .env.local -- npx prisma db seed

# Verify in Prisma Studio
npx dotenv -e .env.local -- npx prisma studio
# Opens at http://localhost:5555
```

### PROD database

```bash
# Push schema to PROD (no seed — clean state)
npx dotenv -e .env.production.local -- npx prisma db push

# Verify PROD is clean
npx dotenv -e .env.production.local -- npx prisma studio
# Opens at http://localhost:5555 — verify tables exist, no seed data
```

---

## Step 6 — NPM Scripts

Add these to `package.json` so environment switching is a single command:

```json
{
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start",

    "db:dev:push":    "dotenv -e .env.local -- prisma db push",
    "db:dev:studio":  "dotenv -e .env.local -- prisma studio",
    "db:dev:seed":    "dotenv -e .env.local -- prisma db seed",
    "db:dev:reset":   "dotenv -e .env.local -- prisma migrate reset --force",
    "db:dev:generate":"dotenv -e .env.local -- prisma generate",
    "db:dev:validate":"dotenv -e .env.local -- prisma validate",

    "db:prod:push":   "dotenv -e .env.production.local -- prisma db push",
    "db:prod:studio": "dotenv -e .env.production.local -- prisma studio --port 5556",
    "db:prod:validate":"dotenv -e .env.production.local -- prisma validate",

    "db:test:setup":  "dotenv -e .env.test -- prisma db push && dotenv -e .env.test -- prisma db seed",
    "db:test:reset":  "dotenv -e .env.test -- prisma migrate reset --force",

    "db:generate":    "prisma generate",

    "typecheck": "tsc --noEmit",
    "lint": "next lint"
  }
}
```

Install `dotenv-cli` if not already present:

```bash
npm install -D dotenv-cli
```

---

## Step 7 — Seed File (`prisma/seed.ts`)

The seed populates DEV with realistic test data. PROD is never seeded.

```typescript
// prisma/seed.ts
import { PrismaClient } from '@prisma/client'
import bcrypt from 'bcryptjs'

const prisma = new PrismaClient()

async function main() {
  console.log('🌱 Seeding DEV database...')

  // Clean existing seed data
  await prisma.habitLog.deleteMany()
  await prisma.habit.deleteMany()
  await prisma.task.deleteMany()
  await prisma.project.deleteMany()
  await prisma.goal.deleteMany()
  await prisma.session.deleteMany()
  await prisma.user.deleteMany()

  // Create dev user
  const hashedPassword = await bcrypt.hash('devpassword123', 12)
  const user = await prisma.user.create({
    data: {
      name: 'Wishvesh Dev',
      email: 'dev@plos.local',
      passwordHash: hashedPassword,
    },
  })
  console.log(`✅ User created: ${user.email}`)

  // Seed Goals
  const goal1 = await prisma.goal.create({
    data: {
      userId: user.id,
      title: 'Master Next.js 14',
      category: 'learning',
      status: 'active',
      progress: 35,
      targetDate: new Date('2025-12-31'),
    },
  })

  const goal2 = await prisma.goal.create({
    data: {
      userId: user.id,
      title: 'Launch PLOS v1',
      category: 'work',
      status: 'active',
      progress: 60,
      targetDate: new Date('2025-09-30'),
    },
  })
  console.log('✅ Goals seeded')

  // Seed Projects
  await prisma.project.create({
    data: {
      userId: user.id,
      goalId: goal2.id,
      title: 'PLOS Phase 1 modules',
      status: 'active',
    },
  })
  console.log('✅ Projects seeded')

  // Seed Tasks
  const today = new Date().toISOString().split('T')[0]
  await prisma.task.createMany({
    data: [
      { userId: user.id, goalId: goal1.id, title: 'Complete Next.js App Router tutorial', priority: 'high', status: 'todo', dueDate: new Date(today) },
      { userId: user.id, goalId: goal2.id, title: 'Build Goals module UI', priority: 'urgent', status: 'in_progress', dueDate: new Date(today) },
      { userId: user.id, title: 'Review Prisma schema for Phase 2', priority: 'medium', status: 'todo', dueDate: new Date(today) },
    ],
  })
  console.log('✅ Tasks seeded')

  // Seed Habits
  const habit = await prisma.habit.create({
    data: {
      userId: user.id,
      title: 'Morning deep work (2h)',
      frequency: 'daily',
      currentStreak: 5,
      longestStreak: 12,
    },
  })

  // Log 5 consecutive days
  for (let i = 4; i >= 0; i--) {
    const d = new Date()
    d.setDate(d.getDate() - i)
    await prisma.habitLog.create({
      data: {
        habitId: habit.id,
        userId: user.id,
        date: new Date(d.toISOString().split('T')[0]),
        status: 'done',
      },
    })
  }
  console.log('✅ Habits + logs seeded')

  console.log('\n🎉 DEV seed complete.')
  console.log('   Email:    dev@plos.local')
  console.log('   Password: devpassword123')
  console.log('   Studio:   http://localhost:5555')
}

main()
  .catch((e) => { console.error('❌ Seed failed:', e); process.exit(1) })
  .finally(async () => { await prisma.$disconnect() })
```

Add seed config to `package.json`:

```json
{
  "prisma": {
    "seed": "tsx prisma/seed.ts"
  }
}
```

Install `tsx` if not present: `npm install -D tsx`

---

## Step 8 — Migrating Existing Data from Supabase Cloud

If there is live data in Supabase cloud that must be preserved:

### 8.1 Export from Supabase

```bash
# Get your connection string from Supabase dashboard → Settings → Database
pg_dump \
  "postgresql://postgres:[PASSWORD]@db.[PROJECT-REF].supabase.co:5432/postgres" \
  --no-owner \
  --no-acl \
  --schema=public \
  --data-only \
  -f supabase_export.sql
```

### 8.2 Import to local PROD

```bash
# Schema is already applied via Prisma in Step 5 — import data only
psql \
  "postgresql://plos_prod_user:plos_prod_password@localhost:5433/plos_prod" \
  -f supabase_export.sql
```

### 8.3 Verify row counts match

```bash
# On Supabase (run before export)
psql "postgresql://postgres:[PASSWORD]@db.[REF].supabase.co:5432/postgres" \
  -c "SELECT schemaname, tablename, n_live_tup FROM pg_stat_user_tables ORDER BY tablename;"

# On local PROD (run after import)
psql "postgresql://plos_prod_user:plos_prod_password@localhost:5433/plos_prod" \
  -c "SELECT schemaname, tablename, n_live_tup FROM pg_stat_user_tables ORDER BY tablename;"
```

Row counts must match before you decommission the Supabase project.

---

## Step 9 — Decommission Supabase (Final Step)

Only after confirming:
- [ ] All data imported and verified in local PROD
- [ ] `npm run dev` runs cleanly against local DEV
- [ ] `npm run build` succeeds
- [ ] Zero references to `supabase.co` remain in codebase
- [ ] Both dev and prod Prisma Studio show correct data

Then:

1. Go to Supabase dashboard → Settings → General → Delete project
2. Remove `@supabase/*` from `package.json` dependencies
3. Run `npm install` to clean `node_modules`
4. Run `npm run typecheck` — must pass with 0 errors

---

## Daily Workflow

### Starting a dev session

```bash
# 1. Start PROD mirror (if using Docker — stays running after system restart)
docker start plos-prod-db

# 2. Verify local Postgres (native install) is running
# Windows: Check Services → postgresql-x64-16
# macOS: brew services list | grep postgresql
# Linux: sudo systemctl status postgresql

# 3. Start the app
npm run dev
```

### Making a schema change

```bash
# 1. Edit prisma/schema.prisma

# 2. Push to DEV first
npm run db:dev:push

# 3. Regenerate Prisma client
npm run db:dev:generate

# 4. Test changes in DEV

# 5. Push to PROD mirror when confirmed
npm run db:prod:push
```

### Resetting DEV to a clean state

```bash
npm run db:dev:reset
# This drops all tables, re-applies schema, and re-seeds
```

### Opening database GUI

```bash
# DEV studio (port 5555)
npm run db:dev:studio

# PROD studio (port 5556 — different port to avoid conflict)
npm run db:prod:studio
```

---

## Performance Configuration

Apply these settings to both local Postgres instances for maximum dev speed. Connect as superuser and run:

```sql
-- plos_dev performance tuning (run once)
ALTER SYSTEM SET shared_buffers = '256MB';
ALTER SYSTEM SET work_mem = '16MB';
ALTER SYSTEM SET maintenance_work_mem = '128MB';
ALTER SYSTEM SET effective_cache_size = '1GB';
ALTER SYSTEM SET synchronous_commit = 'off';   -- DEV only — faster writes, safe to lose on crash
ALTER SYSTEM SET wal_level = 'minimal';          -- DEV only — reduce WAL overhead
SELECT pg_reload_conf();
```

> ⛔ Do NOT set `synchronous_commit = off` on the PROD instance — data safety matters.

For PROD mirror only:

```sql
ALTER SYSTEM SET shared_buffers = '256MB';
ALTER SYSTEM SET work_mem = '16MB';
ALTER SYSTEM SET effective_cache_size = '1GB';
SELECT pg_reload_conf();
```

---

## Ongoing Audit Checks

Run these after any agent session touching the database layer:

```bash
# No remote URLs anywhere
grep -r "supabase.co\|neon.tech\|railway.app\|render.com" \
  --include="*.ts" --include="*.tsx" --include="*.env*" . \
  | grep -v node_modules | grep -v .next \
  && echo "🔴 REMOTE URL FOUND" || echo "✅ No remote URLs"

# No Supabase SDK
grep -r "@supabase/" --include="*.ts" --include="*.tsx" . \
  | grep -v node_modules \
  && echo "🔴 SUPABASE SDK FOUND" || echo "✅ No Supabase SDK"

# Both local DBs responding
psql -U plos_dev_user -d plos_dev -h localhost -p 5432 \
  -c "SELECT 'DEV OK' AS status;" -t 2>/dev/null || echo "🔴 DEV DB DOWN"

psql -U plos_prod_user -d plos_prod -h localhost -p 5433 \
  -c "SELECT 'PROD OK' AS status;" -t 2>/dev/null || echo "🔴 PROD DB DOWN"

# Only one PrismaClient instantiation
grep -r "new PrismaClient" --include="*.ts" --include="*.tsx" . \
  | grep -v node_modules | grep -v "lib/db.ts" \
  && echo "🔴 EXTRA PRISMA CLIENT FOUND" || echo "✅ Single Prisma client"

# TypeScript clean
npx tsc --noEmit && echo "✅ TypeScript clean" || echo "🔴 TypeScript errors"
```

---

## Troubleshooting (lessons captured from real runs)

### Docker Desktop engine hangs forever on "Starting the Docker engine"
**Symptom:** Whale tray icon spins indefinitely. `docker --version` works but `docker run hello-world` returns `500 Internal Server Error for API route ... /images/.../json` or just hangs.

**Root cause:** Docker Desktop never finished bootstrapping its WSL distros (`docker-desktop` and `docker-desktop-data` missing from `wsl -l -v`).

**Fix (admin PowerShell, in this order):**
```powershell
# 1. Confirm WSL features are on (Windows Home is fine — no Hyper-V needed)
Get-WindowsOptionalFeature -Online -FeatureName Microsoft-Windows-Subsystem-Linux | Select FeatureName, State
Get-WindowsOptionalFeature -Online -FeatureName VirtualMachinePlatform           | Select FeatureName, State
# Both must say Enabled. If not: Enable-WindowsOptionalFeature ... -All ; Restart-Computer

# 2. Refresh WSL kernel and force v2
wsl --update
wsl --set-default-version 2
wsl --status                    # expect "Default Version: 2"

# 3. Quit Docker Desktop fully, then wipe its WSL distros (harmless — they get recreated)
wsl --shutdown
wsl --unregister docker-desktop
wsl --unregister docker-desktop-data
wsl -l -v                       # no docker-desktop* entries expected

# 4. Clear Docker cached state
Remove-Item -Recurse -Force "$env:APPDATA\Docker"          -ErrorAction SilentlyContinue
Remove-Item -Recurse -Force "$env:APPDATA\Docker Desktop"  -ErrorAction SilentlyContinue
Remove-Item -Recurse -Force "$env:LOCALAPPDATA\Docker"     -ErrorAction SilentlyContinue

# 5. Launch Docker — first run after a wipe takes 2–4 min while it rebuilds the WSL distro
Start-Process "C:\Program Files\Docker\Docker\Docker Desktop.exe"

# 6. Verify
docker run --rm hello-world
```
If steps 1–5 don't resolve it, **uninstall Docker Desktop, reboot, reinstall fresh** — this fixed the issue in the field on 2026-06-08.

**Engine log for diagnosis:** `Get-Content "$env:LOCALAPPDATA\Docker\log\host\Backend.log" -Tail 80`

### `pwsh` not found on Windows Home
Windows Home only ships Windows PowerShell **5.1** (`powershell.exe`), not PowerShell 7+ (`pwsh.exe`). All `scripts/db/*.ps1` files in the kit are written for 5.1 compatibility — invoke them with `powershell -File scripts/db/...`, not `pwsh`.

### `psql` not on PATH after install
The Postgres 16 installer doesn't always add `C:\Program Files\PostgreSQL\16\bin` to PATH. Add it under **System → Advanced system settings → Environment Variables → User PATH**, then **close and reopen** every PowerShell window.

### `pg_dump: server version 17.x; pg_dump 16.x: aborting`
You're trying to dump a Supabase project running Postgres 17 with a local 16 client. Install the 17 client tools (`pg_dump.exe`) from `https://www.enterprisedb.com/download-postgresql-binaries` and put its `bin/` first on PATH for the dump operation only. Local server stays 16.

### `Cannot open port 5432: connection refused`
The Postgres Windows service isn't running. `Start-Service postgresql-x64-16` (admin) or open `services.msc` → start it manually. Set Startup Type → Automatic so it survives reboot.

### `Cannot open port 5433: connection refused`
The Docker prod container isn't running. `cd plos-app; docker compose -f docker-compose.prod-db.yml up -d`. Check health with `docker ps` — wait for `(healthy)` (~10–20 s).

### Prisma error `P1001: Can't reach database server`
Either (a) the target Postgres isn't running, or (b) `DATABASE_URL` points at the wrong port/host. Run `powershell -File scripts/db/verify.ps1` first to isolate which DB is unreachable, then check the env file the failing command was using.

### Old Supabase credentials surfaced in `.env.supabase.backup`
This file preserves the **previous** `.env.local` so `pg_dump` can read it later. It is gitignored. After Supabase migration completes successfully, **rotate the password in the Supabase dashboard** and delete the file: `Remove-Item .env.supabase.backup`.

---

## Architecture Decisions Log

| # | Decision | Reason |
|---|---|---|
| 1 | Two separate Postgres instances (ports 5432 + 5433) | Prevent accidental prod writes during dev; clear visual separation |
| 2 | PROD mirror via Docker, DEV via native Postgres | Native install is faster for frequent dev resets; Docker provides clean port isolation for prod mirror |
| 3 | No Supabase Auth/RLS — tenant isolation via `requireUserId()` | Matches existing codebase; simpler local setup with no OAuth provider emulation needed |
| 4 | `synchronous_commit = off` on DEV only | ~3× faster writes in dev; safe since dev data is disposable |
| 5 | `dotenv-cli` for all Prisma commands | Clean environment switching without modifying `.env` file; explicit and auditable |
| 6 | Single `db.ts` Prisma singleton | Prevents connection pool exhaustion in Next.js dev (hot reload creates many module instances) |
| 7 | `.env.test` committed (no `.local` suffix) | CI needs it; it contains no real secrets — only localhost test credentials |
| 8 | Bootstrap kit lives in `plos-app/scripts/db/` + `docker-compose.prod-db.yml` (2026-06-08) | Replaces the manual Steps 0–7 procedure with idempotent, repeatable scripts; `verify.ps1` is the canonical "are we healthy?" check |
| 9 | Scripts target Windows PowerShell 5.1 (`powershell -File`), not `pwsh` | Windows Home doesn't ship PowerShell 7+; using `RNGCryptoServiceProvider` instead of `RandomNumberGenerator::GetBytes` for secret generation keeps it 5.1-compatible |
| 10 | When Docker Desktop engine hangs, the fix is `wsl --unregister docker-desktop{,-data}` + cache wipe + relaunch (or full reinstall) | Field-validated 2026-06-08 on a Windows Home install where the engine spun indefinitely; the underlying issue was that the WSL distros never bootstrapped |

---

## Agent Rules

- Never generate a `DATABASE_URL` pointing to a non-localhost host.
- Never run `db:prod:reset` — PROD data is never wiped. Only DEV and TEST databases reset freely.
- When running any Prisma command, always prefix with `dotenv -e <correct-env-file> --` — never rely on ambient env.
- After every schema change, push to DEV first, verify, then push to PROD.
- After every agent session, run the audit checks in the "Ongoing Audit Checks" section.
- If the PROD Docker container is not running, start it before any PROD operations — never recreate it (data loss).
- `npm run db:dev:generate` must be run after every `db:push` that changes the schema — the Prisma client must stay in sync.
- The seed file is DEV-only — it always starts by deleting existing data. Never import the seed into PROD.
- Prefer the **Bootstrap Kit** (`scripts/db/*.ps1` + `bootstrap.sql` + `docker-compose.prod-db.yml`) over hand-rolled `psql`/`docker run` commands — the kit is the source of truth and survives `git pull` to any new machine.
- On Windows, always invoke kit scripts with `powershell -File scripts/db/<name>.ps1` (NOT `pwsh`) — kit is 5.1-compatible on purpose.
- Before debugging any "DB unreachable" symptom, run `powershell -File scripts/db/verify.ps1` first — it isolates which of the 3 DBs is failing.
- When Docker Desktop misbehaves, consult the **Troubleshooting** section before re-installing — wiping the WSL distros + cache resolves >80% of "engine never starts" hangs.
- Never delete `.env.supabase.backup` until the Supabase migration is end-to-end verified (`pg_dump` → `restore-local.ps1` → row-count match) AND the Supabase password has been rotated.