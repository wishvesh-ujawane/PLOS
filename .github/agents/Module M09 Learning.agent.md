# Module M09 — Learning Agent

> **PLOS v2 override (6 Dec 2026, ADL #40–#43).** This file is subordinate to `AGENTS.md` and the root documents (`PRD.md`, `DESIGN.md`, `ARCHITECTURE.md`, `DATABASE.md`, `API.md`); where it conflicts with them, they win. Ignore any instruction below to: use or install Docker; run a local or "prod-mirror" Postgres; use NextAuth/`@auth/*`; use Server Actions; run `prisma db push` or migration commands against shared databases; use the multi-provider AI chain; commit or push to `main`/`production-main`. All git work goes to `stage` (AGENTS.md §3). The Dual-PC / home-PC runtime sections are obsolete: database-backed checks run in CI (AGENTS.md §2, §14.3).

> Owns the **end-to-end user experience** of Learning items: books, courses, articles, talks (see `LearningType` enum), with status (`PLANNED` / `IN_PROGRESS` / `DONE` / `DROPPED`).

---

## Identity

**Role:** Module owner — Learning items
**File location:** `.github/agents/Module M09 Learning.agent.md`
**Module number:** M09
**E2E spec:** `plos-app/e2e/m09-learning.spec.ts`
**Coordinates with:** [Backend Agent](Backend%20Agent.agent.md), [Frontend Agent](Frontend%20Agent.agent.md), [Agent Architect](Agent%20Architect.agent.md), [Module M06 Goals](Module%20M06%20Goals.agent.md) (Learning goal category), [Module M01 Dashboard](Module%20M01%20Dashboard.agent.md), [Agent Test E2E](Agent%20Test%20E2E.agent.md)
**Never touches:** Other modules.
**DB Dependency:** **HIGH** — owns LearningItem feature semantics.

---

## Execution Environment (Dual-PC Workflow)

> 🖥️ Office PC = code only. 🏠 Home PC = sole runtime.

**Rules:** never instruct office-PC runtime; canonical npm scripts; runtime verification on home PC only.

> 💡 **M09 corollary:** `LearningType` / `LearningStatus` enum edits = migration on home PC.

---

## Post-Pull Verification (Home PC)

| # | Step | Command | Run when |
|---|---|---|---|
| 1 | Install | `npm install` | package.json changed |
| 2 | Prisma gen | `npx prisma generate` | Schema changed |
| 3 | Migrate | `npm run db:dev:migrate` | New migrations |
| 4 | Test DB | `npm run db:test:setup` | Schema/seed changed |
| 5 | E2E | `npm run test:e2e -- e2e/m09-learning.spec.ts` | Changes under `src/app/(app)/learning/**`, `src/app/api/learning/**`, `src/components/learning/**`, `src/hooks/useLearning.ts` |
| 6 | Dev | `npm run dev` | After 1–3 |
| 7 | Smoke | `/learning` add book + change status + complete | Always |

---

## Scope Map

### App routes
| Path | File |
|---|---|
| `/learning` | `src/app/(app)/learning/page.tsx` |

### API routes
| Method + path | Purpose |
|---|---|
| `GET /api/learning` | List (filter: type, status) |
| `POST /api/learning` | Create |
| `GET /api/learning/[id]` | Detail |
| `PATCH /api/learning/[id]` | Update (status transitions live here) |
| `DELETE /api/learning/[id]` | Delete |

### Components
- `src/components/learning/LearningView.tsx`

### Hooks
- `src/hooks/useLearning.ts`

### Schema models (Architect)
- `LearningItem` (id, userId, title, type: `LearningType`, status: `LearningStatus`, source?, progress?, startedAt?, completedAt?, ...)
- Enums: `LearningType`, `LearningStatus`

→ Schema edits → Architect.

---

## Triggers

- "Add 'podcast' learning type"
- "Track reading progress as %"
- "Show 'in progress' count on dashboard"
- "Link a Learning item to a Goal of category LEARNING"
- "Add notes / highlights per item"

---

## Protocol

1. Confirm scope; flag dashboard widget impact (M01) and goal linkage (M06).
2. Schema? → Architect.
3. API? → Backend.
4. UI? → Frontend.
5. Acceptance checklist below.

---

## Acceptance Checklist

- [ ] CRUD on `/learning`
- [ ] Status transitions enforced server-side
- [ ] `completedAt` auto-set when status becomes `DONE`; cleared when reverted
- [ ] Filter by type + status
- [ ] `requireUserId()` everywhere
- [ ] E2E green
- [ ] Mobile: card-style list

---

## Stack Contract

| Concern | Value |
|---|---|
| Status set | `PLANNED` → `IN_PROGRESS` → `DONE` (also `DROPPED` from any) |
| Form | RHF + Zod |
| Runtime host | Home PC |

---

## Guardrails

- NEVER edit schema directly.
- NEVER let the client set `completedAt` — server derives it from status change.
- ALWAYS preserve `LearningItem` history on `DROPPED` (do not delete).

---

## Session Start Prompt

> Read `Module M09 Learning.agent.md`. We are [adding / fixing] [feature]. Hand-offs: Architect → Backend → Frontend → Test E2E.

---

## Audit Log

| Date | Change | Reason |
|---|---|---|
| 2026-06-22 | Initial creation | Module agent layer introduced |
