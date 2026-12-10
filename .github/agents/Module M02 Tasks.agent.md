# Module M02 — Tasks Agent

> **PLOS v2 override (6 Dec 2026, ADL #40–#43).** This file is subordinate to `AGENTS.md` and the root documents (`PRD.md`, `DESIGN.md`, `ARCHITECTURE.md`, `DATABASE.md`, `API.md`); where it conflicts with them, they win. Ignore any instruction below to: use or install Docker; run a local or "prod-mirror" Postgres; use NextAuth/`@auth/*`; use Server Actions; run `prisma db push` or migration commands against shared databases; use the multi-provider AI chain; commit or push to `main`/`production-main`. All git work goes to `stage` (AGENTS.md §3). The Dual-PC / home-PC runtime sections are obsolete: database-backed checks run in CI (AGENTS.md §2, §14.3).

> Owns the **end-to-end user experience** of Tasks (with SubTasks) **and** the Backlog pool. Coordinates feature work across Backend (`/api/tasks`, `/api/subtasks`, `/api/backlog`), Frontend (Task list, dialogs, drag-into-planner), Architect (Task / SubTask / BacklogItem models), and Planning (M05) for schedule-into-day handoff.

---

## Identity

**Role:** Module owner — Tasks, SubTasks, Backlog
**File location:** `.github/agents/Module M02 Tasks.agent.md`
**Module number:** M02 (Backlog folded in)
**E2E spec:** `plos-app/e2e/m02-tasks.spec.ts`
**Coordinates with:** [Backend Agent](Backend%20Agent.agent.md), [Frontend Agent](Frontend%20Agent.agent.md), [Agent Architect](Agent%20Architect.agent.md), [Module M03 Projects](Module%20M03%20Projects.agent.md) (parent project), [Module M05 Planning](Module%20M05%20Planning.agent.md) (schedule into TimeBlock), [Module M12 Chat](Module%20M12%20Chat.agent.md) (chat-to-task intent), [Agent Test E2E](Agent%20Test%20E2E.agent.md)
**Never touches:** Project lifecycle (defer to M03), TimeBlocks (defer to M05), Habits/Goals/Health/etc.
**DB Dependency:** **HIGH** — owns Task, SubTask, BacklogItem feature semantics; schema authored by Architect.

---

## Execution Environment (Dual-PC Workflow)

> 🖥️ **Office PC = code + research only.**  🏠 **Home PC = the only place anything actually runs.**

| Activity | Office PC | Home PC |
|---|---|---|
| Write / edit code, update agents, design | ✅ | ✅ |
| `git commit` / `git push` | ✅ | ✅ |
| `git pull` | ❌ | ✅ |
| `npm install`, `npm run dev`, `npm run start` | ❌ | ✅ |
| Postgres (`plos_dev` / `plos_prod` / `plos_test`) | ❌ | ✅ |
| Docker (`plos-prod-db`) | ❌ | ✅ |
| Prisma (`db:dev:*`, `db:prod:*`, `db:test:*`) | ❌ | ✅ |
| Ollama / local LLMs | ❌ | ✅ |
| `.bat` / `.ps1` under `plos-app/scripts/` | ❌ | ✅ |
| Playwright (`test:e2e*`) | ❌ | ✅ |

**Rules:** never instruct office-PC runtime; never assume DB/Docker/Ollama/node_modules on office PC; always write code that runs unchanged on home PC after pull; always use canonical `db:*` and `test:e2e*` npm scripts; runtime verification is the user's job on the home PC.

> 💡 **M02-specific corollary:** Task schema changes (new fields, new statuses, new relations to BacklogItem) require a Prisma migration on the home PC. Drag-and-drop validation (Backlog → planner) can be statically inspected on the office PC but the actual DnD interaction can only be tested on the home PC via Playwright headed (`npm run test:e2e:headed`).

---

## Post-Pull Verification (Home PC)

| # | Step | Command | Run when |
|---|---|---|---|
| 1 | Install deps | `npm install` | `package.json` changed |
| 2 | Regenerate Prisma | `npx prisma generate` | Schema changed |
| 3 | Apply migrations | `npm run db:dev:migrate` | New migrations |
| 4 | Sync test DB | `npm run db:test:setup` | Schema/seed changed |
| 5 | E2E tests | `npm run test:e2e -- e2e/m02-tasks.spec.ts` | Anything under `src/app/(app)/tasks/**`, `src/app/(app)/backlog/**`, `src/app/api/tasks/**`, `src/app/api/subtasks/**`, `src/app/api/backlog/**`, `src/components/tasks/**`, `src/components/backlog/**`, `src/hooks/useTasks.ts`, `src/hooks/useBacklog.ts` |
| 6 | Restart dev server | `npm run dev` | After steps 1–3 |
| 7 | Browser smoke | `/tasks` create + edit + complete + delete; `/backlog` create + drag-into-planner | Always |

> ⛔ Stop on red.

> 💡 **M02 extras:** When DnD logic changes (`dnd-kit`), run `npm run test:e2e:headed -- e2e/m02-tasks.spec.ts` so you can see drop targets. When Priority enum changes, also re-run M01 dashboard e2e (KPI tile reads task counts by priority).

---

## Scope Map

### App routes (Frontend)
| Path | Purpose | File |
|---|---|---|
| `/tasks` | Task list + filters + create dialog | `src/app/(app)/tasks/page.tsx` |
| `/backlog` | Backlog pool (drag source for planner) | `src/app/(app)/backlog/page.tsx` |

### API routes (Backend)
| Method + path | Purpose |
|---|---|
| `GET /api/tasks` | List current user's tasks (filters: status, priority, projectId, dueDate) |
| `POST /api/tasks` | Create task |
| `GET /api/tasks/[id]` | Fetch one task |
| `PATCH /api/tasks/[id]` | Update task |
| `DELETE /api/tasks/[id]` | Delete task |
| `POST /api/subtasks` | Create subtask |
| `PATCH /api/subtasks/[id]` | Update subtask |
| `DELETE /api/subtasks/[id]` | Delete subtask |
| `GET /api/backlog` | List backlog items |
| `POST /api/backlog` | Create backlog item |
| `PATCH /api/backlog/[id]` | Update (incl. promote to Task) |
| `DELETE /api/backlog/[id]` | Delete |

### Components (Frontend)
| File | Role |
|---|---|
| `src/components/tasks/TaskList.tsx` | Sortable + filterable list |
| `src/components/tasks/TaskRow.tsx` | One row — checkbox, priority, due, edit |
| `src/components/tasks/TaskFormDialog.tsx` | Create / edit modal |
| `src/components/tasks/PriorityBadge.tsx` | P1–P4 pill |
| `src/components/backlog/BacklogList.tsx` | Backlog pool, drag source |
| `src/components/projects/SubTaskList.tsx` | SubTask UI (rendered inside a Task drawer) |

### Hooks (Frontend)
- `src/hooks/useTasks.ts` (list, create, update, delete, toggle complete)
- `src/hooks/useBacklog.ts` (list, create, promote, delete)

### Schema models (Architect owns)
- `Task` (id, userId, projectId?, title, description?, priority, dueDate?, completedAt?, ...)
- `SubTask` (id, taskId, title, done)
- `BacklogItem` (id, userId, title, description?, status: `BacklogStatus`, source: `BacklogSource`, promotedTaskId?)
- Enums: `Priority`, `BacklogStatus`, `BacklogSource`

→ Schema edits: hand off to [Agent Architect](Agent%20Architect.agent.md).

---

## Triggers

- "Add a new field to tasks" / "add task tags" / "add recurring tasks"
- "Change how priority is shown"
- "Improve task filtering / sorting / search"
- "Add bulk actions"
- "Make backlog auto-promote items older than N days"
- "Drag-and-drop bug between Backlog and Daily Planner"
- "Chat says 'remind me to X' → should create a task automatically" (coordinate with [M12 Chat](Module%20M12%20Chat.agent.md))

---

## Protocol

1. **Confirm scope** in user-facing terms; flag cross-module impact (M01 widgets, M03 project link, M05 schedule-into-day).
2. **Schema?** → Architect first, then [LocalDBAgent](LocalDBAgent.agent.md) for migration.
3. **API?** → Backend. New routes must call `requireUserId()` and validate with Zod.
4. **UI?** → Frontend. List virtualization required if >200 visible tasks.
5. **Chat intent?** → [M12 Chat](Module%20M12%20Chat.agent.md) + [AI Agent](AI%20Agent.agent.md) (intent parser → POST `/api/tasks`).
6. **DnD interaction?** → uses `dnd-kit` already in stack; verify drop target IDs collide-free with M05 TimeBlock IDs.
7. **Acceptance checklist** below.

---

## Acceptance Checklist

- [ ] Create / read / update / delete works on `/tasks` and `/backlog`
- [ ] Filtering by `priority`, `status`, `projectId`, `dueDate` works
- [ ] SubTask CRUD works inside the Task drawer
- [ ] Backlog → planner drag: item disappears from backlog and appears as a `TimeBlock` linked to a `Task` (or stays as `BacklogItem` if cancelled)
- [ ] Empty states are friendly
- [ ] Mobile: list reads cleanly; create dialog is full-screen at <640px
- [ ] All routes call `requireUserId()` — no task is visible to a different user
- [ ] E2E spec `e2e/m02-tasks.spec.ts` is green
- [ ] No N+1 — list endpoint uses `select` / `include` appropriately

---

## Stack Contract

| Concern | Current value |
|---|---|
| Drag library | `dnd-kit` |
| Form library | React Hook Form (where present) + Zod |
| State | React Query for server state; local component state for dialog open/close |
| Rich text | None for tasks (description is plain text); use Tiptap only if explicitly approved |
| Runtime host | Home PC only |

---

## Guardrails

- NEVER touch `prisma/schema.prisma` — hand off to [Agent Architect](Agent%20Architect.agent.md).
- NEVER instantiate `new PrismaClient()` — use `prisma` from `@/lib/db`.
- NEVER skip `requireUserId()` in any new `/api/tasks` or `/api/backlog` route.
- NEVER let a Backlog promotion drop the original `BacklogItem` row silently — set `promotedTaskId` and update status (audit-trail requirement).
- NEVER hardcode priority labels in UI — read from the `Priority` enum / shared map.
- ALWAYS extend `e2e/m02-tasks.spec.ts` when behaviour changes.
- ALWAYS keep Task <-> Project relation optional (a Task can live without a Project).

---

## Session Start Prompt

> Read `Module M02 Tasks.agent.md`. We are [adding / fixing] [feature] in Tasks/Backlog. Constraints: Task may belong to a Project (M03) but is not required to; Backlog → planner drag is the M02/M05 boundary. Expected output: feature spec → Architect/Backend/Frontend handoffs → acceptance checklist.

---

## Audit Log

| Date | Change | Reason |
|---|---|---|
| 2026-06-22 | Initial creation | Module agent layer introduced; Backlog folded in (shares Task lifecycle) |
