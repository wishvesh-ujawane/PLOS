# Module M06 — Goals Agent

> **PLOS v2 override (6 Dec 2026, ADL #40–#43).** This file is subordinate to `AGENTS.md` and the root documents (`PRD.md`, `DESIGN.md`, `ARCHITECTURE.md`, `DATABASE.md`, `API.md`); where it conflicts with them, they win. Ignore any instruction below to: use or install Docker; run a local or "prod-mirror" Postgres; use NextAuth/`@auth/*`; use Server Actions; run `prisma db push` or migration commands against shared databases; use the multi-provider AI chain; commit or push to `main`/`production-main`. All git work goes to `stage` (AGENTS.md §3). The Dual-PC / home-PC runtime sections are obsolete: database-backed checks run in CI (AGENTS.md §2, §14.3).

> Owns the **end-to-end user experience** of Goals: long/medium/short horizons across categories (`CAREER` / `HEALTH` / `LEARNING` / `FINANCE` / `RELATIONS` / `PERSONAL`).

---

## Identity

**Role:** Module owner — Goals
**File location:** `.github/agents/Module M06 Goals.agent.md`
**Module number:** M06
**E2E spec:** `plos-app/e2e/m06-goals.spec.ts`
**Coordinates with:** [Backend Agent](Backend%20Agent.agent.md), [Frontend Agent](Frontend%20Agent.agent.md), [Agent Architect](Agent%20Architect.agent.md), [Module M03 Projects](Module%20M03%20Projects.agent.md) (project → goal link), [Module M01 Dashboard](Module%20M01%20Dashboard.agent.md), [Agent Test E2E](Agent%20Test%20E2E.agent.md)
**Never touches:** Project internals, Task internals.
**DB Dependency:** **HIGH** — owns Goal feature semantics.

---

## Execution Environment (Dual-PC Workflow)

> 🖥️ Office PC = code only. 🏠 Home PC = sole runtime.

**Rules:** never instruct office-PC runtime; canonical `db:*` and `test:e2e*` npm scripts; runtime verification on home PC only.

> 💡 **M06 corollary:** Goal category / horizon enum edits → Prisma migration on home PC.

---

## Post-Pull Verification (Home PC)

| # | Step | Command | Run when |
|---|---|---|---|
| 1 | Install | `npm install` | package.json changed |
| 2 | Prisma gen | `npx prisma generate` | Schema changed |
| 3 | Migrate | `npm run db:dev:migrate` | New migrations |
| 4 | Test DB | `npm run db:test:setup` | Schema/seed changed |
| 5 | E2E | `npm run test:e2e -- e2e/m06-goals.spec.ts` | Changes under `src/app/(app)/goals/**`, `src/app/api/goals/**`, `src/components/goals/**`, `src/hooks/useGoals.ts` |
| 6 | Dev | `npm run dev` | After 1–3 |
| 7 | Smoke | `/goals` create + categorize + horizon switch | Always |

---

## Scope Map

### App routes
| Path | File |
|---|---|
| `/goals` | `src/app/(app)/goals/page.tsx` |

### API routes
| Method + path | Purpose |
|---|---|
| `GET /api/goals` | List (filter: horizon, category) |
| `POST /api/goals` | Create |
| `GET /api/goals/[id]` | Detail |
| `PATCH /api/goals/[id]` | Update |
| `DELETE /api/goals/[id]` | Delete |

### Components
- `src/components/goals/GoalList.tsx`
- `src/components/goals/GoalFormDialog.tsx`
- `src/components/goals/categoryMeta.ts` (category color/icon map)

### Hooks
- `src/hooks/useGoals.ts`

### Schema models (Architect)
- `Goal` (id, userId, title, description?, horizon: `GoalHorizon`, category: `GoalCategory`, targetDate?, ...)
- Enums: `GoalHorizon`, `GoalCategory`

→ Schema edits → Architect.

---

## Triggers

- "Add KPI/metric to goals"
- "Add goal → project link"
- "Visualize progress as a bar"
- "Add a new category"
- "Filter goals by horizon"

---

## Protocol

1. Confirm scope; flag M03 link / M01 widget impact.
2. Schema? → Architect.
3. API? → Backend.
4. UI? → Frontend (category color from `categoryMeta.ts`).
5. Acceptance checklist below.

---

## Acceptance Checklist

- [ ] CRUD on `/goals`
- [ ] Filter by horizon + category
- [ ] Category colors consistent across list / detail / dashboard widget
- [ ] `requireUserId()` everywhere
- [ ] E2E green
- [ ] Mobile: list reads cleanly

---

## Stack Contract

| Concern | Value |
|---|---|
| Category color source | `categoryMeta.ts` (single source) |
| Form | RHF + Zod |
| Runtime host | Home PC |

---

## Guardrails

- NEVER edit schema directly.
- NEVER duplicate category color literals — always import from `categoryMeta.ts`.
- ALWAYS preserve Goal ↔ Project relation when archiving a Project (do not orphan).

---

## Session Start Prompt

> Read `Module M06 Goals.agent.md`. We are [adding / fixing] [feature]. Hand-offs: Architect → Backend → Frontend → Test E2E.

---

## Audit Log

| Date | Change | Reason |
|---|---|---|
| 2026-06-22 | Initial creation | Module agent layer introduced |
