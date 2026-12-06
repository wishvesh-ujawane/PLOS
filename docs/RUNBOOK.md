# PLOS Runbook

Operational procedures for PLOS v2. Each section names the document it implements. Procedures for later phases are added by the task that introduces them (`docs/IMPLEMENTATION-PLAN.md`).

| Section | Status |
|---|---|
| 1. Development PC and test database | Current |
| 2. Scheduler setup (Supabase `pg_cron`, ARCHITECTURE §16.4) | Added in Phase 12 |
| 3. Backups and restore drill (ARCHITECTURE §16.5, DATABASE §18) | Added in Phase 13 |
| 4. Domain cutover (PRD §13.1) | Added in Phase 14 |
| 5. Secret rotation (ARCHITECTURE §11.3) | Added in Phase 2 |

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
