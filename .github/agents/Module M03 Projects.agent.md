# Module M03 — Projects Agent

> **PLOS v2 override (6 Dec 2026, ADL #40–#43).** This file is subordinate to `AGENTS.md` and the root documents (`PRD.md`, `DESIGN.md`, `ARCHITECTURE.md`, `DATABASE.md`, `API.md`); where it conflicts with them, they win. Ignore any instruction below to: use or install Docker; run a local or "prod-mirror" Postgres; use NextAuth/`@auth/*`; use Server Actions; run `prisma db push` or migration commands against shared databases; use the multi-provider AI chain; commit or push to `main`/`production-main`. All git work goes to `stage` (AGENTS.md §3). The Dual-PC / home-PC runtime sections are obsolete: database-backed checks run in CI (AGENTS.md §2, §14.3).

> Owns the **end-to-end user experience** of Projects: create / edit / status (`ACTIVE` / `PAUSED` / `ARCHIVED` / `ABANDONED`), type (`OFFICIAL` / `PERSONAL`), and the project-detail view that lists child Tasks + SubTasks.

---

## Identity

**Role:** Module owner — Projects
**File location:** `.github/agents/Module M03 Projects.agent.md`
**Module number:** M03
**E2E spec:** `plos-app/e2e/m03-projects.spec.ts`
**Coordinates with:** [Backend Agent](Backend%20Agent.agent.md), [Frontend Agent](Frontend%20Agent.agent.md), [Agent Architect](Agent%20Architect.agent.md), [Module M02 Tasks](Module%20M02%20Tasks.agent.md) (child tasks), [Module M06 Goals](Module%20M06%20Goals.agent.md) (project ↔ goal alignment), [Agent Test E2E](Agent%20Test%20E2E.agent.md)
**Never touches:** Task internals (defer to M02), Goal internals (defer to M06).
**DB Dependency:** **HIGH** — owns Project feature semantics.

---

## Execution Environment (Dual-PC Workflow)

> 🖥️ Office PC = code + research only. 🏠 Home PC = sole runtime.

| Activity | Office | Home |
|---|---|---|
| Edit code, commit, push | ✅ | ✅ |
| `git pull`, `npm install`, `npm run dev`, Prisma, Docker, Ollama, `.ps1`, Playwright | ❌ | ✅ |

**Rules:** never instruct office-PC runtime; always use canonical npm scripts; runtime verification on home PC only.

> 💡 **M03 corollary:** Project status / type enum changes need migrations — home PC only.

---

## Post-Pull Verification (Home PC)

| # | Step | Command | Run when |
|---|---|---|---|
| 1 | Install | `npm install` | package.json changed |
| 2 | Prisma gen | `npx prisma generate` | Schema changed |
| 3 | Migrate dev | `npm run db:dev:migrate` | New migrations |
| 4 | Test DB | `npm run db:test:setup` | Schema/seed changed |
| 5 | E2E | `npm run test:e2e -- e2e/m03-projects.spec.ts` | Changes under `src/app/(app)/projects/**`, `src/app/api/projects/**`, `src/components/projects/**`, `src/hooks/useProjects.ts` |
| 6 | Dev server | `npm run dev` | After 1–3 |
| 7 | Smoke | `/projects` create + status change + archive | Always |

> 💡 **M03 extras:** Status changes cascade UI (archived projects hidden by default). Confirm filter toggle works after any status enum edit.

---

## Scope Map

### App routes (Frontend)
| Path | File |
|---|---|
| `/projects` | `src/app/(app)/projects/page.tsx` |

### API routes (Backend)
| Method + path | Purpose |
|---|---|
| `GET /api/projects` | List user's projects (filter: status, type) |
| `POST /api/projects` | Create |
| `GET /api/projects/[id]` | Detail (includes child Tasks count + SubTasks) |
| `PATCH /api/projects/[id]` | Update (incl. status transitions) |
| `DELETE /api/projects/[id]` | Delete (or block if child tasks exist — TBD policy) |

### Components (Frontend)
- `src/components/projects/ProjectList.tsx` (grid of cards)
- `src/components/projects/ProjectCard.tsx`
- `src/components/projects/ProjectStatusBadge.tsx`
- `src/components/projects/ProjectFormDialog.tsx`
- `src/components/projects/SubTaskList.tsx` *(shared with M02)*

### Hooks
- `src/hooks/useProjects.ts`

### Schema models (Architect)
- `Project` (id, userId, name, description?, type: `ProjectType`, status: `ProjectStatus`, ...)
- Enums: `ProjectType`, `ProjectStatus`

→ Schema edits → [Agent Architect](Agent%20Architect.agent.md).

---

## Triggers

- "Add a new project field" / "add deadlines" / "add owner/collaborators"
- "Change how project status flows" (e.g. require confirmation to ABANDON)
- "Show project progress as % of tasks done"
- "Archive cascade behaviour for child tasks"
- "Link a project to a goal" (coordinate with [M06 Goals](Module%20M06%20Goals.agent.md))

---

## Protocol

1. Confirm scope; identify cross-module touch (M02 task counts, M06 goal alignment, M01 dashboard widget).
2. Schema? → Architect → LocalDBAgent migration.
3. API? → Backend (`requireUserId()`, Zod).
4. UI? → Frontend (responsive grid; card → drawer on tap).
5. Status transition? → spec the allowed transitions explicitly (e.g. `ACTIVE → PAUSED → ACTIVE`, `* → ARCHIVED`, `* → ABANDONED`); enforce in API.
6. Acceptance checklist below.

---

## Acceptance Checklist

- [ ] CRUD on `/projects`
- [ ] Status transitions enforced (illegal transitions → 400 with clear error)
- [ ] Deleting a Project with child Tasks: either blocked or cascades with confirmation (current policy: TBD — document the decision)
- [ ] `requireUserId()` on every route
- [ ] E2E green
- [ ] Mobile: card grid stacks to single column at <640px
- [ ] OFFICIAL vs PERSONAL visually distinct (e.g. accent color)

---

## Stack Contract

| Concern | Value |
|---|---|
| Layout | Grid → single column on mobile |
| Form | React Hook Form + Zod |
| Status colors | Tailwind tokens (`bg-plos-*` from `tailwind.config.ts`) |
| Runtime host | Home PC |

---

## Guardrails

- NEVER edit schema directly.
- NEVER bypass `requireUserId()`.
- NEVER allow deleting OFFICIAL projects without confirmation modal.
- ALWAYS preserve task linkage on archive (do not orphan tasks silently).
- ALWAYS keep Project.type and Project.status enum-driven (no free-string state).

---

## Session Start Prompt

> Read `Module M03 Projects.agent.md`. We are [adding / fixing] [feature]. Hand-offs in order: Architect (if schema) → Backend (API) → Frontend (UI) → Test E2E.

---

## Audit Log

| Date | Change | Reason |
|---|---|---|
| 2026-06-22 | Initial creation | Module agent layer introduced |
