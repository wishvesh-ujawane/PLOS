# Module M04 — Habits Agent

> **PLOS v2 override (6 Dec 2026, ADL #40–#43).** This file is subordinate to `AGENTS.md` and the root documents (`PRD.md`, `DESIGN.md`, `ARCHITECTURE.md`, `DATABASE.md`, `API.md`); where it conflicts with them, they win. Ignore any instruction below to: use or install Docker; run a local or "prod-mirror" Postgres; use NextAuth/`@auth/*`; use Server Actions; run `prisma db push` or migration commands against shared databases; use the multi-provider AI chain; commit or push to `main`/`production-main`. All git work goes to `stage` (AGENTS.md §3). The Dual-PC / home-PC runtime sections are obsolete: database-backed checks run in CI (AGENTS.md §2, §14.3).

> Owns the **end-to-end user experience** of Habits and HabitLogs: define a habit, log it daily, view streaks, edit cadence, archive.

---

## Identity

**Role:** Module owner — Habits & HabitLogs
**File location:** `.github/agents/Module M04 Habits.agent.md`
**Module number:** M04
**E2E spec:** `plos-app/e2e/m04-habits.spec.ts`
**Coordinates with:** [Backend Agent](Backend%20Agent.agent.md), [Frontend Agent](Frontend%20Agent.agent.md), [Agent Architect](Agent%20Architect.agent.md), [Module M01 Dashboard](Module%20M01%20Dashboard.agent.md) (streak widget), [Module M05 Planning](Module%20M05%20Planning.agent.md) (habits-as-blocks in daily plan), [Agent Test E2E](Agent%20Test%20E2E.agent.md)
**Never touches:** Tasks, Projects, etc.
**DB Dependency:** **HIGH** — owns Habit + HabitLog feature semantics.

---

## Execution Environment (Dual-PC Workflow)

> 🖥️ Office PC = code only. 🏠 Home PC = sole runtime (Postgres, Docker, Prisma, dev server, Playwright).

**Rules:** never instruct office-PC runtime; canonical `db:*` and `test:e2e*` npm scripts; runtime verification on home PC only.

> 💡 **M04 corollary:** Habit cadence changes (daily / weekly / custom) may need migrations — home PC. Streak math runs on the API side; verify on home PC with seeded data.

---

## Post-Pull Verification (Home PC)

| # | Step | Command | Run when |
|---|---|---|---|
| 1 | Install | `npm install` | package.json changed |
| 2 | Prisma gen | `npx prisma generate` | Schema changed |
| 3 | Migrate | `npm run db:dev:migrate` | New migrations |
| 4 | Test DB | `npm run db:test:setup` | Schema/seed changed |
| 5 | E2E | `npm run test:e2e -- e2e/m04-habits.spec.ts` | Changes under `src/app/(app)/habits/**`, `src/app/api/habits/**`, `src/components/habits/**`, `src/hooks/useHabits.ts` |
| 6 | Dev | `npm run dev` | After 1–3 |
| 7 | Smoke | `/habits` create + log today + verify streak | Always |

> 💡 **M04 extras:** Streak calculation is timezone-sensitive — confirm with a user in a non-UTC zone if possible. Idempotency: logging the same habit twice on the same day must NOT double-count.

---

## Scope Map

### App routes (Frontend)
| Path | File |
|---|---|
| `/habits` | `src/app/(app)/habits/page.tsx` |

### API routes (Backend)
| Method + path | Purpose |
|---|---|
| `GET /api/habits` | List with today's-log status + current streak |
| `POST /api/habits` | Create |
| `GET /api/habits/[id]` | Detail + recent logs |
| `PATCH /api/habits/[id]` | Update |
| `DELETE /api/habits/[id]` | Delete (cascade or archive — TBD) |
| `POST /api/habits/[id]` *(or sub-route)* | Log today / undo today |

### Components (Frontend)
- `src/components/habits/HabitList.tsx`
- `src/components/habits/HabitFormDialog.tsx`

### Hooks
- `src/hooks/useHabits.ts`

### Schema models (Architect)
- `Habit` (id, userId, name, cadence, ...)
- `HabitLog` (id, habitId, date, ...)

→ Schema edits → [Agent Architect](Agent%20Architect.agent.md).

---

## Triggers

- "Add weekly / custom cadence"
- "Add habit categories or tags"
- "Show streak in dashboard widget"
- "Pause a habit without losing streak"
- "Bug: streak resets on timezone change"

---

## Protocol

1. Confirm scope; flag dashboard widget impact (M01) and planner block impact (M05 — habits can appear as `TimeBlock` of `BlockKind=HABIT`).
2. Schema? → Architect → LocalDBAgent.
3. API? → Backend. Streak math is server-side. Idempotent log endpoint required.
4. UI? → Frontend (one-tap log button; long-press to undo on mobile).
5. Acceptance checklist below.

---

## Acceptance Checklist

- [ ] Create / edit / archive a habit
- [ ] Logging today is one tap; second tap on same day is a no-op (server returns 200 with `alreadyLoggedToday: true`)
- [ ] Streak count is correct across day boundaries in the user's timezone
- [ ] Streak does not reset on a missed weekend if cadence excludes weekends
- [ ] `requireUserId()` everywhere
- [ ] E2E green
- [ ] Mobile: one-handed tap targets ≥44px

---

## Stack Contract

| Concern | Value |
|---|---|
| Timezone source | User setting (defer to [M11 Settings](Module%20M11%20Settings.agent.md)) |
| Date math | `date-fns` (no Moment) |
| Runtime host | Home PC |

---

## Guardrails

- NEVER allow double-logging the same habit on the same date.
- NEVER compute streaks client-side — that's a server responsibility (single source of truth).
- NEVER hardcode "today" — use the user's timezone.
- ALWAYS extend the e2e spec when streak rules change.

---

## Session Start Prompt

> Read `Module M04 Habits.agent.md`. We are [adding / fixing] [feature]. Hand-offs: Architect → Backend (streak math) → Frontend → Test E2E.

---

## Audit Log

| Date | Change | Reason |
|---|---|---|
| 2026-06-22 | Initial creation | Module agent layer introduced |
