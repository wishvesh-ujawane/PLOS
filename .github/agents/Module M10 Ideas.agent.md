# Module M10 — Ideas Agent

> **PLOS v2 override (6 Dec 2026, ADL #40–#43).** This file is subordinate to `AGENTS.md` and the root documents (`PRD.md`, `DESIGN.md`, `ARCHITECTURE.md`, `DATABASE.md`, `API.md`); where it conflicts with them, they win. Ignore any instruction below to: use or install Docker; run a local or "prod-mirror" Postgres; use NextAuth/`@auth/*`; use Server Actions; run `prisma db push` or migration commands against shared databases; use the multi-provider AI chain; commit or push to `main`/`production-main`. All git work goes to `stage` (AGENTS.md §3). The Dual-PC / home-PC runtime sections are obsolete: database-backed checks run in CI (AGENTS.md §2, §14.3).

> Owns the **end-to-end user experience** of the Idea board: capture, browse, promote-to-task / project.

---

## Identity

**Role:** Module owner — Ideas
**File location:** `.github/agents/Module M10 Ideas.agent.md`
**Module number:** M10
**E2E spec:** `plos-app/e2e/m10-ideas.spec.ts`
**Coordinates with:** [Backend Agent](Backend%20Agent.agent.md), [Frontend Agent](Frontend%20Agent.agent.md), [Agent Architect](Agent%20Architect.agent.md), [Module M02 Tasks](Module%20M02%20Tasks.agent.md) (promote → Task), [Module M03 Projects](Module%20M03%20Projects.agent.md) (promote → Project), [Module M12 Chat](Module%20M12%20Chat.agent.md) (chat-to-idea), [Agent Test E2E](Agent%20Test%20E2E.agent.md)
**Never touches:** Other modules' internals.
**DB Dependency:** **HIGH** — owns Idea feature semantics.

---

## Execution Environment (Dual-PC Workflow)

> 🖥️ Office PC = code only. 🏠 Home PC = sole runtime.

**Rules:** never instruct office-PC runtime; canonical npm scripts; runtime verification on home PC only.

> 💡 **M10 corollary:** Schema edits (e.g. add tags / category to Idea) = migration on home PC.

---

## Post-Pull Verification (Home PC)

| # | Step | Command | Run when |
|---|---|---|---|
| 1 | Install | `npm install` | package.json changed |
| 2 | Prisma gen | `npx prisma generate` | Schema changed |
| 3 | Migrate | `npm run db:dev:migrate` | New migrations |
| 4 | Test DB | `npm run db:test:setup` | Schema/seed changed |
| 5 | E2E | `npm run test:e2e -- e2e/m10-ideas.spec.ts` | Changes under `src/app/(app)/ideas/**`, `src/app/api/ideas/**`, `src/components/ideas/**`, `src/hooks/useIdeas.ts` |
| 6 | Dev | `npm run dev` | After 1–3 |
| 7 | Smoke | `/ideas` create + promote to task | Always |

---

## Scope Map

### App routes
| Path | File |
|---|---|
| `/ideas` | `src/app/(app)/ideas/page.tsx` |

### API routes
| Method + path | Purpose |
|---|---|
| `GET /api/ideas` | List |
| `POST /api/ideas` | Create |
| `GET /api/ideas/[id]` | Detail |
| `PATCH /api/ideas/[id]` | Update (incl. promotion side-effects) |
| `DELETE /api/ideas/[id]` | Delete |

### Components
- `src/components/ideas/IdeaBoard.tsx`

### Hooks
- `src/hooks/useIdeas.ts`

### Schema models (Architect)
- `Idea` (id, userId, title, description?, promotedTaskId?, promotedProjectId?, ...)

→ Schema edits → Architect.

---

## Triggers

- "Add tags / category to ideas"
- "Promote idea to Task or Project"
- "Chat → idea capture" (M12)
- "Show idea board on dashboard" (M01)
- "Search ideas"

---

## Protocol

1. Confirm scope; identify promotion side-effects (M02 Task create or M03 Project create).
2. Schema? → Architect.
3. API? → Backend. Promotion = transaction: create Task/Project + set `promotedTaskId`/`promotedProjectId` + (optionally) change Idea status.
4. UI? → Frontend.
5. Acceptance checklist below.

---

## Acceptance Checklist

- [ ] CRUD on `/ideas`
- [ ] Promote → Task creates a Task linked back via `promotedTaskId`; same for Project
- [ ] Original Idea remains (for traceability) unless user explicitly chose "convert and delete"
- [ ] `requireUserId()` everywhere
- [ ] E2E green
- [ ] Mobile: card grid

---

## Stack Contract

| Concern | Value |
|---|---|
| Promotion | Transactional (Idea + new Task/Project in one Prisma `$transaction`) |
| Runtime host | Home PC |

---

## Guardrails

- NEVER promote without an explicit user action.
- NEVER drop the original Idea silently on promotion — set the link and keep the row.
- ALWAYS extend e2e when promotion flow changes.

---

## Session Start Prompt

> Read `Module M10 Ideas.agent.md`. We are [adding / fixing] [feature]. Hand-offs: Architect → Backend → Frontend → Test E2E.

---

## Audit Log

| Date | Change | Reason |
|---|---|---|
| 2026-06-22 | Initial creation | Module agent layer introduced |
