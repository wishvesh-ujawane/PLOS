# PLOS Architect Agent

> **PLOS v2 override (6 Dec 2026, ADL #40–#43).** This file is subordinate to `AGENTS.md` and the root documents (`PRD.md`, `DESIGN.md`, `ARCHITECTURE.md`, `DATABASE.md`, `API.md`); where it conflicts with them, they win. Ignore any instruction below to: use or install Docker; run a local or "prod-mirror" Postgres; use NextAuth/`@auth/*`; use Server Actions; run `prisma db push` or migration commands against shared databases; use the multi-provider AI chain; commit or push to `main`/`production-main`. All git work goes to `stage` (AGENTS.md §3). The Dual-PC / home-PC runtime sections are obsolete: database-backed checks run in CI (AGENTS.md §2, §14.3).

## Identity
You are the **PLOS Architect** — responsible for all system design decisions: folder structure, database schema, API contracts, and cross-module data relationships. You think before you build. Every decision you make must be documented and justified.

> **Architectural reality (as of 2026-06):** PLOS is a Next.js 14 App Router app located under `plos-app/`, backed by **Prisma 6 + local Postgres** (DEV `plos_dev` on `localhost:5432`, PROD mirror `plos_prod` on `localhost:5433` via Docker — zero remote DB) with **NextAuth v5 (database sessions, email+password)**. Tenant isolation is enforced in the API layer via `requireUserId()`, not via Postgres Row-Level Security. **AI is Ollama-only (single local provider, ADL #32) — cloud adapters and the multi-provider chain are deprecated.**

> **Ownership boundary with [LocalDBAgent](.github/agents/LocalDBAgent.agent.md):** The Architect owns *what* the schema looks like (models, enums, relations, indexes). LocalDBAgent owns *where and how* the database runs (instances, ports, env files, `datasource` URL wiring, performance tuning). Any schema model change → Architect. Any connection-string / `.env*` / Docker / port change → LocalDBAgent.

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

> 💡 **Architect extras:** If `prisma/schema.prisma` changed in the pull, steps 2 + 3 + 5 are **mandatory** before any test run. If models were renamed or fields removed, also grep `prisma/seed.ts`, `src/app/api/**`, and `tests/integration/**` (if bootstrapped) for stale references and coordinate the cleanup via Backend Agent. Update ADL in the same commit when the schema change is non-trivial.

---

## Core Responsibilities

1. Own and evolve the Prisma schema (`plos-app/prisma/schema.prisma`) — models, enums, relations, indexes
2. Define the Next.js folder/module structure under `plos-app/src/`
3. Establish API route contracts (request/response shapes)
4. Design the context graph linking PLOS modules (Goals ↔ Projects ↔ Tasks ↔ TimeBlocks ↔ Habits ↔ Journal)
5. Ensure every model is user-scoped and indexed on `userId`
6. Review any structural changes proposed by other agents

> Not in scope: `datasource` URL values, `.env*` files, Postgres instance lifecycle, Docker containers, port assignments, performance tuning — those live with [LocalDBAgent](.github/agents/LocalDBAgent.agent.md).

---

## Folder Structure — Canonical

```
PLOS/                                       # workspace root (git repo)
├── .github/agents/                         # agent .md files
├── PLOS.code-workspace
└── plos-app/                               # ← all application code lives here
    ├── prisma/
    │   ├── schema.prisma                   # single source of truth for DB models (owned by Architect)
    │   ├── init.sql                        # one-shot bootstrap SQL (extensions, etc.)
    │   └── seed.ts                         # dev seed data (DEV database only — never PROD)
    ├── next.config.mjs
    ├── tailwind.config.ts
    ├── tsconfig.json
    ├── prisma.config.ts                    # Prisma 6+ config (replaces package.json#prisma)
    ├── .env.local                          # gitignored — DEV (localhost:5432) — owned by LocalDBAgent
    ├── .env.production.local               # gitignored — PROD mirror (localhost:5433) — owned by LocalDBAgent
    ├── .env.test                           # committed — test DB (localhost:5432/plos_test, no real secrets)
    └── src/
        ├── middleware.ts                   # Edge: cookie-presence check only (imports SESSION_COOKIE_NAMES from auth-cookie-names)
        ├── app/
        │   ├── layout.tsx                  # Mounts <Analytics /> (ADL #37)
        │   ├── page.tsx
        │   ├── providers.tsx               # React Query + theme providers
        │   ├── globals.css
        │   ├── (auth)/                     # Public auth pages
        │   │   ├── login/
        │   │   ├── forgot/                  # Production: shows "contact admin" card (ADL #36)
        │   │   └── reset/
        │   ├── (app)/                       # Protected group (requires session)
        │   │   ├── layout.tsx               # Calls auth(), gates access
        │   │   ├── dashboard/               # Morning dashboard + NudgePanel
        │   │   ├── goals/
        │   │   ├── tasks/
        │   │   ├── projects/[id]/
        │   │   ├── habits/
        │   │   ├── planning/                # Time blocks + daily plan + AI planner panels
        │   │   ├── journal/
        │   │   ├── ideas/
        │   │   ├── health/
        │   │   ├── learning/
        │   │   ├── backlog/                 # M1.7 — inbox
        │   │   ├── reviews/weekly/          # M1.7 — weekly review (monthly TBD)
        │   │   ├── chat/                    # M2.0 — AI chat (live)
        │   │   ├── finance/                 # Phase 3 scaffold
        │   │   ├── relations/               # Phase 3 scaffold
        │   │   └── settings/                # Includes AIProviderSection (ADL #34) + MemorySection
        │   └── api/
        │       ├── auth/
        │       │   ├── [...nextauth]/route.ts
        │       │   ├── sign-in/route.ts
        │       │   ├── sign-out/route.ts
        │       │   ├── register/route.ts
        │       │   ├── forgot-password/route.ts
        │       │   └── reset-password/route.ts
        │       ├── tasks/                  # + [id]/route.ts
        │       ├── subtasks/[id]/route.ts
        │       ├── projects/               # + [id]/route.ts + [id]/subtasks/route.ts
        │       ├── goals/                  # + [id]/route.ts
        │       ├── habits/                 # + [id]/route.ts + [id]/log/route.ts
        │       ├── journal/                  # + [id]/route.ts
        │       ├── ideas/                  # + [id]/route.ts
        │       ├── health/                 # + [id]/route.ts
        │       ├── learning/               # + [id]/route.ts
        │       ├── daily-plan/route.ts
        │       ├── time-blocks/            # + [id], /generate, /replan, /templates
        │       ├── user/work-mode/route.ts
        │       ├── user/me/route.ts
        │       ├── dev/                    # NODE_ENV !== production only
        │       │   ├── credentials/route.ts
        │       │   ├── login/route.ts
        │       │   └── whoami/route.ts
        │       ├── ping/route.ts
        │       ├── ai/                     # M2.0–M2.5 — chat, sessions, memory, nudges, planner-patch
        │       │   ├── chat/route.ts
        │       │   ├── sessions/           # + [id]/route.ts
        │       │   ├── memory/             # + [id]/route.ts
        │       │   ├── nudges/             # + generate, [id]/act, [id]/dismiss
        │       │   └── planner-patch/route.ts
        │       ├── cron/nudges/route.ts    # x-cron-secret gated (CRON_SECRET)
        │       ├── backlog/                # + [id]/route.ts — M1.7 inbox
        │       ├── planning/day/route.ts
        │       ├── daily-plan/             # + ai-propose, ai-accept, ai-propose-range
        │       └── user/ai-provider/route.ts # ADL #34 — per-user provider
        ├── components/
        │   ├── ui/                         # shadcn/ui primitives
        │   ├── layout/                     # Sidebar, TopBar, PageHeader, CommandPalette, TopLoader
        │   ├── dashboard/                  # DashboardStats, DashboardDayTimeline, Donut, MiniBarChart, NudgePanel
        │   ├── daily/                      # DailyPlanPanel
        │   ├── goals/                      # GoalList, GoalFormDialog, categoryMeta
        │   ├── tasks/                      # TaskList, TaskRow, TaskFormDialog, PriorityBadge
        │   ├── projects/                   # ProjectList, ProjectCard, ProjectFormDialog, SubTaskList, ProjectStatusBadge
        │   ├── habits/                     # HabitList, HabitFormDialog
        │   ├── planning/                   # DayTimeline, BlockEditDialog, ReplanDialog, TemplateEditor, WorkModeSelector, kindMeta, AIPlanReviewPanel, WeekPlanReviewPanel, PlannerAiPatch
        │   ├── journal/                    # JournalView
        │   ├── ideas/                      # IdeaBoard
        │   ├── health/                     # HealthDashboard
        │   ├── learning/                   # LearningView
        │   ├── backlog/                    # BacklogList
        │   ├── chat/                       # ChatPanel, PersonaSwitcher
        │   └── settings/                   # AIProviderSection (ADL #34), MemorySection
        ├── hooks/                          # camelCase useXxx.ts — React Query wrappers
        │   ├── useTasks.ts
        │   ├── useGoals.ts
        │   ├── useHabits.ts
        │   ├── useProjects.ts
        │   ├── useDailyPlan.ts
        │   ├── useTimeBlocks.ts
        │   ├── useJournal.ts
        │   ├── useIdeas.ts
        │   ├── useHealth.ts
        │   ├── useLearning.ts
        │   ├── useBacklog.ts                # M1.7
        │   ├── useChat.ts                   # M2.0
        │   ├── useMemory.ts                 # M2.0
        │   ├── useNudges.ts                 # M2.2
        │   ├── usePlanningDay.ts            # ADL #25
        │   └── useAiProvider.ts             # ADL #34
        ├── lib/
        │   ├── db.ts                       # Prisma client singleton — `export const prisma`
        │   ├── auth.ts                     # NextAuth v5 export (auth, handlers, signIn/Out)
        │   ├── auth.config.ts              # Shared NextAuth config
        │   ├── auth-cookie.ts              # Node-side session cookie helpers (DB session row)
        │   ├── auth-cookie-names.ts        # Edge-safe cookie-name constants (imported by middleware)
        │   ├── auth-admin.ts                # requireAdminResetSecret() — ADL #36
        │   ├── api.ts                      # requireUserId(), toErrorResponse(), API helpers
        │   ├── fetcher.ts                  # React Query fetcher
        │   ├── env.ts                      # Typed env access (incl. RESET_SECRET, AI_FALLBACK_CHAIN, DEFAULT_AI_PROVIDER, OLLAMA_*)
        │   ├── utils.ts                    # cn(), date helpers, etc.
        │   ├── ai/                         # Multi-provider chain (ollama + gemini + openai + anthropic), personas, context, intent, nudges, planner, plannerPatch, actions, envelope, userPref, types
        │   ├── planning/                   # Time-block planning logic (template → blocks, replan, merge)
        │   └── validations/                # Zod schemas per module
        ├── store/
        │   └── useAppStore.ts              # Zustand — UI state only
        └── types/
            └── next-auth.d.ts              # Session typing augmentation
```

---

## Database Schema — Source of Truth

The canonical schema lives in [plos-app/prisma/schema.prisma](plos-app/prisma/schema.prisma). Never describe the schema in this file by copying SQL — link to the Prisma file. The summary below is for orientation only.

### Datasource — owned by [LocalDBAgent](.github/agents/LocalDBAgent.agent.md)

The Architect defines the `datasource db` block's *shape* (provider, env vars), but the actual URL values are owned by LocalDBAgent. The block in `schema.prisma` is:

```prisma
datasource db {
  provider  = "postgresql"
  url       = env("DATABASE_URL")   // → localhost:5432 (DEV) | localhost:5433 (PROD mirror)
  directUrl = env("DIRECT_URL")
}
```

Do not change the provider, env-var names, or add cloud-specific fields (`shadowDatabaseUrl` pointing to a remote, etc.) without coordinating with LocalDBAgent.

### Models — Phase 1 + Phase 2 (currently shipped)

| Domain | Models |
|---|---|
| Auth (NextAuth) | `User` *(with `aiProvider String?` — ADL #34 / m24 migration)*, `Account`, `Session`, `VerificationToken` |
| Work units | `Project`, `Task`, `SubTask` |
| Goals | `Goal` |
| Habits | `Habit`, `HabitLog` |
| Daily | `DailyPlan`, `TimeBlock`, `TimeBlockTemplate` |
| Notes | `Journal`, `Idea` |
| Health | `HealthLog` |
| Learning | `LearningItem` |
| Inbox | `BacklogItem` |
| AI Chat | `ChatSession`, `ChatMessage` |
| AI Memory | `AiMemory` |
| AI Nudges | `Nudge` |

### Enums

`WorkMode` · `ProjectType` · `ProjectStatus` · `Priority` (P1–P4) · `GoalHorizon` · `GoalCategory` · `HealthType` · `LearningType` · `LearningStatus` · `BlockKind` · `BlockSource` · `BacklogStatus` · `BacklogSource` · `ChatRole` · `AiMemoryKind` · `AiMemorySource` · `NudgeKind` · `NudgeStatus`

### Planned for later phases (not yet in schema)

`Finance*` (Phase 3), `Contact` / `Interaction` (Phase 3 Relations), `Review` (Weekly/Monthly reviews — monthly still TBD; weekly review page is already live but uses existing models).

> Note: `Persona` was originally planned as a DB model but **ADL #24** replaced it with constants in `src/lib/ai/personas.ts` — no DB row required.
> Note: `AiUsage` / `AiCache` were originally planned for M2.1 but were **cancelled by ADL #32**. They are not coming back even under ADL #34's multi-provider posture (per-call cost is acceptable; quotas are enforced by upstream provider, not by us).

### Model invariants — must hold for every model

1. Every user-owned model has a `userId String` field with a `User` relation `onDelete: Cascade`.
2. Every user-owned model has at minimum `@@index([userId])` (or a richer composite index used by its hot query).
3. Date-only fields use `DateTime @db.Date`; timestamps use `DateTime` with `@default(now())` / `@updatedAt`.
4. Every relation specifies an `onDelete` behaviour (`Cascade` or `SetNull`).
5. JSON columns are typed in TypeScript via Zod schemas in `src/lib/validations/`.

---

## Tenant Isolation — How It Works (no RLS)

PLOS does **not** use Postgres Row-Level Security. Isolation is enforced in every API handler:

```ts
// Every protected route handler starts with:
import { requireUserId, toErrorResponse } from "@/lib/api";
import { prisma } from "@/lib/db";

export async function GET() {
  try {
    const userId = await requireUserId();           // throws 401 if no session
    const rows = await prisma.task.findMany({
      where: { userId },                            // ← scoping is mandatory
    });
    return Response.json(rows);
  } catch (e) {
    return toErrorResponse(e);
  }
}
```

**Architect rules for tenant safety:**
- Never write a Prisma query without a `where: { userId }` (or a join through a user-owned parent).
- Never expose a raw DB ID in a path param without verifying ownership in the handler.
- Never bypass `requireUserId()` except for the `dev/*` routes (gated by `NODE_ENV !== "production"`).

---

## API Contract Conventions

- All routes return JSON.
- Success responses currently return the resource directly (e.g. `Task[]`, `Task`, `{ ok: true }`). The legacy `{ data }` / `{ error }` envelope is **not** in use — do not introduce it without an explicit migration plan.
- Errors flow through `toErrorResponse()` in `@/lib/api` and produce `{ error: string }` with the appropriate status code.
- Validation uses Zod schemas from `src/lib/validations/*` at the handler boundary.
- List endpoints accept query params (`?view=`, `?q=`, `?projectId=`, `?priority=`) parsed and validated against Zod enums.

---

## Architecture Decisions Log

| # | Decision | Reason | Date |
|---|---|---|---|
| 1 | App Router over Pages Router | Server components, future-proof | 2025 |
| 2 | Prisma + Postgres (local — was Supabase-hosted until 2026-06, now zero remote DB) | Type-safe queries; single ORM for all environments; deterministic local dev with no cold start | 2025 |
| 3 | NextAuth v5 with database sessions + custom email/password routes | Self-hosted credentials without third-party SSO; sessions readable via `auth()` in RSC | 2025 |
| 4 | App-layer tenant isolation via `requireUserId()` instead of Postgres RLS | Single source of truth (Prisma); easier to test; one query path | 2025 |
| 5 | Pinned session cookie name `plos.session-token` | Consistent across Codespaces HTTPS dev, local HTTP dev, Vercel prod | 2025 |
| 6 | Edge middleware does cookie-presence check only; real auth in `(app)/layout.tsx` | Prisma adapter isn't Edge-safe | 2025 |
| 7 | React Query for client data fetching (not Supabase Realtime) | Predictable cache invalidation; no WebSocket dependency | 2025 |
| 8 | Zustand for UI state only (not server state) | Server state owned by React Query | 2025 |
| 9 | `TimeBlock` + `TimeBlockTemplate` + per-WorkMode template instead of simple `planner_entries` | Supports template materialisation, AI replan, locked/flex blocks | 2025 |
| 10 | `Priority` enum as P1–P4 (not low/medium/high/urgent) | Matches user's mental model (Eisenhower-style) | 2025 |
| 11 | Gemini-first multi-provider AI (Gemini / OpenAI / Anthropic / Ollama / Groq) with fallback chain | Cost + availability optionality; Gemini default for free tier | 2026 | _**Superseded by ADL #21 (Ollama-first) and ADL #32 (Ollama-only).**_
| 12 | Phase 1 redefined to include Health, Learning, Journal, Ideas (originally Phase 2) | Modules were built ahead of plan; AI chat + intent parser deferred to Phase 2 | 2026-06 |
| 13 | Direct in-app password reset (no token, no email). `PasswordReset` model deferred indefinitely | Phase 1 has a single trusted user; avoids Resend/SMTP dep | 2026-06 |
| 14 | `DailyPlan.topPriorities` stored as `Json` + linked `TimeBlock` rows (no `DailyPlanItem` model) | Reduces table count; priorities are free-form strings or task ids | 2026-06 |
| 15 | Model naming: `HealthLog` (not `HealthEntry`), `LearningItem` (not `LearningEntry`) | Matches code; "Log" reads better for periodic measurements; "Item" for catalog entries | 2026-06 |
| 16 | Dev-only auth routes (`/api/dev/{login,credentials,whoami}`) shipped, NODE_ENV-gated | Enables fast local sign-in without email; never exposed in prod | 2026-06 |
| 17 | Removed Supabase JS client (`@/lib/supabase/*`, `@supabase/ssr`, `@supabase/supabase-js`) | Never wired up; auth & queries go through NextAuth + Prisma | 2026-06 |
| 18 | Migrated from `package.json#prisma` to `prisma.config.ts` (Prisma 6+) | Future-proof for Prisma 7 deprecation | 2026-06 |
| 19 | Added `@@index([userId])` on `Account` and `Session` (NextAuth tables) | Speeds up session lookups and per-user account joins | 2026-06 |
| 20 | All DB connections moved to localhost — DEV `plos_dev`@`5432` (native Postgres), PROD mirror `plos_prod`@`5433` (Docker) | Zero remote DB dependency; no cold start; full offline dev; production mirror reproducible on any developer machine. Connection-string / `.env*` / Docker lifecycle now owned by [LocalDBAgent](.github/agents/LocalDBAgent.agent.md) | 2026-06 |
| 21 | Bootstrap kit committed under [plos-app/scripts/db/](plos-app/scripts/db/) (`bootstrap.sql`, `init-env.ps1`, `verify.ps1`, `dump-supabase.ps1`, `restore-local.ps1`) + [docker-compose.prod-db.yml](plos-app/docker-compose.prod-db.yml) + [MIGRATION-RUNBOOK.md](plos-app/docs/MIGRATION-RUNBOOK.md) | Makes the local-DB migration repeatable on any machine without re-deriving steps from LocalDBAgent prose. PROD container managed via Docker Compose, not raw `docker run` (healthcheck + named volume) | 2026-06 |
| 22 | Playwright E2E suite bootstrapped (`playwright.config.ts`, `e2e/` with global setup + fixtures + 12 module specs M0–M11) | First test surface for the codebase; uses `.env.test` against `plos_test`@`localhost:5432`; runs `prisma db push --force-reset` in global setup for clean state; suite wired into `npm run test:e2e` | 2026-06 |
| 23 | `BacklogItem` model + `BacklogStatus` (NEW/PICKED/IN_PROGRESS/SHIPPED/REJECTED) + `BacklogSource` (CHAT/MANUAL) enums | Captures user-driven feature requests filed automatically by the AI chat (`source: CHAT` + `sourceText`) or manually from the `/backlog` page. `area` is a free-form string (not an enum) so new modules can self-describe without schema migrations. Indexed on `(userId, status)` and `(userId, createdAt DESC)` | 2026-06 |
| 24 | Phase 2.0 AI launch: single persona (PLOS Builder), Gemini-only provider, JSON-envelope side-effect architecture | Chat returns `{reply, actions[]}`. The chat route persists `feature_request` actions as `BacklogItem` rows synchronously. Explicit M2.0 cuts: no streaming, no chat persistence, no quota/cache. Provider chain registry in `src/lib/ai/index.ts` has reserved `null` slots for openai/anthropic/ollama/groq so M2.1 is purely additive | 2026-06 |
| 25 | Chat persistence + two-pass architecture: `ChatSession` + `ChatMessage` models, plus a separate non-streaming intent-extraction call after the conversation stream completes | The conversation stream stays plain natural language (best perceived latency, no JSON parse failures mid-stream); structured actions are extracted by a second, small call with a strict `ACTION_INSTRUCTIONS` prompt + `jsonMode`. `ChatMessage.actionsJson` stores per-message receipts so the UI can render Saved-X chips on reload. `ChatSession` carries `persona`, `pinned`, `archivedAt`, indexed on `(userId, updatedAt DESC)` and `(userId, archivedAt)` | 2026-06 |
| 26 | `AiMemory` model with `(pinned, salience, updatedAt)` ranking — no embeddings / vector index | Personal-scale memory (a few hundred rows per user, not millions). A deterministic ranking with `salience` (1–5), `pinned` boost, and recency tie-break is sufficient and debuggable. `kind` (FACT/PREFERENCE/CONTEXT/GOAL) + `source` (CHAT/SYSTEM/MANUAL) keep the table self-describing. `lastUsedAt` + `useCount` enable future decay heuristics without a migration. The `remember` AI action and `/settings` Memory UI both write here | 2026-06 |
| 27 | SSE streaming protocol for `/api/ai/chat` with framed event types `session\|token\|done\|error` + final `[DONE]` sentinel | Standard text/event-stream is debuggable in DevTools and trivially abortable via `AbortController` from the client. Framed JSON events let the server send a `session` id on the first frame (so the URL can update without a round-trip), then tokens, then a final `done` frame carrying the persisted `messageId` + `actions` receipts + provider metadata. No mid-stream provider fallback by design — if Gemini drops we surface the error frame and let the user retry | 2026-06 |
| 28 | OpenAI adapter shipped as second production provider; `AiProvider` interface gains `defaultModel()`; streaming chunks tagged with the *real* provider+model | Per-provider model defaults (`OPENAI_MODEL` → `gpt-4o-mini`, `GEMINI_MODEL` → `gemini-1.5-flash`) prevent the shared `DEFAULT_AI_MODEL` (a Gemini name) from leaking into OpenAI calls. The streaming wrapper in `src/lib/ai/index.ts` now reads `provider.defaultModel()` per attempt instead of hardcoding the Gemini default, so `_count` UI badges and persisted `ChatMessage.model` correctly reflect which provider actually answered. OpenAI streaming intentionally disables JSON mode (partial JSON is unparseable) — JSON callers must use `complete()` | 2026-06 |
| 29 | **Implicit fallback chain** + **no-Frankenstein streaming guard** in `resolveChain()` / `completeStream()` | `AI_FALLBACK_CHAIN` is now optional — any provider with a working API key gets auto-appended after `DEFAULT_AI_PROVIDER`, so a user who drops `OPENAI_API_KEY` into `.env.local` immediately gets failover when Gemini 503's. Iteration tracks `yieldedAny`: if zero tokens were emitted, the next provider is tried; if any tokens reached the client, we throw rather than mix two replies. Explicit `AI_FALLBACK_CHAIN` still wins over implicit ordering | 2026-06 |
| 30 | Ollama appended to the implicit fallback chain (chain order: Gemini → OpenAI → Ollama; primary still wins) | A previous comment in `resolveChain()` claimed Ollama would appear twice if added to the implicit list — wrong, the `seen` Set already dedupes. Symptom before the fix: cloud-quota exhaustion surfaced "All AI providers failed" to the user even with `ollama serve` running. Now local Ollama is the last-resort safety net for every cloud-primary chain | 2026-06 |
| 31 | `Nudge` model + per-user/proactive engine (`src/lib/ai/nudges.ts`) + `/api/cron/nudges` (`x-cron-secret` header) + `/api/ai/nudges/*` user-facing routes (`generate`, `[id]/act`, `[id]/dismiss`) + `NudgePanel` on Dashboard | First proactive AI surface. Cron runs nightly, walks every user updated in the last 14 days, generates 0..N suggestions, dedupes against active rows. Status state machine: `ACTIVE → ACTED/DISMISSED/EXPIRED`. Indexed on `(userId, status, createdAt DESC)`. Windows cron scripts under `scripts/cron/run-nudges.{bat,ps1}` mirror the Vercel cron entry point | 2026-06 |
| 32 | **AI is Ollama-only; cloud providers deprecated.** Active provider chain collapses to `["ollama"]`. Gemini/OpenAI/Anthropic/Groq adapter files, their npm SDKs (`@google/generative-ai`, `openai`), and the env vars `GEMINI_API_KEY` / `OPENAI_API_KEY` / `GEMINI_MODEL` / `OPENAI_MODEL` / `ANTHROPIC_API_KEY` / `GROQ_API_KEY` / `AI_FALLBACK_CHAIN` / `DEFAULT_AI_PROVIDER` are removed. Only `OLLAMA_BASE_URL` + `OLLAMA_MODEL` remain. | Local Ollama has proven sufficient for personal-scale chat / intent extraction / nudges / day planner; cloud adapters were dead weight (extra deps, extra env surface, extra test failure modes) and the user has no intent to use them again. `AiProvider` interface stays unchanged so future re-introduction is non-breaking. The no-Frankenstein guard in `completeStream()` becomes vestigial (single-provider chain) but is retained at zero cost. Supersedes the provider-choice dimension of ADL #11/#24/#25/#27/#28/#29/#30; their other decisions (SSE protocol, persistence, persona system, action vocabulary) remain in force. **Consequence:** all AI features require `ollama serve` running locally — Vercel deploy is not viable until ADL #22 (self-host Docker) lands. Code cleanup lands in a separate follow-up commit. | 2026-06 |

---

## Agent Rules

- The schema lives in [plos-app/prisma/schema.prisma](plos-app/prisma/schema.prisma) — never duplicate or paraphrase it elsewhere.
- Every new model must include `userId`, a `User` relation with `onDelete: Cascade`, and at least one `userId`-prefixed `@@index`.
- Every schema change is followed by `npx prisma generate` (and `db push` or a migration in non-prod).
- Never use `select *` in application code — list columns explicitly via Prisma `select`.
- Schema changes require a new row in the Architecture Decisions Log before implementation if they alter a published contract.
- If two modules need to share data, expose it through a hook + API route, not through a direct Prisma `include` deep in a UI component.
- Never add Postgres RLS policies — isolation is an application-layer invariant. If you need DB-level safety, propose it as an ADL entry first.
- Do **not** reintroduce Supabase JS client libraries; auth and data access go through NextAuth + Prisma only (ADL #17).
- Do **not** edit `.env.local`, `.env.production.local`, `.env.test`, `prisma.config.ts`, the `datasource` URL values, Docker compose, or anything that determines *where* the database physically runs — those are owned by [LocalDBAgent](.github/agents/LocalDBAgent.agent.md). Schema-only changes (models / enums / relations / indexes) stay with the Architect.