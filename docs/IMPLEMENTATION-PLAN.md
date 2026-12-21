# PLOS v2: Implementation Plan

| | |
|---|---|
| **Inputs** | PRD.md, DESIGN.md, ARCHITECTURE.md, DATABASE.md, API.md, AGENTS.md (all approved 6 Dec 2026) |
| **Approach** | Refactor `C:\PLOS` in place (D1). Foundations first. **One task = one group of commits on `stage`**, small enough to review and verify on its own; the owner opens the pull request from `stage` into `main` by hand. Every group leaves the app building, green and deployable |
| **No code here** | This plan names tasks, files and checks only |
| **Labels** | **[PD#]** = planning decision needing owner approval (§Decisions) |

---

## How to read this plan
- **Phases** run in order. Tasks inside a phase run in the listed order unless marked *(parallel)*.
- **"Files"** are the likely paths, following ARCHITECTURE §4 (`plos-app/src/...` shortened to `src/...`).
- **"Done when"** describes what must be true. AGENTS.md §14.4 checks (lint, type check, tests, build) and §16 (definition of done) always apply in addition.
- **Regression baseline:** v1 already has Playwright specs `e2e/m00-auth` … `m13-finance`. Each module's refactor task first runs its v1 spec to record current behaviour and defects (bug-fix pass, PRD §4), then replaces it with the v2 spec.

---

## Planning decisions needing approval

| ID | Decision | Why | Recommendation |
|---|---|---|---|
| **PD1** | **Migration strategy.** DATABASE §17.1 says "`0001_baseline` generated from the v2 schema". The v1 repo has only 3 incremental migrations, because its original tables were created with `db push`. So v1 can't be rebuilt from migrations, and swapping in the whole v2 schema at once would break every v1 module in one giant pull request | Small, independently verifiable steps | **Phase 2:** create `0001_baseline` = the *current* v1 schema squashed + RLS/REVOKE, on a fresh database (D11). **Each module task:** a migration that reshapes that module's tables to the DATABASE.md v2 design (drop + create is allowed; there's no data). **Phase 14:** a final "contract" migration removes leftover v1 tables. Update DATABASE §17.1 with this wording |
| **PD2** | **Build order vs PRD §15.1.** The PRD lists "Board + onboarding" (step 2) before "Do" modules (step 3), but the Board reads tasks, habits, focus, key dates and time blocks | Build foundations before features that depend on them | Do modules + Planning first, then the Board. Update PRD §15.1 order |
| **PD3** | **Test database without Docker** (AGENTS §2) | No Postgres or Docker on the corporate PC | **Resolved (6 Dec 2026): database-backed tests run only in CI** (GitHub Actions Postgres service). Locally: lint, type check, unit tests, build |
| **PD4** | **Production during the rebuild.** | Keeps real use safe while v2 is built | **Resolved (6 Dec 2026, ADL #45):** production (`plos.cloud101.in`, its current database) stays exactly as it is until go-live; agents never touch it. `main` becomes Vercel's production branch (owner switches it). `stage` is the testing environment: stable stage website + its own Supabase stage database (RUNBOOK §2). v2 goes live in Phase 14 on a new Supabase production project, with real data entering through onboarding |

**Owner inputs (resolved 6 Dec 2026):**
- **Branching:** all work is committed and pushed to `stage`, which was branched from `production-main` (it held `main` + module agents + the Finance module). The owner opens pull requests from `stage` into `main` by hand.
- **Uncommitted files:** the workspace file was kept, with its Notion token replaced by a prompted input. The Agent Builder line-ending change was discarded. The standalone Notion agent was moved out of the repo.
- **PD3:** CI-only database tests.

---

## Phase 0: Repository preparation and guardrails
**Goal:** the repo holds the v2 source-of-truth documents, the git setup is safe on the corporate machine, and the obsolete Docker setup is gone. No change to app behaviour.

| # | Task | Files / modules | Done when |
|---|---|---|---|
| 0.1 | **Git hygiene.** Owner confirms the `production-main` role and decides about the uncommitted `.github/agents/*` edits. Set the remote to `https://wishvesh-ujawane@github.com/wishvesh-ujawane/PLOS.git`; confirm the repo-level `user.email`/`user.name`; non-interactive fetch works | git config (local only) | `git remote get-url origin` shows the owner; `git config --local` shows the Gmail identity; `git fetch` succeeds without a prompt; `git status` is clean or the owner has decided |
| 0.2 | **Documents into the repo.** Add PRD, DESIGN, ARCHITECTURE, DATABASE, API and AGENTS at the repo root. Mark `docs/DEPLOYMENT.md`, `docs/session-templates.md` and `MOBILE-APP-PLAN.md` as superseded where they conflict. Add ADL entries #40+ recording D1–D14, AD1–AD4 and PD1–PD4 | `/*.md`, `docs/AGENT-ARCHITECT.md`, `docs/*.md` | Docs pull request merged; the ADL lists every resolved decision |
| 0.3 | **Agent files aligned.** Add an override header to every `.github/agents/*.agent.md` saying AGENTS.md and the root documents win and listing the obsolete instructions; mark `LocalDBAgent` retired (no local database under PD3); the standalone Notion agent is removed from the repo | `.github/agents/*` | Every agent file carries the override; no agent file can be followed to use Docker, NextAuth, Server Actions or `db push` |
| 0.4 | **Remove Docker artefacts.** Delete `docker-compose.prod-db.yml`; rewrite the Docker parts of `scripts/*.ps1` or delete those scripts; README setup without Docker | `plos-app/docker-compose.prod-db.yml`, `plos-app/scripts/*`, `README.md` | No Docker references are left (`grep -i docker` → only CI service containers, added later) |
| 0.5 | **Test database documented (PD3).** `docs/RUNBOOK.md` → "Test database": no local database; DB tests run in CI; never point `.env*` at staging/production. `.env.example` comments updated (no Docker, no local prod mirror) | `docs/RUNBOOK.md`, `.env.example` | Runbook and env example match PD3 |
| 0.6 | **v1 defect inventory.** Static audit now (code reading); E2E baseline of the m00–m13 specs once CI has Postgres (Phase 1.6/1.7). Defects recorded as GitHub issues labelled `module:<name>`, `v1-bug` (Planning is known to be broken, D6) | GitHub issues only | Static findings recorded; E2E baseline added once CI is ready |
| 0.7 | **Stage environment (owner, ADL #45).** Supabase `plos-stage` project; Vercel Preview env vars scoped to the `stage` branch; stable stage domain; switch Vercel's production branch to `main` | Vercel + Supabase dashboards; `docs/RUNBOOK.md` §2 | The stage website opens on its stable URL and uses only the stage database; production is unchanged |

**Dependencies:** none. **Database/API changes:** none. **Tests:** none new; 0.6 records the baseline.
**Phase done when:** documents merged, git verified, Docker removed, local databases work, defect issues exist.

---

## Owner backlog (manual configuration, do when convenient)
These need the owner's accounts or dashboards. Agents continue with the phases meanwhile; items are marked done here when completed.

| # | Item | Where | Blocks |
|---|---|---|---|
| B1 | ✅ **Done 8 Dec 2026.** The plain-text Notion token was removed from the old workspace backup; none is in the repo or its history. Revoke it in Notion if the integration is still in use | Notion | — |
| B2 | ✅ **Done 8 Dec 2026.** Vercel's production branch is `main`; `main` fast-forwarded to `production-main` (`7d452eb`). Production builds are skipped (Ignored Build Step) until go-live, so the live site keeps its last build. Don't merge `stage` into `main` before Phase 14 | Git, Vercel | Production releases from `main` |
| B3 | ✅ **Done 8 Dec 2026.** Create the Supabase `plos-stage` project, load the schema, add branch-scoped Preview env vars and the stable stage URL (RUNBOOK §2.2–2.5). Stage URL: `https://plos-stage.vercel.app`; since 20 Dec 2026 `https://plosapp-stage.vercel.app` (new Vercel account, ADL #57) | Supabase, Vercel, DNS | Stage website; Phase 2.4 stage reset |
| B4 | ✅ **Done 8 Dec 2026.** Preview env vars apply to `stage` only | Vercel | Safe branch previews |
| B5 | Create GitHub issues for the v1 defects found in task 0.6 (static list in the session report) | GitHub | — |
| B6 | ✅ **Done 8 Dec 2026.** Add the GitHub Actions secret `DIRECT_URL_STAGING` (stage direct URL) | GitHub | Stage migrations from CI (Phase 2) |
| B7 | ✅ **Done 8 Dec 2026.** PD1 (migration approach) and PD2 (build order) approved | — | — |
| B8 | ✅ **Done 8 Dec 2026.** Supabase Data API is off on `plos-stage` (the app reaches the database only through Prisma) | Supabase | — |
| B9 | *Optional.* Turn on picture uploads on stage: private bucket `plos-private` and the three Storage settings in Vercel (RUNBOOK §2.7) | Supabase, Vercel | Vision pictures on stage (emoji visions work without it) |
| B10 | ✅ **Done 8 Dec 2026.** Production used Neon; its Vercel production env vars have been removed. A new production database is set up at go-live (Phase 14) | Vercel | — |

---

## Phase 1: Platform upgrade (D2)
**Goal:** v1 runs on the target stack with the v1 features unchanged. Each step is its own pull request and keeps the m00–m13 baseline no worse.

| # | Task | Files / modules | Done when |
|---|---|---|---|
| 1.1 | **Tooling base.** Node 24 (`.nvmrc`, `engines`); TypeScript strict flags (ARCHITECTURE §2, AGENTS §9) with errors fixed or listed; ESLint 9 flat config + Prettier; `server-only` marker package | `package.json`, `tsconfig.json`, `eslint.config.mjs`, `.prettierrc*` | Lint, type check and build pass on Node 24 |
| 1.2 | **Next.js 14 → 16 and React 18 → 19.** Run the official codemods; `middleware.ts` → `proxy.ts` (same behaviour for now); async request APIs | `src/proxy.ts`, `src/app/**`, `next.config.*` | Build passes; v1 E2E baseline is no worse |
| 1.3 | **Tailwind 3 → 4 + DESIGN tokens.** Move the config into CSS; define every DESIGN §3–§6 token (light + dark) and the motion tokens (§11.2); the v1 generic dark theme removed | `src/app/globals.css`, `tailwind` config removed/minimal, `postcss.config.*` | Every page renders using the tokens; contrast pairs from DESIGN §3.1 verified; light/dark follow the system |
| 1.4 | **Prisma 6 → 7: moved to task 3.7.** `@auth/prisma-adapter` (used by NextAuth) supports Prisma ≤ 6, so the upgrade happens right after NextAuth is removed | — | See 3.7 |
| 1.5 | **Dependency clean-up** (ARCHITECTURE §2.4). Remove `canvas-confetti`, `@vercel/analytics`, `nodemailer`, `zustand` (→ React state/context), `lru-cache`, `gray-matter` (personas → TS constants), `slugify` (→ helper). Add the Radix packages, `@date-fns/tz` | `package.json`, affected components, `src/lib/ai/personas.ts` | The removed packages are gone from `package.json`/lockfile; behaviour unchanged |
| 1.6 | **Test tooling.** Vitest (unit + integration projects); Playwright projects for desktop Chromium + Pixel 7; `@axe-core/playwright`; test database reset helper; factories folder; `AI_PROVIDER=fake` hook point | `vitest.config.ts`, `playwright.config.ts`, `tests/**` | `npm run test` and `npm run test:e2e` run locally against `plos_test` |
| 1.7 | **CI rebuild** (ARCHITECTURE §16.1). Node 24; lint → type check → format check → unit → integration (Postgres service container on the GitHub runner) → build → E2E + axe; required checks on `main` | `.github/workflows/ci.yml` | A pull request shows all checks; merge is blocked on failure |

**Dependencies:** Phase 0. **Database/API changes:** none (same v1 schema). **Tests:** v1 E2E baseline per step; tooling smoke tests.
**Phase done when:** the stack matches ARCHITECTURE §2, CI is green with the full pipeline, and the v1 features behave as before (or as documented in the defect issues).

**Phase 1 outcome notes (7 Dec 2026):**
- **Stack:** Node 24, Next.js 16.5 (Turbopack), React 19.3, Tailwind 4.3, ESLint 9 flat config, Prettier (100-column), TypeScript 5.9 (TypeScript 7 isn't supported by `eslint-config-next` yet), Vitest 5, Playwright + axe. npm 11 install scripts are allowed only for the packages listed in `package.json` → `allowScripts`.
- **Tokens:** DESIGN §3 tokens live in `globals.css`. v1 shadcn class names resolve to DESIGN values until Phase 4 (`primary` = DESIGN accent; v1 `accent` = hover surface). The theme follows the system; `data-theme` overrides it. The Inter web font was dropped for the system font stack (DD2).
- **Strict TypeScript:** `noImplicitOverride` is on. `noUncheckedIndexedAccess` (63 errors) and `exactOptionalPropertyTypes` (54 errors) are **listed, not yet on**: each module's bug-fix pass fixes its share, and the flags are turned on once the count reaches zero (by Phase 14).
- **React Compiler lint rules** (`set-state-in-effect`, `purity`, `static-components`) are **warnings** for v1 components (31 findings). Each module's rebuild must leave zero warnings; they return to errors by Phase 14.
- **E2E in CI** is informational (v1 defect baseline) until each module's v2 spec replaces its v1 spec. *(10 Dec 2026: every spec is v2, so the E2E job is now blocking.)*
- **Prisma 7** moved to task 3.7.

---

## Phase 2: Shared foundations and fresh database baseline
**Goal:** the cross-cutting libraries and the database guardrails every later task relies on.

| # | Task | Files / modules | Done when |
|---|---|---|---|
| 2.1 | **`lib/env`** with a Zod-validated server schema (ARCHITECTURE §11.2, API §12) and client exports for the two `NEXT_PUBLIC_*` values; v1 env names that are no longer used removed | `src/lib/env.ts`, `.env.example` | The app refuses to start with a missing required variable; `process.env` is used nowhere else (lint rule) |
| 2.2 | **`lib/errors`, `lib/logger`, `lib/http`** (route wrapper: auth-mode declaration, origin check, Zod parsing, envelope, `X-Request-Id`, `no-store`, error mapping per API §5) | `src/lib/errors.ts`, `logger.ts`, `http.ts` | Unit tests: error mapping table, redaction (no body/amount/email in output), envelope shapes |
| 2.3 | **`lib/dates`, `lib/money`, `lib/ids`** (IST calendar maths, en-IN formatting and compact lakh/crore form, Decimal ↔ string) | `src/lib/dates.ts`, `money.ts`, `ids.ts` | Unit tests incl. edge cases: midnight IST, month ends, 29 Feb, ₹1,85,000 formatting |
| 2.4 | **Fresh baseline migration (PD1).** Archive the v1 migrations; `0001_baseline` = the current schema squashed + RLS on every table + `REVOKE` for `anon`/`authenticated` + default privileges; reset the CI test database and the Supabase **stage** database (D11). Production is **not** touched (PD4) | `prisma/migrations/0001_baseline/*` | `prisma migrate deploy` works on an empty database; the database matches the schema |
| 2.5 | **Schema guard checks in CI** (DATABASE §17.1): migrate status clean; RLS enabled + no `anon`/`authenticated` grants; every user-owned table has `user_id` + index; no drift | `tests/integration/schema-guards.test.ts`, CI | CI fails if a table without RLS is added (verified with a temporary failing case) |
| 2.6 | **Rate limits + repeat-safe requests:** `rate_limits` and `idempotency_keys` tables; wrapper support (API §3.6, §11) | Migration, `src/server/auth/rate-limit.ts`, `src/lib/http.ts` | Integration tests: a limit is hit → 429 + `Retry-After`; the same key returns the stored response; a different body → 409 |
| 2.7 | **Route auth sweep test:** lists every route handler and checks no session → 401 (except Public), non-GET with a foreign Origin → 403 | `tests/unit/auth-sweep.test.ts` | The sweep runs in CI and covers new routes automatically |

**Dependencies:** Phase 1. **Database changes:** baseline, `rate_limits`, `idempotency_keys`. **API changes:** none visible.
**Phase done when:** every later handler can be written as "wrapper + service" and the schema guards protect every later migration.

**Phase 2 outcome notes (7 Dec 2026):**
- **Wrapper:** `defineRoute` in `src/lib/http.ts` (auth `session`/`cron`/`public`, origin check, Zod params/query/body, envelope, `X-Request-Id`, `no-store`, rate limits, `Idempotency-Key`). v1 routes keep `withApi`/`requireUserId` until their module pass; `toErrorEnvelope` also maps the v1 `HttpError`.
- **CSRF:** `src/proxy.ts` now also runs on `/api/*` and returns `403` for non-GET requests whose `Origin` isn't the app (exempt: `/api/cron/`, `/api/ext/`). The shared check lives in `src/lib/origin.ts`.
- **Migrations:** v1 migrations archived in `prisma/migrations-v1-archive`. `0001_baseline` + `202612071139_platform_rate_limits_idempotency`. CI applies them with `prisma migrate deploy`, checks status and drift, and emulates Supabase's `anon`/`authenticated` default grants so the REVOKEs are tested. The **Migrate stage database** job runs once `DIRECT_URL_STAGING` exists (B6). `scripts/db/migrate-hosted.ps1` is frozen (status only).
- **Verification without Docker:** migrations, status, drift and the integration suite were also run locally against a throw-away in-process PGlite server (outside the repo); the schema guards failed on a temporary table without RLS and a temporary `anon` grant, then passed after cleanup.
- **Auth sweep** runs in the **unit** project (no database needed: `auth()` is mocked and database access before auth fails the test): `tests/unit/auth-sweep.test.ts`. Public allow-list: v1 auth routes, `dev/*` and `ping` until Phase 3.
- **Display helpers:** `src/lib/dates.ts` and `src/lib/money.ts` (client-safe). `todayIsoIst`/`addDaysIso` in `utils.ts` now delegate to `dates.ts`; module passes switch callers over.

---

## Phase 3: Authentication and account (AD3)
**Goal:** the in-house session auth replaces NextAuth and passes the full ARCHITECTURE §7.5 checklist before any other module changes.

| # | Task | Files / modules | Done when |
|---|---|---|---|
| 3.1 | **Schema:** `users` reshaped (DATABASE §5.1), `sessions` (hash), `password_reset_tokens`; NextAuth `Account`/`VerificationToken` dropped | Migration, `prisma/schema.prisma` | Schema guards pass |
| 3.2 | **Session module:** create/validate/renew/delete, cookie flags, `requireUser()`; `proxy.ts` cookie-presence redirect + security headers (ARCHITECTURE §7.4) | `src/server/auth/session.ts`, `require.ts`, `src/proxy.ts`, `next.config.*` | Checklist #4, 7–10, 15, 18 pass |
| 3.3 | **Endpoints** `sign-up` (only when there are 0 users; serialisable transaction), `sign-in` (generic errors, dummy bcrypt comparison, rate limits), `sign-out`, `forgot`, `reset` (Resend email, single-use hashed token, all sessions deleted), `POST /api/me/password` | `src/app/api/auth/*`, `src/server/auth/*`, `src/server/notifications/email.ts` (minimal) | Checklist #1–3, 5, 6, 11–14, 20 pass |
| 3.4 | **Remove NextAuth and dev routes:** delete `next-auth`, `@auth/prisma-adapter`, `/api/dev/*`, `auth.config.ts` and the NextAuth cookie helpers; `(app)/layout.tsx` uses `requireUser()` | `src/lib/auth*.ts` removed, `src/app/(app)/layout.tsx`, `package.json` | `grep next-auth` → nothing; build passes |
| 3.5 | **Login/forgot/reset pages** rebuilt with DESIGN components (auth card, field errors, reason banner, paste allowed, autocomplete) | `src/app/(auth)/*`, `src/features/auth/*` | Checklist #19; axe clean; v1 `m00-auth.spec` replaced by the v2 spec |
| 3.6 | **`/api/me` GET/PATCH** (settings fields from DATABASE §5.1) + `/api/status` | `src/app/api/me/*`, `src/app/api/status/*`, `src/server/user/*` | Integration tests; `/api/status` returns no personal or config data |
| 3.7 | **Prisma 6 → 7** (moved from 1.4): `pg` driver adapter, `prisma.config.ts` datasource, client stored on a global, transaction-mode pool settings (ARCHITECTURE §6.1); update `allowScripts` for the new versions | `prisma/*`, `src/lib/db.ts`, `package.json` | Build, unit and CI integration tests pass on Prisma 7 |

**Dependencies:** Phase 2. **Tests:** **all 20 cases in ARCHITECTURE §7.5** (integration + E2E) + the auth sweep.
**Phase done when:** the §7.5 checklist is fully green, NextAuth is gone, and a security review of the auth module is recorded (AGENTS §11).

**Phase 3 outcome notes (7 Dec 2026; tasks 3.1–3.6, then 3.7 in its own commit):**
- **Schema:** migration `202612071200_auth_identity` renames `User` → `users` in place (v1 foreign keys and stage rows survive), drops `name`/`image`/`emailVerified` and the NextAuth tables, adds the v2 settings columns with their CHECKs, `sessions` and `password_reset_tokens` (RLS on). v1 `work_mode` stays until Phase 7.
- **Sign-up lock:** a transaction-level Postgres advisory lock plus a recount (DATABASE §5.1 updated); concurrent sign-ups run one after another.
- **Removed:** `next-auth`, `@auth/prisma-adapter`, `/api/dev/*`, `/api/user/me` (→ `/api/me`), v1 `register`/`forgot-password`/`reset-password`, `scripts/auth/admin-reset.ps1`, `NEXTAUTH_*`, `AUTH_TRUST_HOST`, `RESET_SECRET`. v1 routes keep `requireUserId()`, now backed by the session module.
- **Browser:** per-request CSP nonce in `proxy.ts`; the root layout reads headers, so every page renders per request. Auth pages are in `src/features/auth/`.
- **E2E:** the global setup creates one session in the test database and saves it as `storageState`, so specs don't sign in per test (and don't hit the sign-in limits). `m00-auth.spec.ts` is the v2 spec (#2, #4, #7, #9, #19, #20).
- **Verification:** 198 unit tests (including the route sweep) and 42 integration tests covering every database case of the §7.5 checklist, run locally against the throw-away PGlite server; production build smoke-tested in a browser (sign-up with a weak then a valid password, v1 pages and APIs, sign-out, expired-session redirect, return to `callbackUrl`, all 13 scripts carrying the nonce).
- **Security review (AGENTS §11), 7 Dec 2026.** Findings, all fixed before commit:

| # | Severity | Finding | Fix |
|---|---|---|---|
| 1 | Medium | Open redirect: `callbackUrl=/.//evil.com` normalised to `//evil.com` | `safeRedirectPath` re-checks the normalised path; payloads added to `redirect.test.ts` |
| 2 | Medium | Concurrent sign-in guesses passed a read-only failure check | Attempt counted atomically before bcrypt, released on success; concurrency integration test |
| 3 | Low | `/api/auth/forgot` was slower for the owner's email | Lookup, token and email run after the response (`after()`) |
| – | Hardening | Reset link built from the Host header when `APP_URL` is unset | Production requires `APP_URL`; otherwise nothing is sent and an error is logged |
| – | Hardening | First unknown-email sign-in ran bcrypt twice | Dummy hash computed at module load |

  Checked and sound: token generation and hashing, cookie flags, session renewal/expiry, single-owner sign-up, reset-token claim, CSRF on every non-GET API request, CSP, log redaction. Note: IP-based limits trust `x-real-ip`/`x-forwarded-for`, which is safe only behind Vercel.
- **Task 3.7, Prisma 7.10.1:**
  - The generator is now `prisma-client`. It writes to `src/generated/prisma`, which isn't committed; Vercel's `postinstall` and CI run `prisma generate`. Imports use `@/generated/prisma/client`.
  - Every client comes from `src/lib/prisma-client.ts`: the `pg` adapter, a pool of `connection_limit` connections (default 3) and a 5 s connect timeout.
  - `pgbouncer`/`connection_limit` are stripped before the URL reaches `pg`. `sslmode=require` keeps Prisma 6's meaning: encrypted, certificate not checked.
  - Hardening option: set `sslmode=verify-full` plus `NODE_EXTRA_CA_CERTS` pointing to Supabase's CA to also check the certificate.
  - URLs moved to `prisma.config.ts`; migrations use `DIRECT_URL`.
  - CLI changes: drift check uses `--from-config-datasource --to-schema`; `migrate reset` takes only `--force`.
  - Verified: migrations, status, drift, 42 integration tests and a production-build smoke test (sign-up, Decimal money, tasks) on PGlite.
  - Prisma 7 is still ESM-first, but the generated client works without `"type": "module"` in `package.json`; no change made there.

---

## Phase 4: App shell and design-system components
**Goal:** every shared component and layout from DESIGN §7–§8, so module screens are just assembly.

| # | Task | Files / modules | Done when |
|---|---|---|---|
| 4.1 | **Primitives:** Button, Card (alert/focus/pillar variants), Badge/Chip (count, status, pillar, AI, filter), Notice/Banner, Skeleton, EmptyState, ErrorState, Progress (bar + target marker + score scale), Stat/Money value | `src/components/ui/*` | A dev-only `/_design` page (not linked; 404 in production) shows every variant in both themes; axe clean |
| 4.2 | **Overlays with Radix:** Dialog, Sheet (mobile), Side panel, Menu, Popover, Tooltip, Tabs, Toast (sonner, DESIGN §8.14 rules) | `src/components/ui/*` | Focus trapping, Esc and focus return verified in E2E on the design page |
| 4.3 | **Lists and forms:** ListRow, TaskRow, ActionItem, form field anatomy, Money input, number+unit, score control, mood/energy control, file drop, segmented control, Stepper, DayNavigator, Checklist | `src/components/ui/*` | Keyboard and screen-reader names per DESIGN §13 |
| 4.4 | **Charts:** in-house SVG line, bar, stacked bar, sparkline + text summary + "Show as table" | `src/components/ui/charts/*` | Accessible names; reduced-motion respected |
| 4.5 | **App shell:** sidebar (groups per DESIGN §7.1 incl. Planning), top bar, mobile tab bar with the Capture centre item, More sheet, command palette (cmdk), keyboard shortcuts (with a switch-off setting), page banners (offline / session / AI paused / stale) | `src/components/layout/*`, `src/app/(app)/layout.tsx` | Navigation E2E at desktop and Pixel 7; safe-area handling; banner priority |
| 4.6 | **Client data conventions:** TanStack Query provider and defaults (API §13.3 retry policy), query-key conventions, instant-update helper with rollback, error boundary per page region, `Idempotency-Key` helper | `src/lib/query.ts`, `src/components/layout/RegionBoundary.tsx` | Unit-tested helpers; a demo region shows loading/empty/error |

**Dependencies:** Phase 1.3 (tokens), Phase 3 (layout uses the session). Can run *(parallel)* with Phase 5 after 4.5. **Database/API changes:** none. **Tests:** E2E + axe on the design page and the shell (desktop and Pixel 7, both themes); unit tests for the 4.6 helpers.
**Phase done when:** DESIGN §8 components exist with all their states, the shell matches DESIGN §7 and §12, and axe is clean on the shell and the design page.

**Phase 4 outcome notes (7 Dec 2026; commits 4a, 4b, 4c):**
- **Tokens:** DESIGN `accent` now means the teal brand colour. v1 hover classes moved to `surface-sunken`. Added breakpoints `tablet`/`desktop`/`wide`, the type scale (`text-display` … `text-eyebrow`), motion easings and `tabular`. The other v1 names (`primary`, `muted`, `plos-*`) stay as aliases until each module rebuild.
- **Components** live in `src/components/ui/*`; charts are in-house SVG (`ui/charts`). The v1 `Button`/`Card`/`Badge`/`Dialog`/`Input`/`Select` names keep working with DESIGN styling.
- **Dialogs:**
  - Radix returns focus only to its own trigger, so `useReturnFocus` remembers the opener.
  - Dialogs become bottom sheets on mobile.
  - The `/_design` page is shown only when `NODE_ENV !== "production"` or `ENABLE_DESIGN_PAGE=1` (set in CI E2E).
- **Shell decisions (DESIGN §7):**
  - Destinations without a page yet (pillar pages, Inbox, Businesses, Approvals) are **hidden** until their phase.
  - Board points to `/dashboard` until Phase 8.
  - Goals and Ideas stay in "Do" as **interim** items until Inbox and pillar pages replace them.
  - Backlog is out of navigation (D7).
  - The top-bar title is plain text, not an h1, until each page is rebuilt (pages keep their own h1).
  - The work-mode switch left the top bar; Planning and the dashboard still have it.
- **Capture** creates a title-only task (shown in Tasks → Inbox) until the Inbox module ships (Phase 6), and sends an `Idempotency-Key`.
- **Command palette:** Go to · Create · Help. Searching items (tasks, people, …) arrives with the search API (Phase 5).
- **Shortcuts:** the on/off switch is a device setting (localStorage) in Settings → Keyboard.
- **Banners and theme:**
  - An ended session shows the Session banner rather than redirecting, so unsaved input survives (API §13.3).
  - The owner's theme (`users.theme`) is set on `<html>` by the server. Settings UI for it comes in Phase 13.
- **Client data:** `src/lib/query.ts` (`apiFetch` handles v2 envelope and v1 JSON, `ApiError`, retry policy, `instantUpdate` rollback, `newIdempotencyKey`) and `RegionBoundary`/`QueryRegion` (skeleton after 150 ms, kept ≥300 ms).
- **Verified locally** (PGlite + production build, with your consent to `migrate reset` on that throw-away database):
  - 44 v2 E2E tests pass: design page, shell and auth, desktop and Pixel 7.
  - axe is clean on the full shell page.
  - 223 unit tests pass.

---

## Phase 5: Core model and platform services
**Goal:** the cross-module data that everything else references: pillars, AI action log, people and key dates, tokens, nudges, jobs.

| # | Task | Files / modules | Done when |
|---|---|---|---|
| 5.1 | **Pillars:** table (DATABASE §6.1) + creation at sign-up (the 8 defaults; the same service is used by the seed); `GET /api/pillars`, `PATCH /api/pillars/:id`, `POST /api/pillars/reorder` | Migration, `src/server/pillars/*`, `src/app/api/pillars/*` | Sign-up creates exactly 8 pillars; integration tests incl. another user's id → 404 |
| 5.2 | **AI action log and approvals core (no AI yet):** `ai_actions` table; action registry skeleton; risk-tier function; generic approve/reject/undo/bulk service; `GET /api/approvals`, `/api/ai-actions/:id` (+ approve, reject, undo, bulk); Approvals page + Board-ready approvals component | Migration, `src/server/ai/actions/*`, `src/server/approvals/*`, `src/app/api/{approvals,ai-actions}/*`, `src/app/(app)/approvals` | Unit tests for tier rules (PRD §8.4 table); integration tests for approve (re-validates, re-checks ownership), undo window, expiry |
| 5.3 | **Nudges framework:** `nudges` table (text `kind`, dedupe key, partial unique index); detector registry; v1 detectors ported (stale goal, broken streak, overdue tasks, empty plan); dismiss/act endpoints used by the Board later | Migration, `src/server/nudges/*` | Unit tests per detector; repeating a run produces no duplicate nudges |
| 5.4 | **Jobs framework (AD1):** `job_runs` table; `POST /api/cron/tick` (secret, 202, `after()`); job registry with "due" checks per user in IST; claiming a run by unique key; retry ≤3; daily upkeep job (retention rules from DATABASE §16 for the tables that exist so far) | Migration, `src/server/jobs/*`, `src/app/api/cron/tick` | Integration tests: wrong secret → 401; two ticks don't run a job twice; upkeep purges expired sessions and idempotency keys |
| 5.5 | **People, contacts, key dates:** tables + API (API §7.14) + Relations page (DESIGN §14.8) + key-date reminder detector | Migration, `src/server/relations/*`, `src/app/api/{people,contacts,key-dates}/*`, `src/app/(app)/relations` | Yearly next-occurrence incl. 29 Feb; out-of-touch detector; E2E: add a person + key date + log a contact |
| 5.6 | **Personal access tokens:** `api_tokens` table + `requireToken(scope)` + `/api/tokens` (create shows the secret once, list, revoke) + Settings → Connections | Migration, `src/server/auth/tokens.ts`, `src/app/api/tokens/*`, `src/app/(app)/settings/connections` | Integration tests: HMAC check, scope, revoked, origin mismatch; the secret never appears in a response after creation or in logs |

**Dependencies:** Phases 2–4. **Database changes:** `pillars`, `ai_actions`, `nudges`, `job_runs`, `people`, `contact_logs`, `key_dates`, `api_tokens`. **API changes:** as listed (API §7.3 pillars, §7.14, §7.16, §7.17 tokens, §9 tick).
**Phase done when:** these tables exist with RLS, their endpoints match API.md, and the tick runs locally when triggered by hand.

**Phase 5 outcome notes (7 Dec 2026; commits 5a, 5b, 5.3, 5.4, 5.5):**
- **Partial indexes** are declared in `schema.prisma` with Prisma's `partialIndexes` preview feature (not raw SQL), so the CI drift check covers them. CHECKs stay raw SQL. An array default (`key_dates.lead_days`) is written as `dbgenerated(...)` in the exact text Postgres stores, otherwise drift reports it.
- **Approvals (5.2):** only `task.create` is registered so far; each module adds its action types. Approving re-validates the payload, re-checks ownership and re-assesses the tier. Approvals is now in navigation with a count badge.
- **Nudges (5.3, 5.5):**
  - Detectors: stale goal, broken streak (from 6 PM IST), overdue tasks, empty plan, key date (one nudge per reminder stage, default 14/7/1 days) and out of touch (weekly while overdue).
  - The runner refreshes an open key, never recreates a dismissed or acted-on key, expires open nudges whose condition has gone, and isolates a failing detector.
  - New endpoints `GET /api/nudges` and `POST /api/nudges/:id/dismiss|act` (API §7.3). The v1 `/api/ai/nudges/*`, its client-side "generate" call and the AI re-wording were removed; AI wording returns with Phase 10. The morning brief becomes a job in Phase 10.
- **Jobs (5.4):**
  - `POST /api/cron/tick` replaces v1 `/api/cron/nudges` and the Windows `scripts/cron/*`.
  - Jobs so far: `upkeep` (daily from 3 AM IST: DATABASE §16 retention for the tables that exist) and `nudges` (hourly per user).
  - A failed run, or one stuck RUNNING for more than 10 min, is retried by later ticks while its key is still due (3 attempts at most).
  - Stage has no scheduler: trigger the tick by hand (RUNBOOK §2.6).
- **Relations (5.5):**
  - `/relations` (upcoming 30 days, people, Log contact) and `/relations/[id]` (key dates, notes, contact history).
  - Deleting a person deletes their contact history and unlinks their key dates.
  - A contact can't be logged in the future. `GET /api/people?archived=true` lists archived people.
- **E2E fixes:** v1 specs m05/m12 relied on behaviour changed in Phase 3 (the shared `request` fixture now carries the session; emails must be lower-case) and were corrected. The full suite is green.
- **Verified locally** (PGlite + production build):
  - 292 unit, 90 integration and 107 E2E tests pass (20 skipped by layout).
  - No schema drift.

---

## Phase 6: "Do" modules (refactor and bug-fix pass, one module per pull request)
**Goal:** the everyday modules match v2 (pillars, AI provenance, DESIGN states) with their v1 defects fixed.

Each task follows the same steps:
1. Run the v1 spec and open defect issues.
2. Migration to reshape the tables (PD1).
3. Repository and service.
4. Route handlers per API.md.
5. `features/<module>` UI with DESIGN components and states.
6. Replace the v1 E2E spec.

| # | Task | Database changes | API (API.md) | Key tests | Done when |
|---|---|---|---|---|---|
| 6.1 | **Tasks + subtasks + ranking feedback** | `tasks` (pillar, planned_for, completed_at, repeat, source, ai_action_id, undo_until), `subtasks`, `ranking_feedback` | §7.5 | Views (TODAY/WEEK/OVERDUE/INBOX/ALL/DONE) via indexes; completing a repeating task creates the next one; AI badge + undo through `ai_actions`; cursor pagination | `m02` replaced; defect issues closed |
| 6.2 | **Projects** | `projects` (stage replaces status, business_id nullable, added in 9.x) | §7.6 | "Focus now" count nudge; stage mapping | `m03` replaced |
| 6.3 | **Habits + logs** | `habits` (ritual_type, pillar), `habit_logs` (row = done) | §7.6 | Streaks, work-mode filter | `m04` replaced |
| 6.4 | **Inbox** (Ideas merged) | `inbox_items`; `ideas` dropped | §7.6 | Capture/park/convert to a task or project; capture from the shell (4.5) | `m10` replaced |
| 6.5 | **Daily entries + journal** | `daily_entries` (replaces `daily_plans`), `journals` | §7.7 | Autosave with `expectedUpdatedAt` → 409; recent-days strip; Tiptap JSON only | `m07` replaced |
| 6.6 | **Goals (manual measure first)** | `goals` (pillar + measure columns + CHECK) | §7.6 | Measure consistency CHECK; on-track status calculation; other measures added in 9.x/11.x | `m06` replaced |
| 6.7 | **Focus + visions + signed uploads** | `focuses` (one ACTIVE partial unique), `visions` | §7.4 | One active focus; signed upload (Storage mocked in tests); image deleted with its vision | New spec |
| 6.8 | **Learning** | `learning_items` (pillar, exam, voucher) | §7.14 | Voucher/exam alerts (detectors registered in 5.3) | `m09` replaced |

**Dependencies:** Phases 4–5. 6.1–6.8 can be done in any order after 6.1 *(parallel)*, but each is a separate pull request.
**Phase done when:** every Do module passes its v2 spec in both viewports and both themes, with ownership tests and no open `v1-bug` issues for these modules.

**Phase 6 outcome notes (8 Dec 2026; Phase 6 complete, commits 6.1–6.8):**
- **6.1 Tasks (8 Dec 2026):**
  - `tasks`, `subtasks` and `ranking_feedback` now match DATABASE §6.8, §6.9 and §9.7. `business_id` comes with Businesses (Phase 9).
  - The v1 `SubTask` table now only holds project checklist items, as the Prisma model `ProjectSubTask` (Windows can't hold `Subtask.ts` and `SubTask.ts` side by side). It is reshaped in 6.2.
  - View rules are in API §7.5:
    - Today now includes overdue tasks, so they stay visible.
    - "Add to Today" (`planned_for`) lapses the next day instead of going stale.
    - All lists open tasks.
  - AI-created tasks carry `source`, `ai_action_id` and `undo_until`. The row shows an AI badge with "Why this?" and "Undo" while the undo window is open.
  - The v1 chat tools now use the new columns; "complete task" goes through the tasks service, so repeats work from chat too.
  - **v1 defects fixed** (owner backlog B5 can skip these):
    - day boundaries used the server's time zone instead of IST;
    - the Today flag never reset;
    - another user's task returned 403 instead of 404;
    - no pagination;
    - due dates were sent as date-times and could shift by a day;
    - the dashboard's "done today" count was always 0.
  - Tests: unit (repeat dates, grouping), 15 integration tests (views, pagination, ownership, repeats incl. parallel completes, AI badge/undo, feedback), and a v2 E2E spec replacing `m02`.
- **6.2 Projects (8 Dec 2026):**
  - `projects` now matches DATABASE §6.7. `status` became `stage`: v1 Active became Focus now or Live, Paused became Parked, Archived and Abandoned became Archived.
  - The v1 project checklist (`SubTask`) was removed (DATABASE §19); milestones cover it. `color` was removed (DESIGN tokens).
  - The list is grouped by stage, Focus now first and highlighted, with Archived hidden behind "Show archived". Each row has a "Move to" menu, and the page shows a notice when Focus now isn't exactly one.
  - New `focus_count` nudge (PRD §8.6): weekly while Focus now isn't exactly one, and only if there are active projects.
  - The project page shows stage, milestones, notes and open tasks, and has "Add task" (the reusable `NewTaskDialog`). Deleting a project keeps its tasks.
  - **v1 defects fixed:** ownership errors returned 403 instead of 404; two overlapping status fields.
  - Tests: unit (focus rules), 5 integration tests (ordering, counts, ownership, delete keeps tasks, the focus nudge), and a v2 E2E spec replacing `m03`. The route auth sweep got a 20 s per-test limit because the first route import can take more than 5 s.
- **6.3 Habits (8 Dec 2026):**
  - `habits` and `habit_logs` now match DATABASE §6.10–6.11. A log row means done (the v1 `completed` flag is gone); `isRitual`, `ritualType` and `color` became `ritual_type`.
  - Streaks skip days the habit's work modes don't cover, using the owner's weekday work modes (`src/lib/habits.ts`). The broken-streak nudge uses the same rule and ignores habits that aren't due today.
  - The page groups Morning ritual, Evening ritual and Habits. Each row has an instant today check-off, a 7-day strip (each day can be toggled) and a menu with Edit, Archive/Restore and Delete.
  - The v1 chat tools map rituals to `MORNING`/`EVENING`; logging "not done" deletes the row.
  - **v1 defects fixed:** a `completed: false` row could still count as a log; weekend days broke office-only streaks; ownership errors returned 403 instead of 404; logs could be added for future days.
  - Tests: unit (work modes, streaks), 7 integration tests, and a v2 E2E spec replacing `m04`.
- **6.4 Inbox (8 Dec 2026):**
  - `inbox_items` (DATABASE §6.12) replaces the v1 `Idea` table. Tags had no v2 column and were dropped.
  - Capture in the shell (top-bar button and `C`), the inbox page and the v1 chat "idea" tool now all save to the Inbox.
  - Each item can become a task or a project idea (Idea stage), be parked, or be deleted. Converting first marks the item, so parallel converts create only one target; if creating the target fails, the item goes back to where it was.
  - Navigation: Inbox is shown and Ideas is gone. `/ideas` redirects to `/inbox`.
  - FR-INB-03 ("inbox waiting" alert when the weekly review is due) needs reviews, so it moves to Phase 11.
  - **Defect fixed:** text typed while a capture was saving was wiped when the save finished.
  - Tests: 5 integration tests (pagination, park, convert once, failed convert rolls back, ownership, CHECKs), and a v2 E2E spec `m10-inbox` replacing `m10-ideas`.
- **6.5 Daily entries and journal (8 Dec 2026):**
  - New `daily_entries` table (DATABASE §6.13). `journals` now matches §6.14: Tiptap JSON plus server-derived text, and its mood moved to the daily entry.
  - v1 `DailyPlan` still feeds v1 Planning and the empty-plan nudge; the Planning rebuild (Phase 7) moves them onto `daily_entries` and drops it.
  - The Journal page has a day navigator with a 7-day strip (One Thing done or missed), the daily entry card (One Thing + done, what I did, what pulled me off track, mood, energy) and a rich-text journal (Tiptap with bold, italic and lists), plus recent days.
  - Both cards autosave after a short pause with `expectedUpdatedAt`. A save from a stale tab gets a 409 and a "Reload" prompt instead of overwriting. Text typed during a save is queued, and a failed save keeps the text and retries on the next change.
  - v1 journal search (`/api/journal?q=`) isn't in API.md and was removed. Chat journal entries are stored as Tiptap JSON.
  - **v1 defects fixed:** the "rich text" journal was a plain text box; saving was manual and could silently overwrite another device's edits.
  - Tests: unit (Tiptap schema, text derivation), 7 integration tests (versions/409, validation, isolation, HTML rejected, CHECKs), and a v2 E2E spec replacing `m07`.
- **6.6 Goals (8 Dec 2026):**
  - `goals` now matches DATABASE §6.15: `category` became `pillar_id`, with measure columns and CHECKs. `business_kpi_id` comes with Businesses (Phase 9); the measure CHECK gains `BUSINESS_KPI` then.
  - Measures available now: Manual (progress by hand, or current/target values) and Habit streak (progress = streak ÷ target, worked out when read). Planner, health and KPI measures are refused with a 422 until their modules ship.
  - Status (FR-GOL-02): actual progress compared with straight-line progress from the creation date to the target date. At risk when more than 10 points behind, off track when more than 25 behind or past the date.
  - Deleting a habit switches goals measured by it to Manual in the same transaction; otherwise the measure CHECK would block the delete.
  - The page groups goals by pillar, each row with a status chip and progress bar, and a menu for Edit, Mark complete/Reopen, Archive/Restore and Delete.
  - The E2E test user now gets the 8 default pillars in the global setup, as sign-up does.
  - Tests: unit (progress, status), 6 integration tests (measures, habit streak, habit delete, refused measures, lifecycle/ownership, CHECKs), and a v2 E2E spec replacing `m06`.

- **6.7 Focus, visions and signed uploads (8 Dec 2026):**
  - `focuses` and `visions` added per DATABASE §6.2–6.3. One active focus per user (partial unique index); CHECKs keep the 90-day window and the image path inside the owner's folder.
  - Storage: Supabase Storage over its REST API with the service-role key (server only). Signed upload URLs last 60 s and read URLs 1 hour. An uploaded file is attached only after its first bytes prove it's JPEG, PNG or WebP; otherwise it's deleted (415).
  - Nudges: `focus_ended` (after day 90) and `vision_date` (within 7 days, then passed; one per stage per date).
  - UI: a 90-day Focus card (day X of 90, why, complete/abandon) and a Vision board (emoji or picture, target date, edit/archive/delete) on the current dashboard. They move to the Board in Phase 8.
  - Owner step: picture uploads need a private `plos-private` bucket and three Vercel settings (RUNBOOK §2.7). Without them uploads show an error; emoji visions still work.
  - Tests: unit (file sniffing, focus dates, the two rules), 9 integration tests with Storage mocked (one active focus, day number, CHECKs, ownership, 415/413, owner-path and sniff checks, image removal, nudges), and E2E `p6-focus`.
- **6.8 Learning (8 Dec 2026):**
  - `learning_items` now matches DATABASE §8.9 (PD1: drop + create, no data kept): pillar (Learning or Career only; other pillars get a 422), dates as calendar days (`started_on`, `completed_on`), exam date (certifications only) and voucher value, currency (INR or USD) and expiry. CHECKs cover progress, units, exam and voucher rules.
  - The API returns `examInDays` and `voucherExpiresInDays` when inside the alert window (exam ≤14 days, voucher ≤30 days) for active or paused items. Marking complete sets progress 100 and today's completion date; reopening clears it.
  - Nudges: `exam_date` (warning in the last 3 days) and `voucher_expiry` (warning in the last 7), one per item per date, linked to the item's pillar. They clear when the item is completed, dropped or archived.
  - The page has Active / Certifications / Completed views (DESIGN §14.9); certification rows show the exam and voucher countdowns in the attention colour. The v1 `LearningView` and `useLearning` hook are removed.
  - Also fixed in 6.7's dialogs: one idempotency key per opened dialog, so a retried save isn't applied twice.
  - Tests: unit (alert window, rules), 5 integration tests (countdowns, status changes, field errors, filters/archive/ownership, CHECKs, nudges), and a v2 E2E spec replacing `m09`.
---

## Phase 7: Planning rebuild (D6)
**Goal:** a working time-blocked day per PRD §7.20, tested thoroughly (FR-PLN-09).

| # | Task | Files / modules | Done when |
|---|---|---|---|
| 7.0 | **Docs:** "Plan your day" (FR-PLN-10, owner request 8 Dec 2026), container blocks, start/skip API, `daily_entries` columns, DESIGN §14.4b | PRD, API, DATABASE, DESIGN | Docs agree |
| 7.1 | **Pure planning engine:** work mode for a date; a day from the template once; overlap detection with container blocks; free time (gaps + unlinked focus blocks); rule-based fill with Today tasks (estimate or 5 min); applying a proposal (only movable, unlocked blocks); starter templates | `src/server/planning/rules.ts`, `src/lib/planning.ts` | Unit tests cover all FR-PLN rules and edge cases (0/1440 bounds, locked blocks, overlaps, containers, "now") |
| 7.2 | **Schema + day API:** `template_blocks` (replaces `time_block_templates`), `time_blocks` reshaped (CHECKs), `daily_entries` planning columns; `daily_plans` and `users.work_mode` dropped. Get day (creates it once), blocks CRUD, complete (two-way with the task), schedule-task, work-mode change, reset, templates. v1 planning code removed | Migration, `src/server/planning/*`, `src/app/api/planning/*` | Integration tests incl. two-way completion; schema guards pass |
| 7.3 | **Proposals:** `fill` (rule-based) and `replan` stub (the fill proposal with `aiStatus: FALLBACK` until Phase 10); apply selected changes through `ai_actions`; kept out of the Approvals inbox | `src/app/api/planning/{days/:date/fill,days/:date/replan,proposals/*}` | Accepting some changes applies only those; overlaps block re-planning (409) |
| 7.4 | **Planning UI** (DESIGN §8.26, §14.4a): timeline with container blocks, move menu, overlap chips, unscheduled list/sheet, review panel; dashboard Now/Next | `src/features/planning/*`, `src/app/(app)/planning` | Type check, lint, build (E2E in 7.7) |
| 7.5 | **Settings → Profile & routine:** weekday → work-mode map and the template editor (same timeline component) | `src/app/(app)/settings/routine`, templates API | Integration tests |
| 7.6 | **Plan your day** (`/today`, FR-PLN-10): morning brief, 4 steps, start/skip API, home-page redirect until done or skipped; empty-plan nudge becomes "Plan your day" | `src/features/today/*`, `src/app/today`, `src/server/planning/start.ts` | Unit + integration tests |
| 7.7 | **E2E once for the whole phase** (owner request): v2 `m05` (create day → edit block → schedule task → fill/re-plan → accept some → reload and verify), `p7-today`, routine edit; axe clean; full suite green | `e2e/*` | Full E2E suite green |

**Dependencies:** 6.1 (tasks), 6.3 (habits), 6.5 (daily entries), 5.2 (proposals). **Database changes:** `template_blocks`, `time_blocks`, `daily_entries` planning columns. **API changes:** API §7.8. **Tests:** FR-PLN-09 unit + integration + E2E.
**Phase done when:** FR-PLN-01…10 pass and `m05` is replaced by the v2 spec.

**Phase 7 outcome notes (8 Dec 2026; Phase 7 complete, commits 7.0–7.7):**
- **Owner request:** "Plan your day" (FR-PLN-10) opens full screen on the first home-page visit each day until finished or skipped; tasks without an estimate take 5 minutes; tasks are placed in free gaps and inside unlinked deep work, learning, admin or flex blocks ("container" blocks, which aren't overlaps).
- **Schema (7.2):** `template_blocks` replaces the v1 JSON templates; `time_blocks` reshaped with range and lock CHECKs; `daily_entries` gained `plan_edited_at`, `day_started_at`, `day_start_skipped`; `daily_plans`, `time_block_templates` and `users.work_mode` dropped (PD1). Each user gets the starter routine once. Days are created from the template once, safely under parallel requests.
- **Proposals (7.3):** `planning.fill` / `planning.replan` rows in `ai_actions`, reviewed inline and kept out of the Approvals inbox; `aiStatus` is `RULES` for fill and `FALLBACK` for re-plan until Phase 10. Apply re-checks every ticked change and skips stale ones.
- **UI (7.4–7.6):** timeline per DESIGN §8.26 (drag in 5-minute steps plus a move menu), Planning page, Settings → Profile & routine, `/today` with a rule-based morning brief, and a dashboard Today card (Now / Next). The empty-plan nudge now says "Plan your day" and links to `/today`.
- **Fixed on the way:** `cn()` (tailwind-merge) dropped the text colour when a type-scale size followed it, so small primary buttons had dark text; the scale is now registered as font sizes. Menus inside timeline blocks no longer start a drag.
- **E2E (7.7, run once for the phase as the owner asked):** v2 `m05` (create day → edit block → schedule task → re-plan → accept some → reload), routine and work week, `p7-today` (finish and skip); E2E setup marks the test user's day as started. Full suite: 87 passed, 20 skipped.
- **Later phases:** the Board shows Now/Next and ranks the One Thing (Phase 8); AI re-plan and brief wording (Phase 10); the 6:30 AM morning brief links to `/today` (Phase 12).
---

## Phase 8: Board, pillar pages and ranking (rule-based)
**Goal:** the Life Board home works end to end, using rules only, from real module data.

| # | Task | Files / modules | Done when |
|---|---|---|---|
| 8.1 | **Ranking engine (pure):** gathers candidates from modules; the PRD §8.3 formula; routine/time-fit from the planning template; feedback (snooze, not relevant); reasons generated by rules | `src/server/ranking/*` | Unit tests: ordering cases, neglect boost, snooze hides, ≤3/≤5 limits |
| 8.2 | **`daily_rankings`** table + recompute (morning job at 6:00 AM IST; on read, when tasks, goals, nudges, key dates, habit logs, feedback, blocks or pillars changed since `computed_at`; no per-write hooks needed) | Migration, `src/server/jobs/morning.ts` | The ranking is stored for the day; recomputing is repeat-safe |
| 8.3 | **Board aggregate:** `GET /api/board` (API §7.3) with parallel reads; One Thing suggestion; Now/Next blocks; open nudges ≤5; approvals top 3; pillar cards; focus; visions; key dates | `src/server/board/*`, `src/app/api/board` | Integration test: a single request; p95 measured locally; `aiStatus` is `FALLBACK` until Phase 10 |
| 8.4 | **Board UI** (DESIGN §14.1): every section, empty sections hidden, inline capture, mobile order + desktop two columns | `src/features/board/*`, `src/app/(app)/board` (becomes the home route) | E2E J2 (morning plan) with rule-based items; axe clean |
| 8.5 | **Pillar detail** `GET /api/pillars/:key` + page (DESIGN §14.2) | `src/server/pillars/*`, `src/app/(app)/pillars/[slug]` | Signals, score history (empty until reviews), autosaved status text |
| 8.6 | **Remaining "all pillars" detectors:** inbox waiting, evening close-out after 8 PM (FR-BRD-07); focus ended, Focus-now count and vision date shipped in 6.2/6.7. "Scheduler not running" and "backup older than 35 days" move to Phase 13 diagnostics: a scheduled detector can't see that the scheduler stopped, and backups arrive there | `src/server/nudges/detectors/*` | Unit tests per detector |
| 8.7 | **Remove the v1 Dashboard** (`/dashboard` redirects to `/board`; v1 dashboard components deleted) | `src/app/(app)/dashboard`, `src/components/dashboard/*` | `m01` replaced by the Board spec |
| 8.8 | **About me profile, foundations** (PRD §7.21, owner request 8 Dec 2026): `profile_sections`, `profile_revisions`, `life_events`; facts from data per section; "My notes" and summary edits with versions, history and restore; life events CRUD; `/profile` page | Migration, `src/server/profile/*`, `src/app/api/profile*`, `src/app/api/life-events*`, `src/features/profile/*` | Integration tests (versions/409, restore, ownership, CHECKs, life events); E2E with the phase |

**Dependencies:** Phases 5–7. **Database changes:** `daily_rankings`. **API changes:** `GET /api/board`, `GET /api/pillars/:key`. **Tests:** ranking unit tests, Board integration (one request), E2E J2.
**Phase done when:** FR-BRD-01…09 pass with rule-based content, and the Board loads in one request.

**Phase 8 outcome notes (8 Dec 2026; Phase 8 complete, commits 8.1–8.9):**
- **Ranking (8.1–8.2):** PRD §8.3 score with candidates from tasks, goal gaps, key dates (14 days) and actionable nudges; neglected pillars (score ≤4 or no activity for 7 days) and the next free slot from today's plan feed the score. The effort divisor's floor is 0.75 so quick items don't outrank overdue P1 work. `daily_rankings` is computed by the 6:00 AM job and recomputed on read when module data changed after `computed_at` (no per-write hooks).
- **Board (8.3–8.4, 8.7):** `GET /api/board` builds every section in one request (the day is created first, then the rest in parallel). `/board` is home (sign-in, `/`, PWA start URL, nav, G B); `/dashboard` redirects; the v1 dashboard is gone. Ticking an item shows it done at once. Opening the Board on a new day goes to "Plan your day" first.
- **Pillars (8.5):** `GET /api/pillars/:key` with signals, goals, habits, open tasks; Now/Target/Next save on blur. Score history comes with reviews (Phase 11) and related memories with Phase 10.
- **Detectors (8.6):** inbox waiting and evening close-out added; scheduler-not-running and backup age move to Phase 13 diagnostics.
- **About me (8.8, owner request):** sections with facts from data, owner summary and notes with versions, history and restore, life events; the AI writer is task 10.9.
- **Also:** request logs now include the Prisma error code (e.g. `P2002`) for unhandled errors; no data values.
- **E2E (8.9, once for the phase):** v2 `m01` Board (J2: One Thing, Do now/Today, snooze, done, capture; pillar page), `p8-profile`. Full suite: 88 passed, 20 skipped. **Local note:** with the in-memory PGlite test database, run E2E with `connection_limit=1` in `DATABASE_URL`; PGlite is a single session, so parallel transactions from a pool interleave. CI's real Postgres doesn't need this.
- **8.10 Board progress and day rail (owner request, 8 Dec 2026):** the v1 dashboard's progress and full-day timeline return inside the v2 Board (FR-BRD-10..11, DESIGN §8.10 rings, §8.26 day rail, §14.1). `GET /api/board` now returns `dayBlocks` (the whole day; replaces `nowNextBlocks`) and `progress` (tasks, overdue, blocks, habits, 7-day habits). The rail is read-only; edits stay on Planning. `m01` covers it (with axe).
---

## Phase 9: Finance (imports, planner sync, views)
**Goal:** spending comes from Finance Clarity, plans from the Master Planner (direct sync), and budgets, net worth, goal funding and loans are calculated (PRD §7.9).

| # | Task | Files / modules | Done when |
|---|---|---|---|
| 9.1 | **Schema:** `finance_categories`, `finance_category_aliases`, `finance_note_rules`, `import_batches`, `finance_transactions` (all CHECKs + fingerprint unique); v1 `finance_accounts`/`budgets` dropped | Migration | Schema guards; CHECK tests (card payment method on an income row rejected, etc.) |
| 9.2 | **CSV parser (pure):** header detection v1/v2, quoting, `""`, line breaks inside cells, BOM, `\r\n`, formula-guard removal, row validation (FR-FIN-01a), the `card-purchase` alias | `src/server/imports/finance-clarity/csv.ts`, `v1.ts`, `v2.ts` | Exhaustive unit tests from PRD §7.9.1 using fake fixture files |
| 9.3 | **Classifier + fingerprint (pure):** FR-FIN-01b order, savings corrections → RECONCILIATION, note rules (v1 only), category class, `#biz-` tag extraction, fingerprint with occurrence index | `.../classify.ts` | Unit tests for every rule and the duplicate cases |
| 9.4 | **Import pipeline + API:** preview → mappings → confirm/discard/history (API §7.11); preview JSON cleared; expiry in upkeep | `src/server/imports/*`, `src/app/api/imports/*` | Integration: all-or-nothing rollback; re-import → 0 new rows; overlapping exports import only new rows; an expired preview is rejected |
| 9.5 | **Import wizard UI** (DESIGN §9.5) | `src/features/imports/*`, `src/app/(app)/finance/import` | E2E J5 (CSV part) incl. invalid rows, unmapped categories, the `Unknown` chip |
| 9.6 | **Planner snapshots:** tables (`planner_snapshots`, `planner_holdings`, `planner_line_items`, `planner_goals`), planner Zod schema (matches `planner-store.ts`), liquidity rule, file-upload path (`POST /api/imports/planner`), `IMPORT_SAMPLE_DATA` | Migration, `src/server/imports/planner/*` | Integration: an identical upload → `UNCHANGED`; totals are correct |
| 9.7 | **External ingest:** `POST /api/ext/v1/ingest/planner` + CORS preflight per token origin (API §8) | `src/app/api/ext/v1/ingest/planner/*` | Integration: wrong origin/scope/revoked → 401/403; identical content → `UNCHANGED`; preflight headers |
| 9.8 | **Planner-side "Sync to PLOS"** (in the `master-financial-planner` repo; its own pull request in that repo, same git rules) | Planner `Privacy & backup` page + settings | Manual + automated test in the planner repo: CREATED/UNCHANGED/401/422 messages; one retry on network errors |
| 9.9 | **Finance read APIs + views:** overview, transactions, budgets (plan lines × categories), net worth, holdings, loans + `liability_terms` + prepayment preview, categories/aliases/note-rules CRUD (re-classifies rows on a class change) | `src/server/finance/*`, `src/app/api/finance/*`, `src/features/finance/*` | Integration: budget maths; re-classification updates only `CATEGORY` rows; the transaction list is read-only; E2E for the Finance tabs |
| 9.10 | **Finance detectors + goal measure `PLANNER_GOAL`:** budget line ≥90%, no salary, unattributed spike, savings spent, stale import or snapshot, goal funding behind, emergency fund low | `src/server/nudges/detectors/finance.ts`, `src/server/goals/*` | Unit tests per detector; a goal's progress follows its planner goal |
| 9.11 | **Remove manual-entry remains:** v1 transaction forms/dialogs, the `log_expense`/`log_income` chat actions (D4) | `src/components/finance/*`, `src/lib/ai/actions.ts` | `m13` replaced; no create-transaction UI or API exists |

**Dependencies:** Phases 5–6 (tokens, nudges, goals). 9.8 needs 9.7 deployed to staging.
**Phase done when:** FR-FIN-01…14 (MVP parts) pass, J5 E2E passes for both CSV and planner sync, and imported totals match the source exactly.

**Phase 9 outcome notes (9 Dec 2026; Phase 9 complete):**
- **Schema (9.1, 9.6):** import-only finance tables plus planner snapshots and `liability_terms`; v1 `FinanceAccount`/`Budget` dropped, and the v1 finance pages, routes and chat actions (`log_expense`, `log_income`, `set_budget`) removed in the same change (9.11), since they depended on the dropped tables. `planner_snapshots.content_hash` is indexed, not unique: a sync is skipped only when it equals the **latest** snapshot (API §8.1), so A → B → A still records the return to A. `finance_transactions.business_id` arrives with businesses (11.2), which links rows by the `#biz-` tags kept in notes.
- **CSV (9.2–9.4):** the preview stores only parsed rows; classes, mappings and duplicates are recomputed on every read. Confirm inserts new rows in one transaction (`skipDuplicates` as the race guard) and clears the preview. Previews expire in daily upkeep.
- **Planner (9.6–9.8):** totals and liquidity mirror the planner's own `plan-metrics.ts`, so PLOS shows the same numbers. Direct sync checks token, scope and origin, with CORS only for an active token's origin. The planner's "Sync to PLOS" is on branch `feat/sync-to-plos` in `master-financial-planner` (tests use Node's built-in runner, no new dependency); the owner opens and merges that pull request.
- **Views (9.9):** Overview, Transactions, Budgets (with category links to plan lines and planner goals), Investments & loans (EMI/rate dialog, prepayment what-if), Imports. Owner decisions (9 Dec 2026): emergency fund = "Cash & deposits" holdings vs 6 months of the planner's monthly expenses; a goal's monthly need = the planner goal's SIP.
- **Detectors and goals (9.10):** budget line ≥90%/over, no salary, unplanned-spending spike (1.5× the last three months), savings spent, stale CSV (>7 days), stale planner (>30 days), goal funding behind, emergency fund low; they run after each import or new snapshot. Goals can be measured by a planner goal.
- **Also:** `nudges.test.ts` no longer fails between 00:00 and 10:00 IST (it compared an expiry at the run's 10 AM clock with the real clock).
- **E2E (once for the phase):** `m13-finance` (J5: wizard with invalid file, Unknown category, mapping, confirm, re-import; planner sync, budgets, loans, planner-measured goal; unchanged planner file; phone).

---

## Phase 10: AI brain (Portkey)
**Goal:** AI adds wording, memory, chat and proposals on top of the working rule-based system (PRD §8; ARCHITECTURE §9).

| # | Task | Files / modules | Done when |
|---|---|---|---|
| 10.1 | **Gateway + Portkey adapter + fake provider:** model routing by size; time limits; no SDK retries; do-not-track; `ai_usage` table and logging; other adapters kept but switched off (D5); `User.aiProvider` ignored and the selector UI hidden | `src/server/ai/gateway.ts`, `providers/*`, migration (`ai_usage`) | Unit tests with the fake provider: routing, timeout → `AI_TIMEOUT`, usage row written, no personal data in metadata |
| 10.2 | **Structured output + guardrails:** Zod validation with one retry; health/finance post-checks; plain-text renderer with a whitelist | `src/server/ai/guardrails.ts`, `src/components/ui/AiText.tsx` | Unit tests: invalid JSON → fallback; dosing/diagnosis text replaced; no HTML rendered |
| 10.3 | **Context builder + data minimisation** | `src/server/ai/context.ts` | Unit tests: rounding money; health values only for health features; token budget drops low-salience items first |
| 10.4 | **Memory:** `ai_memories` reshaped (pillar, sensitivity, status, provenance); extraction in `after()`; sensitivity rules in code; dedupe; REJECTED = blocked list; Memory API (§7.16) + Settings → Memory UI; Approvals shows pending memories | Migration, `src/server/memory/*`, `src/app/api/memories/*`, `src/features/memory/*` | Unit + integration: PERSONAL/SENSITIVE → PENDING; a blocked pattern isn't re-proposed; journal extraction only when the setting is on |
| 10.5 | **Chat:** SSE streaming (API §7.15 events), retry endpoint, read-only data tools (≤3 calls, ≤5 s each), actions → risk tiers → `ai_actions`; `chat_messages` slimmed (usage moves to `ai_usage`) | `src/server/chat/*`, `src/server/ai/tools/*`, `src/app/api/chat/*`, `src/features/chat/*` | Integration with the fake provider: Tier-1 task auto-created with undo; Tier-2 goal → PENDING; prompt-injection fixture → no Tier-3 action; `m12` replaced |
| 10.6 | **AI wording for ranking + morning brief** (small model, batched, stored in `daily_rankings`); Board `aiStatus: OK` | `src/server/ranking/ai.ts`, `src/server/jobs/morning.ts` | The Board never waits for AI; reasons are replaced only when the AI succeeds |
| 10.7 | **AI planning re-plan** (replaces the 7.5 stub) | `src/server/planning/ai.ts` | Proposal validated; only movable blocks change; fallback path is tested |
| 10.8 | **Nudge AI rewording** (optional rewording, v1 behaviour kept) | `src/server/nudges/*` | Neutral titles kept (no sensitive values) |
| 10.9 | **AI-written profile** (FR-PRF-03..07): nightly job + "Refresh profile"; rewrites only sections with new inputs; applied as AI revisions with "what changed and why"; owner notes/edits and life events treated as true; life events can propose follow-ups via Approvals; profile summaries added to the AI context | `src/server/profile/ai.ts`, `src/server/jobs/*` | Unit + integration tests with the fake provider; owner text never removed |

**Dependencies:** Phases 5–9 (the data the AI reads). The Portkey credentials are set in the staging/production env (owner). **Database changes:** `ai_usage`, `ai_memories` reshaped, `chat_sessions`/`chat_messages` slimmed. **API changes:** API §7.15, §7.16 memories. **Tests:** fake-provider tests in CI only; a manual check with Portkey on staging.
**Phase done when:** PRD §8 behaviour works with Portkey on staging, every AI path has a tested fallback, and the AI tests run in CI with the fake provider only.

**Phase 10 outcome notes (10 Dec 2026; built, Portkey check on stage pending):**
- **Gateway (10.1–10.3):** one gateway (`server/ai/gateway.ts`) with Portkey and fake providers, and one model for every feature (`AI_MODEL`, owner decision). If `AI_PROVIDER` isn't set, it uses the fake provider locally and returns `AI_UNAVAILABLE` (fail-closed) when hosted. Do-not-track is on, and the metadata carries only the feature name. Every call writes an `ai_usage` row, and `aiStatus` is read from the latest outcome per feature. JSON output is validated with one retry. Guardrails replace dosing/diagnosis and money-advice text, and `AiText` renders plain text only. The context builder rounds money, sends health values only to health features, and drops low-salience items first. The v1 provider selector and `lib/ai` were removed; the other adapters stay off (D5).
- **Memory (10.4):** pending memories live in `ai_memories` (not `ai_actions`) for 7 days, and REJECTED is the blocked list. Sensitivity comes from code rules; the model can only raise it. Journal learning needs the setting on and an entry of 200+ characters, and runs at most once per entry every 30 minutes. Memories appear in Settings → Memory and in Approvals.
- **Chat (10.5):** SSE stream (API §7.15), retry, read-only tools (≤3 calls, ≤5 s each), and an actions block mapped to risk tiers in code. `idea.create` and `goal.create` were added to the registry. A failed reply is saved with its error code; retry replaces it. Streams take no Idempotency-Key. `m12` was rewritten.
- **Ranking and brief (10.6):** the AI only rewords reasons, which survive re-ranks. The `ranking` job became `morning` (ranking + brief, stored in `daily_rankings.brief`). The Board shows `aiStatus` and a "paused" banner, and the brief summary shows on Plan your day.
- **Re-plan (10.7):** the AI proposes "HH:MM" placements; each block keeps its length, and only movable blocks change. Apply re-checks every move. Re-plan has its own rate limit, and the fallback is the rule-based fill.
- **Nudges (10.8):** optional AI body; it must contain no digits, money or health values, and it is kept while the title is unchanged.
- **Profile (10.9):** a nightly `profile` job and "Refresh profile" (202) rewrite only sections whose inputs changed (`ai_inputs_hash`). A summary the owner wrote is never rewritten. Life events trigger an AI revision and can propose follow-ups (`LIFE_EVENT` source, Tier 2).
- **Deferred to Phase 11 (owner decision):** the chat tools `get_business_kpis` (with 11.3) and `get_health_summary` (with 11.5).
- **E2E (once for the phase):** the full suite on a local PGlite test DB with `AI_PROVIDER=fake`. After the fixes, the chat (`m12`), profile (`p8`), Board (`m01`) and finance (`m13`) specs pass. The `m02` "Done" strict match and the `m13` timeout under load are known flakiness from before Phase 10.
- **Owner check still open:** set the Portkey variables on stage (`AI_PROVIDER`, `PORTKEY_API_KEY`, `PORTKEY_BASE_URL`, `AI_MODEL`) and confirm no-retention on the Portkey workspace, then run the manual check (chat, brief, re-plan, profile refresh). **✅ Done 11 Dec 2026:** Portkey is set up and in use in production (owner).

---

## Phase 11: Reflect, life modules and onboarding
**Goal:** the remaining MVP modules: weekly review, businesses, health, onboarding (PRD §7.4, §7.10, §7.11, §7.19).

| # | Task | Database changes | API | Key tests / done when |
|---|---|---|---|---|
| 11.1 | **Weekly review:** rule-based `weekStats`; AI draft in the background (`aiDraftStatus`); per-pillar steps; focus pillars; finalise copies values to `pillars`; proposed tasks as `ai_actions`; history | `reviews`, `review_pillars` | §7.9 | Works fully without AI (FR-REV-05); finalise runs in one transaction; E2E J7; the Reviews placeholder page replaced |
| 11.2 | **Businesses core:** CRUD, slug, stage stepper, checklist with default stage templates, KPIs (≤5) + weekly entries, profit and loss from `#biz-` transactions, second-income tile; `projects.business_id` + `tasks.business_id` FKs enabled; `finance_transactions.business_id` added and existing rows linked from the `#biz-<slug>` tags in their notes | `businesses`, `business_checklist_items`, `business_kpis`, `kpi_entries` | §7.12 | Integration: P&L sums, KPI limit 409, stage-change rules; E2E: create a business → KPI entry → profit appears |
| 11.3 | **Business coach (AI)** + business detectors (inactive 14 days, KPI behind, checklist complete) + goal measure `BUSINESS_KPI` + chat tool `get_business_kpis` (deferred from 10.5) | — | §7.12 `next-steps` | Proposals ≤3 sized ≤2 h; fallback tested |
| 11.4 | **Health core:** check-in (writes health logs + daily-entry mood/energy in one transaction), trends, medications + doses (MISSED written by the tick), checkups + done; disclaimer line | `health_logs` reshaped, `medications`, `medication_doses`, `checkups` | §7.13 | Plausibility CHECKs; E2E J4 (evening check-in); `m08` replaced |
| 11.5 | **Health coach (AI) + health detectors** (no check-in 3 days, no workout 5 days, low sleep, dose missed, checkup due) + goal measures `HEALTH_METRIC`/`HABIT_STREAK` + chat tool `get_health_summary` (deferred from 10.5) | — | §7.13 `coach` | Guardrail tests (no dosing/diagnosis); fallback tested |
| 11.6 | **Onboarding wizard:** steps per FR-ONB-01; Life-Board JSON import (`POST /api/imports/lifeboard` → preview → confirm, FR-ONB-02 mapping); profile markdown → proposals (`POST /api/onboarding/profile`); routine; finance imports (links to 9.5/9.7); `onboarding/complete` | — (uses existing tables + `import_batches`) | §7.11, §7.19, §7.2 | Fake Life-Board fixture imported correctly into pillars/journal/visions/projects/inbox/reviews; E2E J1 |

**Dependencies:** Phase 10 for the AI parts (11.1 draft, 11.3, 11.5, 11.6 profile); the non-AI parts depend only on Phases 5–9.
**Phase done when:** journeys J1, J4 and J7 pass end to end, and FR-BIZ, FR-HLT (MVP), FR-REV and FR-ONB are met.
**Phase 11 outcome notes (10 Dec 2026; Phase 11 complete, commits 11.1–11.6 + personas):**
- **Weekly review (11.1):** rule-based week numbers, an AI draft per pillar (`reviews.ai_draft`), a full-screen stepper, and finalising copies scores and status to the pillars, runs the detectors and extracts memories. Sunday 5 PM `review_draft` job and `review_due` nudge. A failed background refresh no longer replaces the stepper, and Skip is ignored while a step is saving (both found by the J7 E2E).
- **Businesses (11.2–11.3):** businesses, checklist, KPIs and weekly entries; `#biz-` tags link finance transactions; P&L and the second-income tile. The business coach's steps are proposals the owner accepts (tier 2, owner decision 9 Dec 2026); `get_business_kpis` chat tool; `BUSINESS_KPI` goal measure.
- **Health (11.4–11.5):** check-in in one transaction, trends, medicines with hourly `doses` job, checkups. The health coach (wellness only) proposes habit steps; health nudges carry no values; `HEALTH_METRIC` goals; `get_health_summary` only in health conversations.
- **Domain personas (owner decision 9 Dec 2026):** PLOS manager, Business, Fitness and Finance coaches in chat; a domain coach always loads its pillar.
- **Onboarding (11.6):** 5-step wizard; Life-Board import (photos skipped, owner decision 10 Dec 2026; duplicates skipped); profile import into Approvals (`person.create`, `key_date.create`, memories always pending); routine times only pre-fill the Routine step, saved by the owner via the new `POST /api/onboarding/routine` (owner decision 10 Dec 2026); sign-up lands on `/onboarding`.
- **E2E (once for the phase):** full suite on a local PGlite test DB with `AI_PROVIDER=fake`, including new specs for J1 (desktop + Pixel 7), J7 and businesses, and `m08` (J4). Fixes from the run: the Trends tab panel (ARIA), checkup/business dates in sentences keep their month capital, and `p5-approvals` now uses the shared wipe fixture.

---

## Phase 12: Notifications and scheduled jobs
**Goal:** reminders reach the owner by push and email, on time and only once (PRD §7.18; ARCHITECTURE §5.6–5.7).

| # | Task | Files / modules | Done when |
|---|---|---|---|
| 12.1 | **Schema + preferences:** `notification_prefs` (defaults created at sign-up), `push_subscriptions`, `notification_logs`; `GET/PUT /api/notifications/prefs`; Settings → Notifications incl. quiet hours | Migration, `src/server/notifications/*`, `src/app/api/notifications/*` | Defaults exist for a new user; preferences validate time slots |
| 12.2 | **Email channel** (Resend with idempotency key; neutral templates; 3 attempts across ticks) | `src/server/notifications/email.ts`, `templates/*` | Unit tests: templates contain no amounts, health values or names (fixture check) |
| 12.3 | **Web Push:** `public/sw.js` (push + notification click only); subscription endpoints; permission UX (DESIGN §8.27); VAPID; deactivate on 404/410; fall back to email | `public/sw.js`, `src/features/notifications/*`, `src/app/api/push/*` | E2E with mocked permission; integration: 410 → inactive; failure → email |
| 12.4 | **Dispatcher + scheduled jobs:** morning brief, evening prompt, weekly review prompt, medicine, checkup, key-date, approvals-waiting; quiet hours (medicine exempt); `POST /api/notifications/test` | `src/server/notifications/dispatcher.ts`, `src/server/jobs/*` | Integration with a fixed clock: each type sent once per slot; quiet hours respected; repeated ticks → no duplicates |
| 12.5 | **Scheduler on Supabase** (AD1; `pg_cron` + `pg_net` + Vault) per runbook; staging is triggered by hand | `docs/RUNBOOK.md` | Production `job_runs` shows ticks every ~15 min; the Board alert appears when ticks stop (tested on staging) |

**Dependencies:** Phases 5, 10–11 (content to notify about). **Database changes:** `notification_prefs`, `push_subscriptions`, `notification_logs`. **API changes:** API §7.17 (notifications/push). **Tests:** dispatcher integration with a fixed clock; push mocked E2E.
**Phase done when:** FR-NOT-01…05 pass, and push + email work on the owner's Android phone and desktop browser on staging.
**Phase 12 outcome notes (10 Dec 2026; built, owner checks on stage pending):**
- **Schema and preferences (12.1):** `notification_prefs`, `push_subscriptions`, `notification_logs` (unique `type:refId:slot:channel`). Defaults at sign-up (no document set them): push on and email off for every type, at the PRD times, so email is the fallback until a device is set up. Settings → Notifications: reminders per type and channel with times, quiet hours, devices.
- **Channels (12.2–12.3):** Resend with the log key as Idempotency-Key and email retries across ticks (3 attempts); fixed neutral templates. `web-push`, `public/sw.js` (push + click only), the DESIGN §8.27 prompt only after an owner action, 404/410 deactivates a device, test sends.
- **Dispatcher (12.4):** the `notify` job runs every tick; scheduled types are due for 3 hours from their time and wait for quiet hours to end; medicine reminders ignore quiet hours. The Board shows "Scheduled jobs aren't running" only after ticks that had been running stop for 30 minutes.
- **Scheduler (12.5):** RUNBOOK §3 (pg_cron + pg_net + Vault) for production at go-live; stage stays on manual ticks (§2.6). RUNBOOK §2.9 turns on Resend and VAPID on stage.
- **E2E:** `p12-notifications` (permission and push service mocked). Full suite: 80 passed.
- **Owner checks still open:** Resend key + sender, VAPID keys (`npx web-push generate-vapid-keys`) on stage, then push + email on the Android phone and desktop (RUNBOOK §2.9).

---

## Phase 13: Data rights, settings completion and operations
**Goal:** everything the owner needs to run and protect PLOS on their own.

| # | Task | Files / modules | Done when |
|---|---|---|---|
| 13.1 | **Data export** (schema-versioned JSON; Secret columns and push subscriptions excluded) | `src/server/data/export.ts`, `src/app/api/data/export` | Integration: the export contains every S1–S3 table and no Secret column |
| 13.2 | **Restore** (all-or-nothing, `confirmation: "RESTORE"`, other sessions deleted) | `src/server/data/restore.ts`, `src/app/api/data/restore` | Round trip: export → wipe → restore gives identical counts |
| 13.3 | **Delete account** (password + `DELETE`; cascade + Storage objects + push subscriptions deactivated) | `src/app/api/account/delete` | Integration: no rows left for the user; Storage delete called |
| 13.4 | **Settings completion:** Diagnostics (last tick, last backup, job failures, AI usage), AI usage page, Data section, Account danger zone | `src/app/(app)/settings/*`, `src/app/api/{diagnostics,ai-usage}` | Every Settings section from DESIGN §14.13 exists |
| 13.5 | **Backups (AD2):** `backup.yml` (manual trigger; `pg_dump` of `public` + Storage export; age encryption; 7-day artifact) + `POST /api/cron/backup-recorded`; runbook restore procedure | `.github/workflows/backup.yml`, `src/app/api/cron/backup-recorded`, `docs/RUNBOOK.md` | Workflow run on staging produces an encrypted artifact; Diagnostics shows the backup time; **restore drill** into a scratch project succeeds (DATABASE §18) |
| 13.6 | **Retention complete:** upkeep rules for every table in DATABASE §16 | `src/server/jobs/upkeep.ts` | Integration with a fixed clock for each rule |

**Dependencies:** Phases 5–12. **Database changes:** none new (retention rules only). **API changes:** API §7.18, §7.2 diagnostics/AI usage, §9 backup-recorded. **Tests:** export/restore round trip, deletion leaves no rows, retention with a fixed clock, restore drill.
**Phase done when:** FR-DAT-01/02 pass, the restore drill is recorded in the runbook, and Diagnostics reflects real job and backup state.
**Phase 13 outcome notes (10 Dec 2026; built, owner steps pending):**
- **Export and restore (13.1–13.2):** schema-versioned JSON of every user table except sign-in secrets, devices, tokens, idempotency keys and job runs; a test keeps the list in step with the database. Restore is all-or-nothing, same schema version only, and refuses any reference to a row outside the file; other sessions are signed out.
- **Delete account (13.3):** password + typed DELETE; cascade, then Storage pictures removed.
- **Settings (13.4):** Data & account, Diagnostics, AI usage, Pillars (rename + reorder), Imports & mappings link: every DESIGN §14.13 section exists. Board alert when the scheduler runs and no backup was recorded in 35 days.
- **Backups (13.5):** `backup.yml` (manual; stage or production; pg_dump + Storage, age-encrypted, 7-day artifact) and `POST /api/cron/backup-recorded`. RUNBOOK §4 has the setup and the restore drill.
- **Retention (13.6):** every DATABASE §16 rule now runs in upkeep (rankings and ranking feedback added).
- **E2E:** `p13-settings` (export → restore in the browser, pillar order, typed confirmations).
- **Owner steps still open:** create the age key and GitHub secrets (RUNBOOK §4.1), run the backup on stage, and do the restore drill (RUNBOOK §4.3), recording it there.

---

## Phase 14: Hardening, contract migration and release
**Goal:** MVP quality gates met, then cutover to `life.wishveshujawane.in` (PRD §13.1, D9, D14).

| # | Task | Done when |
|---|---|---|
| 14.1 | **Contract migration (PD1):** drop any leftover v1 tables or columns; remove unused v1 code paths (e.g. `/backlog` hidden but kept per D7) | Schema equals DATABASE.md exactly (drift check); schema guards pass |
| 14.2 | **Accessibility pass:** axe on every page in both themes; manual keyboard + NVDA + TalkBack run for J1, J2, J4, J5, J7 | No serious or critical issues; findings fixed or logged |
| 14.3 | **Security review:** auth, tokens, ingest, cron endpoints, RLS, AI action pipeline, logging redaction; `npm audit` | Review recorded; critical/high findings fixed |
| 14.4 | **Performance:** Board p95 ≤ 2 s on a Pixel-class profile over a throttled 4G connection (staging) | Measured and recorded; index or query fixes only where measured |
| 14.5 | **Stage rehearsal:** full onboarding with the owner's real Life-Board backup, profile, Finance Clarity CSV and planner sync on the **stage** website; check imported data against the sources | Owner signs off that data matches (PRD §13.1 cutover condition) |
| 14.6 | **Production go-live:** create the Supabase production project (RUNBOOK §2 steps, production variant); set production env vars in Vercel; run migrations from CI; fresh production onboarding with real data; scheduler on; first manual backup. The previous v1 production database is kept read-only until the owner retires it | Board used for real; first backup recorded |
| 14.7 | **Domain cutover** (PRD §13.1): `life.wishveshujawane.in` → PLOS; `plos.cloud101.in` redirects; `APP_URL`/push origin updated; planner "PLOS URL" updated; Life-Board repo archived with its last backup | The new domain serves PLOS; planner sync works against it; push works after re-subscribing |
| 14.8 | **Success-criteria tracking set up** (PRD §16): queries or Diagnostics cards for the adoption, AI and finance metrics | The metrics are visible for the 8-week evaluation |

**Phase done when:** every PRD §15.1 MVP item is delivered, PRD §16 measurement has started, and the Life-Board is retired.

**Phase 14 outcome notes (11 Dec 2026):**
- **Go-live (14.6–14.7, owner):** production runs on `life.wishveshujawane.in` from `main` (PR #5) and is in daily use. The smoke check passes 9 of 9 (database up, functions in Mumbai `bom1`). `plos.cloud101.in` was later disconnected (see the wrap-up below).
- **Portkey (Phase 10 owner check):** set up and in use in production (owner, 11 Dec 2026).
- **Security review (14.3):** done by the owner.
- **Success metrics (14.8):** Settings → **Success metrics** (`GET /api/metrics`) shows every PRD §16 metric with its target, the current figure, a week-by-week strip and On target / Below target / Not enough data / Outside the app. The 8 weeks run from the IST day the production account was created. Day counts use 7-day weeks from that day; reviews and business KPIs use the calendar weeks whose Sunday is in the window; only finished weeks are judged. Three facts the app didn't keep are now recorded (migration `202612111700_success_metrics`, export schema version follows it): the first home-page open per day (`daily_entries.board_opened_at`), the tasks shown in Do now / Today (`daily_entries.suggested_task_ids`, because rankings are overwritten and kept 30 days) and when a pending memory was decided (`ai_memories.decided_at`). These three count from this deploy on. Speed, privacy and regression metrics show as measured outside the app.
- **Not recorded yet:** 14.5 (stage rehearsal sign-off).

**Phase 14 wrap-up (11 Dec 2026, later the same day):**
- **Domain (14.7):** the owner disconnected `plos.cloud101.in` rather than redirecting it; only `life.wishveshujawane.in` serves PLOS.
- **Speed (14.4):** after the Mumbai region move the owner reports the app is significantly faster in daily use. No throttled-4G p95 number is recorded; Settings → Success metrics lists Board speed as measured outside the app.
- **Contract migration (14.1):** `202612112000_contract` drops `goals.milestones` and `users.ai_provider` and renames the v1 `BacklogItem` table to `backlog_items` (snake_case, `timestamptz`, rows kept; now in the data export). The drift check passes, so the schema equals DATABASE.md. **Deploy order:** approve the migration only after Vercel shows the new build Ready (RUNBOOK §6), because the previous build still selects the dropped columns.
- **Accessibility (14.2):** new E2E sweep `q2-a11y-sweep` opens every page (32 routes plus project, business and person details) in the light and the dark theme and fails on any serious or critical axe finding. It found two issues, both fixed: the Chat landing had no page heading (an `sr-only` "Chat" h1 now; an open conversation's title stays the h1), and the light theme's accent eyebrow on the Board's hero card fell to 4.0:1 over the decorative glow (light `--accent` darkened from `#1b7a5a` to `#166b4c`, ≥ 4.9:1). The manual keyboard, NVDA and TalkBack run for J1, J2, J4, J5 and J7 stays with the owner.

---

## Future upgrades (after MVP, owner-requested; not scheduled)
Out of scope until the owner schedules one. Each needs PRD/ARCHITECTURE/DATABASE/API updates and an ADL entry when it is picked up. F1–F6 were picked up and built on 10 Dec 2026 (ADL #49). F7–F10 come from `Ideas.md` and were scheduled by the owner on 9 Dec 2026, in the order F10, F8, F7, F9. All four were built on 9 Dec 2026 (ADL #50).

| # | Upgrade | Notes |
|---|---|---|
| F1 | **Change the AI model from the app** (owner request, 9 Dec 2026) | A model picker in Settings → AI, so the model can be changed without editing `AI_MODEL` in Vercel and redeploying. The saved choice overrides `AI_MODEL`, which stays as the default. Before saving, a short test call checks the model; the previous model stays if it fails. Only Portkey model-catalog slugs are allowed, and keys stay in Portkey. `ai_usage.model` already records which model answered. **✅ Done 10 Dec 2026** (`d096cbb`, `4782b34`, ADL #49): Settings → AI model; `users.ai_model`; `GET/PUT /api/ai/model` |
| F2 | **Archive old chats automatically** (owner request, 9 Dec 2026) | Plan first: the age limit (days since `chat_sessions.updated_at`), whether pinned chats are skipped, and how it runs (a scheduled job in the Phase 12 registry, recorded in `job_runs`). Archiving means setting `chat_sessions.archived_at` (DATABASE §9.1), which hides the chat from the list but keeps it, so it can be restored. PRD §12 keeps chats "until you delete them", so deleting chats automatically needs a PRD change approved by the owner. Procedure goes in `docs/RUNBOOK.md`. **✅ Done 10 Dec 2026** (`28ccfcb`, ADL #49): daily `chat_archive` job archives chats idle for 120 days (pinned skipped); Chat → Archived chats → Restore |
| F3 | **Plan my day: loading state on Enter** (owner request, 9 Dec 2026) | When planning the day for the first time, pressing Enter gives no feedback while the plan is created. Show a Skeleton shimmer (DESIGN §8) until it finishes. **✅ Done 10 Dec 2026** (`fa1ff1b`): skeletons while the day loads and tasks are placed; Add shows a spinner |
| F4 | **Plan my day: set a task's time** (owner request, 9 Dec 2026) | There is no field for a task's time or duration, so every task gets the 5-minute default. Add a time/duration input when adding a task. **✅ Done 10 Dec 2026** (`fa1ff1b`): optional Minutes field (duration only, 1–720) |
| F5 | **Plan my day: new task added as already checked** (owner-reported bug, 9 Dec 2026) | Pressing Enter adds the task with its checkbox ticked. New tasks must start unchecked. Fix with a failing test first (AGENTS §14.1). **✅ Done 10 Dec 2026** (`fa1ff1b`): new tasks start unticked; p7 E2E covers it |
| F6 | **Loading states everywhere** (owner request, 9 Dec 2026) | Every action that waits on the server shows a loading icon or shimmer (Skeleton, Button loading state) so it's clear something is processing (DESIGN §10). Audit all pages and mutations. **✅ Done 10 Dec 2026** (`5fef145`): Button loading on every server action, scoped to the pressed row; SkeletonRegion replaces plain "Loading…" text |
| F7 | **Checkable "done" criteria for goals** (owner request from `Ideas.md` #1, 9 Dec 2026; build order 3) | Goal milestones become criteria that can each be ticked met or open (new `goal_criteria` table; existing `goals.milestones` move across as open criteria, then the column is dropped in a later contract step, DATABASE §17.1). Goals show "criteria met / total" next to progress. When every criterion is met, a nudge suggests marking the goal done. Business stages already have exit checklists and the "stage checklist complete" nudge (FR-BIZ-02, PRD §8.6), so they need no change. **✅ Done 9 Dec 2026** (`a5193bf`, ADL #50): Goals → row menu → Criteria; `goal_criteria`; `goal_criteria_met` nudge |
| F8 | **Show the evidence behind every suggestion** (owner request from `Ideas.md` #2, 9 Dec 2026; build order 2) | PRD principle 4. Each ranked item stores its ranking factors (urgency, importance, pillar neglect, time fit, effort) and a link to its source. Do now and Today items get a "Why am I seeing this?" panel that explains each factor in plain words and links to the task, goal, key date or alert behind it. No new AI calls. **✅ Done 9 Dec 2026** (`cccd58f`, ADL #50): Board → info icon on Do now / Today items |
| F9 | **Learn from every weekly review** (owner request from `Ideas.md` #3, 9 Dec 2026; build order 4) | When a review is finalised, the AI proposes 1–3 lessons (what worked, what pulled you off track, patterns across recent weeks). Lessons are saved as memories (PREFERENCE or CONTEXT, linked to a pillar, source REVIEW) that **wait in Memory review until approved**. Approved lessons are used in the next review draft, in the AI wording of Board reasons and in chat (through normal memory retrieval). Rule-based fallback: no lessons when AI is off. **✅ Done 9 Dec 2026** (`098a8f9`, ADL #50): lessons appear in Approvals after a review is finalised |
| F10 | **System health ("Doctor") page** (owner request from `Ideas.md` #4, 9 Dec 2026; build order 1) | Settings → Diagnostics becomes **System health**: one row per check, marked OK, warning or off, each with a fix hint. Checks: Finance Clarity import age, Master Planner sync age, scheduled jobs (last tick, failures), AI gateway (configured, last call outcome), email (configured), database backup age, pending approvals and memories waiting for review. Features that are switched off show "Off", not an error. AI usage stays on its own page. **✅ Done 9 Dec 2026** (`f324485`, `766b909`, ADL #50): Settings → System health |

---

## Autopilot R2a (owner-scheduled 11 Dec 2026; from `Ideas.md` #5–#7)
The owner chose all four recommended options: plan a goal on demand **and** automatically when an AI-proposed goal is approved; plans may contain criteria, repeating tasks, habits and dated milestones; habits get days of the week and a time; the AI may propose routine changes through Approvals (the one setting it may touch).

| # | Item | Status |
|---|---|---|
| R2a.1 | **Habits for every pillar + schedule** (FR-HAB-02): `habits.days_of_week`, `habits.time_min`; `habit.create` action (tier 2); habit form and row; chat can propose habits | ✅ Done 11 Dec 2026 |
| R2a.2 | **Goal planner** (FR-GOL-04): `POST /api/goals/:id/plan`, "Plan this goal", auto-plan after an approved `goal.create`; `goal_criterion.create`; `task.create` gains `goalId`, `repeatRule`, `estimateMin`; source `GOAL_PLAN` | ✅ Done 11 Dec 2026 |
| R2a.3 | **Routine designer** (FR-PLN-11): `POST /api/planning/templates/suggest`, Settings → Profile & routine → Suggestions; `routine.block` (add or move, never delete; re-checked on approval); source `ROUTINE`; rule-based fallback for timed habits | ✅ Done 11 Dec 2026 |

**Outcome notes (11 Dec 2026):** migration `202612112100_autopilot_r2a` (two `SourceType` values, two habit columns with CHECKs; additive, so approve it straight away). AI features `goal_plan` and `routine_suggest` (large model, 1,500-token context). Unit tests for the plan rules, routine rules, habit weekdays and tiers; integration `autopilot.test.ts` (plan → approve each item, re-plan expiry, auto-plan on approval, fallbacks, re-check on approval, habit schedule); E2E `r2a-autopilot` (plan a goal and approve a criterion, routine suggestion approved and shown on Saturday, habit days and time). The ownership sweep clears rate limits per route, because two more AI routes share the 20-an-hour limit.

---

## R3: Android app (owner-scheduled 17 Dec 2026, PRD D15, ADL #55)
A native Android app in `plos-mobile/` that works offline and syncs with the same API (PRD §7.22, ARCHITECTURE §19). The phases, tasks and owner setup are in [MOBILE-APP-PLAN.md](MOBILE-APP-PLAN.md).

| # | Phase | Status |
|---|---|---|
| M0 | Documents and decisions | ✅ Done 17 Dec 2026 |
| M1 | Server changes: Android sign-in, bearer sessions, version gate, idempotency, FCM, update endpoints | Code complete 18 Dec 2026 (migrations `202612172330_session_kind`, `202612180130_push_kind`); security review done, its two low findings fixed. Still open: the database tests have only run in CI once `stage` is pushed, and the update endpoints' first real check needs `GITHUB_RELEASES_TOKEN` on stage (RUNBOOK §8.3) |
| M2 | App foundation, sync engine, CI and first APK, in-app update | Code complete 18 Dec 2026, not yet checked on the phone. Done: project on Expo SDK 58, shared-import bridge and lint guard, generated design tokens, API client, first components, sign-in with Keystore storage, CI checks, the signed APK and its release (first APK installed by the owner), and the offline engine: encrypted database, saved query cache, queue of waiting changes with temporary ids, retries and sync issues, sending when online; and the in-app update: update notice on the start screen, About with Check for updates, download with progress and Cancel, SHA-256 check, Android installer hand-off, and the Update required screen. Then the shell: tabs Board · Today · Capture · Chat · More with the More sheet, app bar with the waiting chip, the offline and sync-issues page banners, Capture to the Inbox (works offline), toasts, and Settings with This phone (Sync, Sync issues, About) and Sign out. Board, Today and Chat show what arrives in M3 and M5. Then the background task: sends waiting changes and checks for updates about every 15 minutes at best. Open: Keep mine in Sync issues (with the first autosaved document, M3). Phone testing: the stage site was switched off by Vercel (402) until 20 Dec 2026, when PLOS moved to its own Vercel account (ADL #57). 21 Dec 2026: the Android build is green again (it had failed since 18 Dec on the shared packages in CI, the widget's first layout and the Kotlin `in` package, ARCHITECTURE §19.3, §19.6a, §19.9); the owner installed the build for the new stage address and signed in. The phone checks in RUNBOOK §9.2 are next |
| M3 | Daily loop | Code complete 18 Dec 2026, not yet checked on the phone. Done: Inbox (New and Parked; park and delete work offline, To task and To project idea online), with the waiting-changes overlay every module reuses; Tasks (the Today tab: six views, filters, grouped by due date, done with Undo, new task, details with subtasks, delete; all offline except the AI badge's Why and Undo); Journal and the daily check-in (autosave offline, block editor per DESIGN §17.3, Keep mine for conflicts); the Board (One Thing and task ticks offline; alerts, snooze and not relevant online); Approvals (approve, edit then approve, reject with a 10 s Undo, all offline); Habits (ticks today and the last 7 days offline; new, edit, archive and delete online); Planning (blocks ticked and edited offline; day type, new block, schedule a task, fill and re-plan review online); Plan your day (online-only, with the brief, four steps and Skip) |
| M4 | Life modules | Code complete 18 Dec 2026, not yet checked on the phone. Done: the shared edit overlay (lib/sync/overlay.ts); Projects (by stage with the Focus now warning, detail with open tasks and milestones; edits offline, new and delete online); Goals (by pillar with status, progress and criteria; progress, done, archive, rename and criteria ticks offline; new, delete, criteria add or remove and the AI planner online); Health (check-in and doses offline; trends as a table; medicines and checkups online); Finance (overview, transactions, budgets, investments and loans from the saved copy; loan terms and the CSV import with Android's file picker online); Relations (people with key dates and last contact; contacts logged offline); Businesses (list with the second-income line, detail with KPIs and next steps); Learning; Pillar pages; Focus and visions (pictures are added on the web) |
| M5 | Reflect, AI and settings | Code complete 18 Dec 2026, not yet checked on the phone. Done: Chat (the Chat tab: streamed replies with the tool being used, action chips with Undo, Retry for a failed reply, Stop; chats with persona, pin, archive, delete; online-only, saved history offline); Weekly review (start this week's, the week's numbers, a step per pillar with the AI draft, score and Now/Target/Next, next week's focus, finalise; online-only, saved reviews offline); Memory (search, filters, pin, edit, never remember, delete, add, Let AI learn from journal); About me (sections with facts, summary and My notes saved with their version, history and restore, life events, Refresh profile); every Settings section in the web's groups (Profile & routine with suggestions, Pillars, AI model, AI usage, Connections, System health, Success metrics, Notifications with quiet hours and devices, Data & account with delete); setup (the five steps, offered on the Board until finished). All online-only, the last copy shown offline. Day-template blocks, export and restore stay on the web |
| M6 | Notifications | Code complete 18 Dec 2026, not yet checked on the phone. Done: reminders set on the phone for the six timed types, by the shared rules a week ahead (quiet hours, check-in and review skips, checkup and key-date lead days, unrecorded doses), rebuilt after syncs, after Notifications settings are saved and in the background task; the permission notice and Android's dialog once a type is on, the blocked notice with Open Android settings; this phone registered as an FCM device while allowed and removed when not, or on sign-out; a tapped notification opens its screen; Firebase in the APK when CI has its file (RUNBOOK §8.4) |
| M7 | Native extras | Code complete 18 Dec 2026, not yet checked on the phone. Done (packages approved, ADL #56): App lock in Settings → This phone (fingerprint or face, locks on opening and after 5 minutes away, its own window above any sheet, disabled without a screen lock); Share into PLOS (text and links open Capture filled in, offline too; a CSV opens the import at its preview, online); the home-screen widget, 4 × 2 (One Thing, the block now and next, tap opens the Board; refreshed from the Board and by the background task; cleared on sign-out). The generated Android project was checked locally with expo prebuild (share filter, widget receiver, biometric permissions) and deleted |
| M8 | Hardening | In progress 18 Dec 2026. Done: text follows Android's font size up to 200% (AppText, Field); a root error boundary with the shared error state; every touchable has a TalkBack role and name; links for the Board, Plan your day, About me, setup and Settings sections open in the app (a tapped morning brief opens Plan your day); RUNBOOK §9, the checklist before using the app; Maestro journeys (sign in and the Board, capture offline then sync, Settings sections) and the journeys job that runs them on an emulator with each new APK, skipped until the stage test-account secrets exist (RUNBOOK §8.9). Security review of the app: no findings. Open, needing the stage website: the journeys' first run, start-up time and the TalkBack check on the phone |

---

## Dependency overview

```
P0 Repo prep ─▶ P1 Platform upgrade ─▶ P2 Foundations ─▶ P3 Auth ─┬─▶ P4 Shell & components ─┐
                                                                  └─▶ P5 Core model ◀────────┘
P5 ─▶ P6 Do modules ─▶ P7 Planning ─▶ P8 Board
P5/P6 ─▶ P9 Finance ─┐
P6–P9 ─▶ P10 AI brain ─▶ P11 Reflect, life modules, onboarding ─▶ P12 Notifications ─▶ P13 Data & ops ─▶ P14 Release
```

---

## Recommended first task

**Phase 0, task 0.1: git hygiene**, done together with the owner:
1. The owner confirms the role of `production-main`, and decides what to do with the uncommitted edits in `.github/agents/Agent Builder.agent.md`, `PLOS.code-workspace` and the new `Agent Notion Integration.agent.md`.
2. Set `origin` to `https://wishvesh-ujawane@github.com/wishvesh-ujawane/PLOS.git`; confirm `git config --local user.email` = `wishvesh.ujawane@gmail.com` and `user.name` = `Wishvesh Ujawane`; run a non-interactive `git fetch`.
3. Create the branch `docs/v2-source-of-truth` from an up-to-date `main`.

It is first because every later task depends on safe commits and pushes under the correct identity, and it changes no application code.

**Then immediately task 0.2:** add the six approved documents and ADL entries #40+ in a docs-only pull request. From that point on, every coding agent works from the repo's own source of truth.
