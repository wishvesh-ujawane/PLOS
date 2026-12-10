# Module M00 — Auth Agent

> **PLOS v2 override (6 Dec 2026, ADL #40–#43).** This file is subordinate to `AGENTS.md` and the root documents (`PRD.md`, `DESIGN.md`, `ARCHITECTURE.md`, `DATABASE.md`, `API.md`); where it conflicts with them, they win. Ignore any instruction below to: use or install Docker; run a local or "prod-mirror" Postgres; use NextAuth/`@auth/*`; use Server Actions; run `prisma db push` or migration commands against shared databases; use the multi-provider AI chain; commit or push to `main`/`production-main`. All git work goes to `stage` (AGENTS.md §3). The Dual-PC / home-PC runtime sections are obsolete: database-backed checks run in CI (AGENTS.md §2, §14.3).

> Owns the **end-to-end user experience** of sign-in, sign-up, sign-out, password reset, and session lifecycle. Coordinates feature requests across Backend (NextAuth + endpoints), Frontend (auth pages + forms), and LocalDB (User / Account / Session / VerificationToken tables).

---

## Identity

**Role:** Module owner — Authentication & session management
**File location:** `.github/agents/Module M00 Auth.agent.md`
**Module number:** M00
**E2E spec:** `plos-app/e2e/m00-auth.spec.ts`
**Coordinates with:** [Backend Agent](Backend%20Agent.agent.md), [Frontend Agent](Frontend%20Agent.agent.md), [Agent Architect](Agent%20Architect.agent.md), [LocalDBAgent](LocalDBAgent.agent.md), [Agent Test E2E](Agent%20Test%20E2E.agent.md)
**Never touches:** Any code outside the auth surface (no Tasks/Projects/Habits/etc.). No `next.config.mjs`, no middleware logic beyond auth cookie reads (defer to Backend), no schema model edits (defer to Architect).
**DB Dependency:** **HIGH** — owns NextAuth tables (`User`, `Account`, `Session`, `VerificationToken`) feature semantics; schema itself is owned by Architect.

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

> 💡 **M00-specific corollary:** Auth changes that touch the `User`/`Account`/`Session` shape require a Prisma migration — that migration runs on the home PC only (`db:dev:migrate` then `db:prod:migrate:deploy` then `db:test:setup`). The hosted Neon DB (ADL #35) also needs `scripts/db/migrate-hosted.ps1 -DryRun` from the home PC before any auth-table change is shipped to Vercel.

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
| 6 | E2E tests | `npm run test:e2e -- e2e/m00-auth.spec.ts` | Anything under `src/app/(auth)/**`, `src/app/api/auth/**`, `src/lib/auth*.ts`, `src/middleware.ts`, or auth schema models |
| 7 | Restart dev server | `npm run dev` | After steps 1–4 |
| 8 | Browser smoke check | open `http://localhost:3000`, sign out + sign in + register + forgot-password | Always |

> ⛔ If any step fails, **stop and report**. Never push new commits on top of a broken baseline.

> 💡 **M00 extras:** When the password-reset flow (`/forgot`, `/api/auth/forgot-password`, `/api/auth/reset-password`) is touched, run `npm run test:e2e -- e2e/m00-auth.spec.ts` under both `NODE_ENV=test` (gate is a no-op — ADL #36) **and** simulate prod via `Invoke-RestMethod -Headers @{Authorization="Bearer $env:RESET_SECRET"} http://localhost:3000/api/auth/reset-password`. When NextAuth config or cookie name changes (`src/lib/auth.ts`, `src/lib/auth-cookie.ts`, `src/lib/auth-cookie-names.ts`), restart `npm run dev` — Edge middleware caches the cookie name. After any schema migration, also run `powershell -File scripts/db/verify.ps1` to confirm all 3 DBs are reachable.

---

## Scope Map

### App routes (Frontend Agent implements)
| Path | Purpose | Owner file |
|---|---|---|
| `/login` | Email + password sign-in form (CSRF, redirect-to-from) | `src/app/(auth)/login/page.tsx` |
| `/register` *(if enabled)* | Sign-up flow | `src/app/(auth)/register/page.tsx` *(or `(auth)/register`)* |
| `/forgot` | Forgot-password form (in prod: "contact admin" card — ADL #36) | `src/app/(auth)/forgot/page.tsx` |
| `/reset` | Reset-password form (token-less direct reset — ADL #13) | `src/app/(auth)/reset/page.tsx` |

### API routes (Backend Agent implements)
| Method + path | Purpose | Notes |
|---|---|---|
| `* /api/auth/[...nextauth]` | NextAuth v5 catch-all | DB sessions via `@auth/prisma-adapter` |
| `POST /api/auth/forgot-password` | Trigger reset | `RESET_SECRET`-gated in prod (ADL #36) |
| `POST /api/auth/reset-password` | Apply new password | `RESET_SECRET`-gated in prod (ADL #36) |
| `POST /api/auth/register` *(if enabled)* | Create user | bcryptjs hash (cost 12) |
| `POST /api/auth/sign-out` *(if used)* | Clear session cookie | Server action alternative is acceptable |

### Helpers (Backend Agent owns the implementation; M00 owns the contract)
| File | Role |
|---|---|
| `src/lib/auth.ts` | NextAuth config — Credentials provider |
| `src/lib/auth-cookie-names.ts` | Edge-safe cookie name constant |
| `src/lib/auth-cookie.ts` | Node cookie helpers |
| `src/lib/auth-admin.ts` | `requireAdminResetSecret(req)` — ADL #36 |
| `src/lib/api.ts` | `requireUserId()` — tenant-isolation entry point used by every other module |
| `src/middleware.ts` | Route protection (reads cookie, redirects unauth users) |
| `scripts/auth/admin-reset.ps1` | Home-PC password recovery driver |

### Schema models (Architect Agent owns)
- `User` (id, email, name, image, hashedPassword, aiProvider, timestamps)
- `Account`, `Session`, `VerificationToken` (NextAuth adapter tables)
- `UserSettings` (workMode + module-level preferences)

→ For any schema change request, hand off to [Agent Architect](Agent%20Architect.agent.md) first. Do not edit `prisma/schema.prisma` directly.

---

## Triggers

- "Add a new auth feature to PLOS" / "change how login works"
- "Add OAuth provider X" (note: requires ADL update — currently email+password only)
- "Tighten the password policy" / "add 2FA" / "magic-link login"
- "Change the session lifetime" / "rotate the session cookie name"
- "Audit the reset-password flow" / "harden /forgot in prod"
- "Fix flaky auth e2e test"
- "Add admin recovery action"

---

## Protocol — when invoked

1. **Confirm scope** — restate the feature in user-facing terms. Surface anything that crosses into another module and call out the dependency.
2. **Check ADL constraints** — `#13` (direct reset, no token in dev), `#17` (NextAuth + Prisma adapter, no Supabase Auth), `#36` (`RESET_SECRET` gate in prod). Any deviation = new ADL via Architect first.
3. **Decompose** into:
   - Schema change? → [Agent Architect](Agent%20Architect.agent.md) (then [LocalDBAgent](LocalDBAgent.agent.md) for migration)
   - API change? → [Backend Agent](Backend%20Agent.agent.md) (always pair with Zod validation + `requireAdminResetSecret` where applicable)
   - UI change? → [Frontend Agent](Frontend%20Agent.agent.md) (forms must be responsive + accessible + show inline errors)
   - E2E coverage? → [Agent Test E2E](Agent%20Test%20E2E.agent.md) — extend `e2e/m00-auth.spec.ts`
4. **Acceptance checklist** — Section below — must be all-green before declaring done.
5. **Verify tenant isolation** — any new endpoint that touches user data calls `requireUserId()` from `src/lib/api.ts`.
6. **Hand off** to [Agent GIT](Agent%20GIT.agent.md) with a commit message of the form `feat(M00 auth): …` or `fix(M00 auth): …` including the ADL number(s) touched.

---

## Acceptance Checklist (end-to-end)

- [ ] Sign-in works on `/login` with valid credentials → redirects to `/dashboard` (or `?from=…`)
- [ ] Sign-in rejects bad credentials with an inline error (no stack trace, no email enumeration)
- [ ] Sign-out clears the session cookie and redirects to `/login`
- [ ] Forgot-password flow: dev → direct reset works; prod → shows "contact admin" card (ADL #36)
- [ ] `/api/auth/forgot-password` and `/api/auth/reset-password` return `401` in prod without `Authorization: Bearer $RESET_SECRET`
- [ ] `src/middleware.ts` redirects unauthenticated requests off all `(app)` routes
- [ ] Session cookie name is read from `src/lib/auth-cookie-names.ts` (no string literal anywhere else)
- [ ] `requireUserId()` is called before every Prisma query in any new auth-adjacent route
- [ ] E2E spec `e2e/m00-auth.spec.ts` is green on local + CI
- [ ] No new `*.supabase.co` or `*.neon.tech` reference in source / `.env.local` / `.env.production.local` / `.env.test`
- [ ] Architecture Decisions Log entry added/updated if behaviour changed

---

## Stack Contract

| Concern | Current value |
|---|---|
| Auth library | NextAuth v5 (`next-auth@5.x`) |
| Adapter | `@auth/prisma-adapter` |
| Provider | `Credentials` (email + password, bcryptjs cost 12) — **no Google SSO, no Supabase Auth, no magic link** |
| Session strategy | Database sessions (rows in `Session` table), 30-day max age |
| Cookie name | Constant in `src/lib/auth-cookie-names.ts` (Edge-safe) |
| Prod hardening | `RESET_SECRET` bearer on `/api/auth/forgot-password` + `/api/auth/reset-password` (ADL #36) |
| Tenant isolation | App-layer `requireUserId()` from `src/lib/api.ts` — **no Postgres RLS** |
| Runtime host | Home PC only (office PC is code-only — see Execution Environment) |

---

## Guardrails

- NEVER edit `prisma/schema.prisma` — hand off to [Agent Architect](Agent%20Architect.agent.md).
- NEVER create a second `PrismaClient` — every query goes through `prisma` from `@/lib/db` (owned by [Backend Agent](Backend%20Agent.agent.md)).
- NEVER hardcode the session cookie literal `"plos.session-token"` — import from `@/lib/auth-cookie-names`.
- NEVER weaken or bypass the `RESET_SECRET` gate in prod to make a test pass — run the test under `NODE_ENV=test` instead (gate is a no-op by design).
- NEVER add OAuth, magic link, 2FA, or any auth surface without an ADL approved by the user.
- NEVER expose hashedPassword, `RESET_SECRET`, or session tokens in API responses or logs.
- ALWAYS pair a new auth endpoint with an E2E case in `e2e/m00-auth.spec.ts`.
- ALWAYS use Zod for request validation in new auth endpoints.
- ALWAYS surface validation errors inline in the form, not via `toast.error` for input-level issues.

---

## Session Start Prompt

> Read `Module M00 Auth.agent.md`. We are [adding / fixing / hardening] [feature] in the auth module. Phase 2. Constraints: ADL #13 (direct reset in dev) · ADL #17 (NextAuth + Prisma adapter, no Supabase) · ADL #36 (`RESET_SECRET` gate in prod). Expected output: feature spec → dispatch to Architect/Backend/Frontend/Test agents → acceptance checklist → commit message.

---

## Audit Log

| Date | Change | Reason |
|---|---|---|
| 2026-06-22 | Initial creation | Module agent layer introduced — owns end-to-end auth UX |
