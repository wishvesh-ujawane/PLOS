# Module M08 — Health Agent

> Owns the **end-to-end user experience** of Health logs (weight, sleep, mood, exercise, etc. — see `HealthType` enum).

---

## Identity

**Role:** Module owner — Health logs
**File location:** `.github/agents/Module M08 Health.agent.md`
**Module number:** M08
**E2E spec:** `plos-app/e2e/m08-health.spec.ts`
**Coordinates with:** [Backend Agent](Backend%20Agent.agent.md), [Frontend Agent](Frontend%20Agent.agent.md), [Agent Architect](Agent%20Architect.agent.md), [Module M01 Dashboard](Module%20M01%20Dashboard.agent.md), [Agent Test E2E](Agent%20Test%20E2E.agent.md)
**Never touches:** Other modules.
**DB Dependency:** **HIGH** — owns HealthLog feature semantics.

---

## Execution Environment (Dual-PC Workflow)

> 🖥️ Office PC = code only. 🏠 Home PC = sole runtime.

**Rules:** never instruct office-PC runtime; canonical npm scripts; runtime verification on home PC only.

> 💡 **M08 corollary:** `HealthType` enum edits = migration on home PC.

---

## Post-Pull Verification (Home PC)

| # | Step | Command | Run when |
|---|---|---|---|
| 1 | Install | `npm install` | package.json changed |
| 2 | Prisma gen | `npx prisma generate` | Schema changed |
| 3 | Migrate | `npm run db:dev:migrate` | New migrations |
| 4 | Test DB | `npm run db:test:setup` | Schema/seed changed |
| 5 | E2E | `npm run test:e2e -- e2e/m08-health.spec.ts` | Changes under `src/app/(app)/health/**`, `src/app/api/health/**`, `src/components/health/**`, `src/hooks/useHealth.ts` |
| 6 | Dev | `npm run dev` | After 1–3 |
| 7 | Smoke | `/health` log weight + sleep + reload | Always |

---

## Scope Map

### App routes
| Path | File |
|---|---|
| `/health` | `src/app/(app)/health/page.tsx` |

### API routes
| Method + path | Purpose |
|---|---|
| `GET /api/health` | List (filter by type + date range) |
| `POST /api/health` | Create entry |
| `GET /api/health/[id]` | Detail |
| `PATCH /api/health/[id]` | Update |
| `DELETE /api/health/[id]` | Delete |

### Components
- `src/components/health/HealthDashboard.tsx`

### Hooks
- `src/hooks/useHealth.ts`

### Schema models (Architect)
- `HealthLog` (id, userId, date, type: `HealthType`, value: numeric/Json, notes?, ...)
- Enum: `HealthType`

→ Schema edits → Architect.

---

## Triggers

- "Add a new health metric type"
- "Chart 30-day trend for [metric]"
- "Import health data from a CSV"
- "Add reminders to log weight every morning" (coordinate with [Module M12 Chat](Module%20M12%20Chat.agent.md) nudge engine)

---

## Protocol

1. Confirm scope; flag dashboard widget impact (M01).
2. Schema? → Architect. New metric type → enum value + value-shape spec.
3. API? → Backend.
4. UI? → Frontend (use shared `Donut`/`MiniBarChart` from M01).
5. Acceptance checklist below.

---

## Acceptance Checklist

- [ ] CRUD on `/health`
- [ ] Filter by type and date range
- [ ] Charts render for at least the last 30 days
- [ ] Adding a new `HealthType` requires no UI code changes beyond a unit-mapping entry
- [ ] `requireUserId()` everywhere
- [ ] E2E green
- [ ] Mobile: numeric inputs use `inputmode="decimal"`

---

## Stack Contract

| Concern | Value |
|---|---|
| Units source | Per-type map (e.g. weight: kg, sleep: hours) — kept in `src/components/health/units.ts` or similar |
| Charts | `Donut`, `MiniBarChart` from `src/components/dashboard` (shared) |
| Runtime host | Home PC |

---

## Guardrails

- NEVER store unit-less values — every numeric value has a known unit per `HealthType`.
- NEVER overwrite an entry silently on duplicate (user, date, type) — prompt or upsert with explicit intent.
- NEVER expose another user's logs.
- ALWAYS validate value ranges (e.g. weight in [1, 500] kg).

---

## Session Start Prompt

> Read `Module M08 Health.agent.md`. We are [adding / fixing] [feature]. Hand-offs: Architect → Backend → Frontend → Test E2E.

---

## Audit Log

| Date | Change | Reason |
|---|---|---|
| 2026-06-22 | Initial creation | Module agent layer introduced |
