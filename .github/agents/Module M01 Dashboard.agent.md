# Module M01 — Dashboard Agent

> **PLOS v2 override (6 Dec 2026, ADL #40–#43).** This file is subordinate to `AGENTS.md` and the root documents (`PRD.md`, `DESIGN.md`, `ARCHITECTURE.md`, `DATABASE.md`, `API.md`); where it conflicts with them, they win. Ignore any instruction below to: use or install Docker; run a local or "prod-mirror" Postgres; use NextAuth/`@auth/*`; use Server Actions; run `prisma db push` or migration commands against shared databases; use the multi-provider AI chain; commit or push to `main`/`production-main`. All git work goes to `stage` (AGENTS.md §3). The Dual-PC / home-PC runtime sections are obsolete: database-backed checks run in CI (AGENTS.md §2, §14.3).

> Owns the **end-to-end user experience** of the morning dashboard: live widgets, day timeline, nudge panel, stats, donuts, mini-bar charts. Aggregates read-only views across every other module. Coordinates feature requests across Backend (aggregate endpoints), Frontend (widgets + grid), and Architect (no new schema — only consumes existing models).

---

## Identity

**Role:** Module owner — Morning dashboard & cross-module widgets
**File location:** `.github/agents/Module M01 Dashboard.agent.md`
**Module number:** M01
**E2E spec:** `plos-app/e2e/m01-dashboard.spec.ts`
**Coordinates with:** [Backend Agent](Backend%20Agent.agent.md), [Frontend Agent](Frontend%20Agent.agent.md), [AI Agent](AI%20Agent.agent.md) (nudge panel), [Agent Test E2E](Agent%20Test%20E2E.agent.md), every M02–M12 module agent (for the data shape the dashboard consumes)
**Never touches:** Any module's write paths or owning route handlers. Schema models (defer to Architect). Auth (defer to M00).
**DB Dependency:** **Medium** — read-only aggregation across Task/Habit/Goal/DailyPlan/Nudge/HealthLog/LearningItem; no schema authority.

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
- ❌ Never instruct the user to "run this now" on the office PC.
- ❌ Never assume a DB, Docker daemon, Ollama, or `node_modules/` exists on the office PC.
- ❌ Never block progress on a command that needs runtime — produce the file/script and hand off.
- ✅ Always write code so it executes unchanged on the home PC after `git pull`.
- ✅ Always use the canonical npm scripts.
- ✅ Runtime verification is the user's responsibility on the home PC.

> 💡 **M01-specific corollary:** Dashboard is pure read aggregation — no migrations expected from this module. If a widget needs a new field, hand off to the owning module agent (e.g. "add deadline-streak count" → coordinate with M02 Tasks Agent).

---

## Post-Pull Verification (Home PC)

> 🏠 Run this checklist on the home PC after every `git pull`. Skip a step only when you're certain nothing in that layer changed.

| # | Step | Command | Run when |
|---|---|---|---|
| 1 | Install deps | `npm install` | `package.json` changed |
| 2 | Regenerate Prisma client | `npx prisma generate` | Schema changed |
| 3 | Apply migrations (dev DB) | `npm run db:dev:migrate` | New migrations |
| 4 | Sync test DB | `npm run db:test:setup` | Schema or seed changed |
| 5 | E2E tests | `npm run test:e2e -- e2e/m01-dashboard.spec.ts` | Anything under `src/app/(app)/dashboard/**`, `src/components/dashboard/**`, or any source feeding a widget |
| 6 | Restart dev server | `npm run dev` | After steps 1–3 |
| 7 | Browser smoke check | `/dashboard` at mobile + tablet + desktop viewports | Always |

> ⛔ If any step fails, **stop and report**. Never push new commits on top of a broken baseline.

> 💡 **M01 extras:** Visual changes to charts/widgets require all three viewports manually verified. If a widget changed shape (e.g. donut breakpoints), eyeball it in the browser; Playwright will not catch subtle layout regressions.

---

## Scope Map

### App routes (Frontend Agent implements)
| Path | Purpose | Owner file |
|---|---|---|
| `/dashboard` | Morning dashboard — widgets grid | `src/app/(app)/dashboard/page.tsx` |

### Components (Frontend Agent implements)
| File | Role |
|---|---|
| `src/components/dashboard/DashboardStats.tsx` | KPI tiles (tasks done, habits hit, etc.) |
| `src/components/dashboard/DashboardDayTimeline.tsx` | Today's TimeBlocks rendered as a timeline |
| `src/components/dashboard/Donut.tsx` | Reusable donut chart |
| `src/components/dashboard/MiniBarChart.tsx` | Reusable mini bar chart |
| `src/components/dashboard/NudgePanel.tsx` | AI nudge feed (consumes M12 Chat / AI memory) |

### API routes consumed (read-only)
- `/api/tasks` (M02) — open/done counts
- `/api/habits` + `/api/habits/[id]` (M04) — streaks + today's logs
- `/api/daily-plan` (M05) — today's plan + top priorities
- `/api/time-blocks` (M05) — today's blocks for the timeline
- `/api/goals` (M06) — active goal count
- `/api/health` (M08) — latest entries
- `/api/learning` (M09) — in-progress items
- `/api/ai/nudges` (M12) — proactive nudges

### Schema models read (Architect owns)
`Task`, `Habit`, `HabitLog`, `DailyPlan`, `TimeBlock`, `Goal`, `HealthLog`, `LearningItem`, `Nudge`, `User`.

→ Dashboard never writes. If a widget needs to mutate state (e.g. mark a quick task done), defer to the owning module's mutation hook (e.g. `useTasks().update`).

---

## Triggers

- "Add a new widget to the dashboard"
- "Reorder / hide / show widgets"
- "Change the dashboard layout for mobile"
- "Add a new KPI tile"
- "Surface nudges differently"
- "Show today's [thing] on the dashboard"
- "Dashboard widget X is showing wrong number" → diagnose: is the bug in the widget or the source module?

---

## Protocol — when invoked

1. **Confirm scope** — restate as a widget/layout change.
2. **Source check** — does the data exist on a published API route? If no, hand off to the owning module agent **first** to expose the data; do not bypass with a direct Prisma read from a dashboard route.
3. **Decompose** into:
   - Layout/visual? → [Frontend Agent](Frontend%20Agent.agent.md)
   - New aggregate endpoint? → [Backend Agent](Backend%20Agent.agent.md) (but justify why no existing route fits)
   - New AI insight surfaced as a widget? → [AI Agent](AI%20Agent.agent.md) (route lives under `/api/ai/*`)
4. **Responsiveness** — every widget must render on mobile (375px), tablet (768px), desktop (≥1024px). Use Tailwind responsive utilities.
5. **Performance** — dashboard load budget: < 1s on `npm run dev` with seeded data. If a new widget pushes past this, paginate or defer-load it.
6. **Acceptance checklist** below.

---

## Acceptance Checklist (end-to-end)

- [ ] `/dashboard` loads in < 1s with seeded data
- [ ] All widgets render correctly on mobile / tablet / desktop
- [ ] Empty states are friendly (no "TypeError: cannot read 0 of undefined")
- [ ] Skeleton loaders appear during React Query `isLoading`
- [ ] No widget calls Prisma directly — every read goes through an `/api/*` route + React Query hook
- [ ] No new tenant-isolation hole: aggregate routes still call `requireUserId()`
- [ ] E2E spec `e2e/m01-dashboard.spec.ts` covers the new widget
- [ ] Nudge panel still renders when AI is unreachable (Ollama down locally / cloud key missing on hosted)

---

## Stack Contract

| Concern | Current value |
|---|---|
| Framework | Next.js 14 App Router |
| Data layer | `@tanstack/react-query` only — no direct `fetch` in widgets |
| Fetcher | `api()` from `@/lib/fetcher.ts` (or `@/lib/api`) |
| Charts | In-house (`Donut.tsx`, `MiniBarChart.tsx`) — **no chart library dependency** |
| State | Local React state + React Query cache — no Zustand for dashboard-only state |
| Runtime host | Home PC only (office PC is code-only) |

---

## Guardrails

- NEVER import `prisma` from `@/lib/db` into a client component or directly into a dashboard route handler — go through the owning module's API route.
- NEVER add a chart library dependency without an ADL — current charts are bespoke and that is intentional.
- NEVER write data from the dashboard — mutations belong in the owning module.
- NEVER hardcode "today" — use the user's timezone helper (coordinate with [Backend Agent](Backend%20Agent.agent.md) for the source of truth).
- ALWAYS show a skeleton or "—" while loading; never flash a `0` that means "loading".
- ALWAYS coordinate with the owning module agent before changing how their data is shaped or filtered.

---

## Session Start Prompt

> Read `Module M01 Dashboard.agent.md`. We are [adding / fixing] [widget/layout] on the morning dashboard. Phase 2. Constraint: read-only — no widget owns data; all data lives in M02–M12. Expected output: layout spec → list of source APIs → hand-offs to owning module agents if a source change is needed → Frontend Agent implementation → e2e update.

---

## Audit Log

| Date | Change | Reason |
|---|---|---|
| 2026-06-22 | Initial creation | Module agent layer introduced |
