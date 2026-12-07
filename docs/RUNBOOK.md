# PLOS Runbook

Operational procedures for PLOS v2. Each section names the document it implements. Procedures for later phases are added by the task that introduces them (`docs/IMPLEMENTATION-PLAN.md`).

| Section | Status |
|---|---|
| 1. Development PC and test database | Current |
| 2. Stage environment and production branch (ADL #45) | Current |
| 3. Scheduler setup (Supabase `pg_cron`, ARCHITECTURE §16.4) | Added in Phase 12 |
| 4. Backups and restore drill (ARCHITECTURE §16.5, DATABASE §18) | Added in Phase 13 |
| 5. Domain cutover (PRD §13.1) | Added in Phase 14 |
| 6. Secret rotation (ARCHITECTURE §11.3) | Added in Phase 2 |

---

## 1. Development PC and test database
Implements AGENTS.md §2 and §14.3 and ADL #43 (PD3).

### 1.1 What runs where
| Activity | Development PC (corporate Windows) | CI (GitHub Actions) |
|---|---|---|
| Lint, format check, type check | ✔ | ✔ |
| Unit tests (pure logic, no database) | ✔ | ✔ |
| Build | ✔ | ✔ |
| Integration tests (Postgres) | ✘ | ✔ (Postgres service container, database `plos_test`) |
| E2E + accessibility tests | ✘ | ✔ |
| Migrations against shared databases | ✘ | ✔ (staging/production jobs, ARCHITECTURE §16) |

**Never** install Docker or a database service on the development PC, and never point a local `.env*` file at staging or production to "test quickly".

### 1.2 Development PC setup
1. Node.js 24 LTS and npm.
2. Clone with the personal account. The remote must be `https://wishvesh-ujawane@github.com/wishvesh-ujawane/PLOS.git`. Set the repo-level identity: `git config --local user.name "Wishvesh Ujawane"` and `git config --local user.email "wishvesh.ujawane@gmail.com"`. Never change the global git config (AGENTS.md §3.1).
3. Work on `stage` (AGENTS.md §3.2).
4. `cd plos-app` → `npm ci`.
5. Behind the corporate proxy, set `$env:NODE_USE_ENV_PROXY = "1"` in the session before commands that make Node network calls.
6. Copy `.env.example` to `.env.local` only if a command needs it. The placeholder database URL is never used for real data.

### 1.3 Reading CI database test results
- Every push to `stage` runs the full CI pipeline once Phase 1.7 is complete.
- When a change touches the database, the commit body says "database tests verified in CI" and names the workflow run.
- A failing CI database test blocks the owner's `stage` → `main` pull request.

---

## 2. Stage environment and production branch
Implements ADL #45 (owner decisions, 6 Dec 2026). **Owner-run.** Agents never change Vercel, Supabase, DNS or production settings.

| Environment | Git branch | Website | Database |
|---|---|---|---|
| Production | `main` (after step 2.1); `production-main` until then | `plos.cloud101.in` (later `life.wishveshujawane.in`) | Unchanged until go-live (Phase 14) |
| **Stage** (testing) | `stage` | Stable stage URL (step 2.4) | Supabase project `plos-stage` |
| Other branches | any | Throw-away preview URLs | **None**: no database variables |

### 2.1 Make `main` the production branch without changing production
`main` is behind `production-main`, so it must catch up **before** Vercel switches. Otherwise production would redeploy older code.
1. Confirm nothing is pending on `production-main`: `git fetch` and check that `origin/production-main` is the commit production runs (Vercel → Deployments → Production).
2. Fast-forward `main` to `production-main` (owner only): `git push origin origin/production-main:main`. This must be a fast-forward; if git refuses, stop and investigate. Never force.
3. Vercel → Project → **Settings → Environments → Production → Branch Tracking** (older UI: **Settings → Git → Production Branch**) → set to `main` → Save.
4. Check: Vercel redeploys production from `main` at the **same commit** that was live before. Open `plos.cloud101.in` and sign in. Nothing should have changed.
5. From now on, `production-main` is frozen. Releases reach production only through the owner's `stage` → `main` pull requests.

### 2.2 Create the Supabase stage project
1. Supabase → **New project**: name `plos-stage`, region **Mumbai (ap-south-1)**, strong database password stored only in your password manager.
2. **Turn off the Data API for the `public` schema** (Project Settings → Data API → remove `public` from exposed schemas, or disable the Data API). The app uses Prisma only; this stops Supabase's auto-generated REST API from exposing tables (DATABASE §14).
3. Project → **Connect** → **ORMs → Prisma**, and copy the two connection strings:
   - `DATABASE_URL` = **transaction pooler** (port `6543`) with `?pgbouncer=true&connection_limit=1` appended;
   - `DIRECT_URL` = **direct / session** connection (port `5432`).
   Keep them only in the password manager and Vercel. Never in a file in the repo or on the corporate PC.

### 2.3 Load the schema into the stage database
Since Phase 2.4 the schema comes only from the migrations in `plos-app/prisma/migrations` (`0001_baseline` + later ones), applied by the CI job **Migrate stage database** on every push to `stage`. No database connection from the corporate PC is needed.
1. **Only if the stage database already has tables** (e.g. loaded earlier with generated SQL): Supabase (`plos-stage`) → **SQL Editor** → run, after checking the project name in the header:
   `DROP SCHEMA public CASCADE; CREATE SCHEMA public; GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role; GRANT ALL ON SCHEMA public TO postgres;`
   Stage holds test data only (PRD D11); this deletes all of it.
2. Supabase → **Connect** → copy the **Session pooler** string (host `aws-0-ap-south-1.pooler.supabase.com`, port `5432`, user `postgres.<project-ref>`). The direct host is IPv6-only and GitHub runners can't reach it.
3. GitHub → repo **Settings → Secrets and variables → Actions → New repository secret**: name `DIRECT_URL_STAGING`, value = the Session pooler string with the database password filled in.
4. Push to `stage` (or Actions → latest CI run on `stage` → **Re-run all jobs**). The **Migrate stage database** job runs `prisma migrate deploy`; until the secret exists it only prints a skip message.
5. Check: Supabase → Table Editor → `_prisma_migrations` lists every migration folder, and no table shows the "RLS disabled" warning.

Never run `prisma db push`, `migrate reset` or `scripts/db/migrate-hosted.ps1` against stage or production.

### 2.4 Configure the stage website on Vercel
1. Vercel → Project → **Settings → Environment Variables**. For each variable below choose **Preview**, then **"Select a custom Preview branch" → `stage`**:

| Variable | Value |
|---|---|
| `DATABASE_URL`, `DIRECT_URL` | From step 2.2 (stage project) |
| `APP_URL`, `NEXT_PUBLIC_APP_URL` | The stage URL from step 2.4.3 (`https://…`, no trailing slash). Used in reset-email links and the CSRF check |
| `CRON_SECRET` | A **new** random value (e.g. `openssl rand -base64 32`). Never reuse production values |
| `RESEND_API_KEY`, `EMAIL_FROM` | Needed for password-reset emails on stage; without them the link is never sent |
| AI provider variables | Only when an AI feature needs testing; Portkey values from Phase 10 |

Since Phase 3 the stage site no longer uses `NEXTAUTH_URL`, `NEXTAUTH_SECRET`, `AUTH_TRUST_HOST` or `RESET_SECRET`; delete them from the stage Preview variables. The first visit to an empty stage database shows **Create account** (the single owner).

2. **Check the generic Preview variables** (Preview, all branches): they must **not** contain any production database URL or production secret. Remove any that do, so throw-away branch previews have no database.
3. **Stable stage URL.** Either:
   - **Built-in:** Vercel's branch URL `https://<project>-git-stage-<team>.vercel.app` (shown on any `stage` deployment) is stable across pushes; or
   - **Custom (recommended):** Settings → **Domains** → Add e.g. `stage.wishveshujawane.in` → set **Git Branch** = `stage` → add the CNAME record Vercel shows at your DNS provider.

   Use the chosen URL in `APP_URL` / `NEXT_PUBLIC_APP_URL`.
4. **Deployment Protection:** keep Vercel Authentication on for previews, so only you can open the stage site. Later phases that need machine access to stage (planner sync tests, cron calls) use Vercel's *Protection Bypass for Automation* secret; it's added when needed.
5. Redeploy: push any commit to `stage` (or Vercel → Deployments → latest `stage` → Redeploy).

### 2.5 Verify
1. Open the stage URL; it serves the latest `stage` commit.
2. Create a test account on stage and add a test task.
3. Supabase `plos-stage` → Table Editor → the user and task rows exist there.
4. Production (`plos.cloud101.in`) shows none of that data and runs the same commit as before.
5. CI: the **Migrate stage database** job succeeded after the last push (§2.3). No production secret is ever added to GitHub until go-live.

### 2.6 Run scheduled jobs by hand (stage)
Stage has no scheduler (ARCHITECTURE §16.4). To run the due jobs (daily upkeep, hourly nudges), call the tick with the **stage** `CRON_SECRET`:

```powershell
$h = @{ Authorization = "Bearer $env:STAGE_CRON_SECRET" }  # add x-vercel-protection-bypass while Deployment Protection is on
Invoke-RestMethod -Method Post -Uri "https://<stage-url>/api/cron/tick" -Headers $h
```

- The reply is `202 { accepted: true }`; the jobs run after it. Supabase `plos-stage` → `job_runs` shows one row per run (`tick:…`, `upkeep:<date>`, `nudges:<user>:<date>T<hour>`).
- Calling it again in the same period does nothing new: each job runs once per key. A failed run is retried by the next calls (3 attempts at most).
