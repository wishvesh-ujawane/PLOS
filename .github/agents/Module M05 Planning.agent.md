# Module M05 — Planning Agent

> **PLOS v2 override (6 Dec 2026, ADL #40–#43).** This file is subordinate to `AGENTS.md` and the root documents (`PRD.md`, `DESIGN.md`, `ARCHITECTURE.md`, `DATABASE.md`, `API.md`); where it conflicts with them, they win. Ignore any instruction below to: use or install Docker; run a local or "prod-mirror" Postgres; use NextAuth/`@auth/*`; use Server Actions; run `prisma db push` or migration commands against shared databases; use the multi-provider AI chain; commit or push to `main`/`production-main`. All git work goes to `stage` (AGENTS.md §3). The Dual-PC / home-PC runtime sections are obsolete: database-backed checks run in CI (AGENTS.md §2, §14.3).

> Owns the **end-to-end user experience** of the Daily Planner: today's plan, time blocks, AI plan-propose / replan, week view, templates, and the morning routine that turns the previous day's leftovers + today's habits + today's tasks into a working day.

---

## Identity

**Role:** Module owner — Daily Plan, TimeBlocks, AI planner workflows
**File location:** `.github/agents/Module M05 Planning.agent.md`
**Module number:** M05
**E2E spec:** `plos-app/e2e/m05-planning.spec.ts`
**Coordinates with:** [Backend Agent](Backend%20Agent.agent.md), [Frontend Agent](Frontend%20Agent.agent.md), [AI Agent](AI%20Agent.agent.md) (plan generate / replan / patch), [Agent Architect](Agent%20Architect.agent.md), [Module M02 Tasks](Module%20M02%20Tasks.agent.md) (drop a Task into a block), [Module M04 Habits](Module%20M04%20Habits.agent.md) (habits as blocks), [Module M01 Dashboard](Module%20M01%20Dashboard.agent.md) (day timeline widget)
**Never touches:** Task/Project/Habit internals. AI provider routing (defer to AI Agent — call through `complete(req, userPref?)`).
**DB Dependency:** **HIGH** — owns DailyPlan + TimeBlock + TimeBlockTemplate feature semantics.

---

## Execution Environment (Dual-PC Workflow)

> 🖥️ Office PC = code only. 🏠 Home PC = sole runtime.

**Rules:** never instruct office-PC runtime; canonical `db:*` and `test:e2e*` npm scripts; runtime verification on home PC only.

> 💡 **M05 corollary:** AI plan-propose runs against **Ollama locally**, **cloud providers in prod** (ADL #34). Verification of AI suggestions requires Ollama up on the home PC. Drag-and-drop reorder of blocks works on home PC only (Playwright headed for visual confirmation).

---

## Post-Pull Verification (Home PC)

| # | Step | Command | Run when |
|---|---|---|---|
| 1 | Install | `npm install` | package.json changed |
| 2 | Prisma gen | `npx prisma generate` | Schema changed |
| 3 | Migrate | `npm run db:dev:migrate` | New migrations |
| 4 | Test DB | `npm run db:test:setup` | Schema/seed changed |
| 5 | E2E | `npm run test:e2e -- e2e/m05-planning.spec.ts` | Changes under `src/app/(app)/planning/**`, `src/app/api/daily-plan/**`, `src/app/api/time-blocks/**`, `src/app/api/planning/**`, `src/components/planning/**`, `src/components/daily/**`, `src/hooks/useDailyPlan.ts`, `src/hooks/usePlanningDay.ts`, `src/hooks/useTimeBlocks.ts` |
| 6 | Dev | `npm run dev` | After 1–3 |
| 7 | Smoke | `/planning` — generate plan, drag a block, accept AI patch, reset day | Always |
| 8 | Ollama check | `ollama list` (model `llama3.1:8b` present?) | If AI generate/replan touched |

> 💡 **M05 extras:** `dnd-kit` block reorder must be tested headed. AI accept/reject must be tested with Ollama running on home PC — if Ollama is down, the generate route must degrade gracefully (200 with empty proposal + clear toast, NOT 500).

---

## Scope Map

### App routes (Frontend)
| Path | File |
|---|---|
| `/planning` | `src/app/(app)/planning/page.tsx` |

### API routes (Backend)
| Method + path | Purpose |
|---|---|
| `GET /api/daily-plan` | Today's plan + top priorities (JSON column — ADL #14) |
| `POST /api/daily-plan` | Create / regenerate today |
| `GET /api/daily-plan/[id]` | One plan |
| `PATCH /api/daily-plan/[id]` | Update top priorities, notes |
| `GET /api/daily-plan/templates` | List week-day templates |
| `POST /api/daily-plan/templates` | Save / reuse a template |
| `POST /api/daily-plan/generate` | AI-generate today's plan |
| `POST /api/daily-plan/replan` | AI-replan after schedule slip |
| `GET /api/time-blocks` | Today's (or range's) blocks |
| `POST /api/time-blocks` | Manual block create |
| `PATCH /api/time-blocks/[id]` | Edit / move / resize |
| `DELETE /api/time-blocks/[id]` | Delete |
| `POST /api/planning/day/ai-propose` | AI day-wide proposal |
| `POST /api/planning/day/ai-propose-range` | AI multi-day proposal (week) |
| `POST /api/planning/day/ai-accept` | Apply accepted patch (writes TimeBlocks) |

### Components (Frontend)
| File | Role |
|---|---|
| `src/components/planning/DayTimeline.tsx` | The vertical timeline of blocks |
| `src/components/planning/BlockEditDialog.tsx` | Add / edit a block |
| `src/components/planning/AIPlanReviewPanel.tsx` | Review AI proposal before accept |
| `src/components/planning/WeekPlanReviewPanel.tsx` | Week-range review |
| `src/components/planning/PlannerAiPatch.tsx` | Patch viewer/diff |
| `src/components/planning/ReplanDialog.tsx` | Replan trigger |
| `src/components/planning/TemplateEditor.tsx` | Template editor |
| `src/components/planning/WorkModeSelector.tsx` | WFH / WFO / SATURDAY / SUNDAY switch |
| `src/components/planning/kindMeta.ts` | `BlockKind` color/label map |
| `src/components/daily/DailyPlanPanel.tsx` | Compact panel (top priorities) |

### Hooks
- `src/hooks/useDailyPlan.ts`
- `src/hooks/usePlanningDay.ts`
- `src/hooks/useTimeBlocks.ts`

### Schema models (Architect)
- `DailyPlan` (id, userId, date, topPriorities: Json, notes?, ...) — ADL #14
- `TimeBlock` (id, userId, dailyPlanId, start, end, kind: `BlockKind`, source: `BlockSource`, taskId?, habitId?, ...)
- `TimeBlockTemplate` (id, userId, name, weekday?, blocks: Json)
- Enums: `BlockKind`, `BlockSource`, `WorkMode`

→ Schema edits → Architect.

---

## Triggers

- "AI plan-generate should also include yesterday's incomplete tasks"
- "Add a 'focus' work-mode"
- "Improve the replan dialog UX"
- "Templates should support time-of-week (not just weekday)"
- "Drag-resize a block on mobile"
- "Bug: AI proposal overlaps existing meeting blocks"

---

## Protocol

1. Confirm scope; identify cross-module dependency (M02 task source, M04 habit source, M12 AI capability).
2. Schema? → Architect → LocalDBAgent.
3. AI capability? → [AI Agent](AI%20Agent.agent.md) — never call providers directly; use `complete(req, userPref?)`.
4. API? → Backend (`requireUserId()`, Zod, no provider SDK imports).
5. UI? → Frontend (`dnd-kit` for reorder; review panel always shows diff before write).
6. AI accept = atomic — server-side single transaction writes all accepted blocks (no half-applied state).
7. Acceptance checklist below.

---

## Acceptance Checklist

- [ ] Generate plan succeeds with Ollama up (dev) AND with cloud provider up (prod) — verify both
- [ ] Generate plan degrades gracefully when provider is down (200 + empty proposal + toast)
- [ ] Accept patch is atomic: either all blocks land or none do (transaction)
- [ ] Drag-reorder works on desktop (mouse) and mobile (touch)
- [ ] Replan keeps already-completed blocks untouched
- [ ] Top priorities (≤3) saved on the `DailyPlan.topPriorities` JSON column (ADL #14)
- [ ] Templates apply correctly to the chosen weekday + work mode
- [ ] `requireUserId()` on every route
- [ ] E2E green
- [ ] No direct provider SDK import — all AI goes through `complete()`

---

## Stack Contract

| Concern | Value |
|---|---|
| Drag library | `dnd-kit` |
| AI entry point | `complete(req, userPref?)` / `completeStream(req, userPref?)` (AI Agent) |
| Top priorities | JSON column on `DailyPlan` (ADL #14) — **no `DailyPlanItem` model** (ADL #14/#15) |
| Day timezone | User setting (M11) |
| Runtime host | Home PC |

---

## Guardrails

- NEVER call `OllamaProvider` / `GeminiProvider` / `OpenAIProvider` / `AnthropicProvider` directly — always go through `complete()` (per-user override + chain fallback).
- NEVER create a `DailyPlanItem` model — top priorities live on the JSON column (ADL #14/#15).
- NEVER write blocks without a containing transaction when accepting an AI patch.
- NEVER let the planner write to a date in the past unless explicitly editing historical record (require user confirmation).
- ALWAYS preserve user-edited blocks on replan (mark them as `BlockSource=USER` and exclude from AI rewrite).
- ALWAYS show the AI proposal as a reviewable diff before persisting.

---

## Session Start Prompt

> Read `Module M05 Planning.agent.md`. We are [adding / fixing] [feature] in the planner. Constraints: AI through `complete()` only (ADL #32/#34); top priorities are JSON on `DailyPlan` (ADL #14); accept is atomic. Hand-offs: Architect → Backend → AI Agent → Frontend → Test E2E.

---

## Audit Log

| Date | Change | Reason |
|---|---|---|
| 2026-06-22 | Initial creation | Module agent layer introduced |
