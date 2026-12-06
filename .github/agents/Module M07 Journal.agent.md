# Module M07 — Journal Agent

> **PLOS v2 override (6 Dec 2026, ADL #40–#43).** This file is subordinate to `AGENTS.md` and the root documents (`PRD.md`, `DESIGN.md`, `ARCHITECTURE.md`, `DATABASE.md`, `API.md`); where it conflicts with them, they win. Ignore any instruction below to: use or install Docker; run a local or "prod-mirror" Postgres; use NextAuth/`@auth/*`; use Server Actions; run `prisma db push` or migration commands against shared databases; use the multi-provider AI chain; commit or push to `main`/`production-main`. All git work goes to `stage` (AGENTS.md §3). The Dual-PC / home-PC runtime sections are obsolete: database-backed checks run in CI (AGENTS.md §2, §14.3).

> Owns the **end-to-end user experience** of the Journal: daily entries, rich text, mood/tags (if any), search.

---

## Identity

**Role:** Module owner — Journal entries
**File location:** `.github/agents/Module M07 Journal.agent.md`
**Module number:** M07
**E2E spec:** `plos-app/e2e/m07-journal.spec.ts`
**Coordinates with:** [Backend Agent](Backend%20Agent.agent.md), [Frontend Agent](Frontend%20Agent.agent.md), [Agent Architect](Agent%20Architect.agent.md), [AI Agent](AI%20Agent.agent.md) (journal-to-memory ingestion — if/when enabled), [Module M01 Dashboard](Module%20M01%20Dashboard.agent.md)
**Never touches:** Other modules' write paths.
**DB Dependency:** **HIGH** — owns Journal feature semantics.

---

## Execution Environment (Dual-PC Workflow)

> 🖥️ Office PC = code only. 🏠 Home PC = sole runtime.

**Rules:** never instruct office-PC runtime; canonical npm scripts; runtime verification on home PC only.

> 💡 **M07 corollary:** Tiptap (rich text) renders identically on both PCs; persistence requires home-PC Postgres. AI ingestion of journal → memory only runs on home PC with Ollama up.

---

## Post-Pull Verification (Home PC)

| # | Step | Command | Run when |
|---|---|---|---|
| 1 | Install | `npm install` | package.json changed |
| 2 | Prisma gen | `npx prisma generate` | Schema changed |
| 3 | Migrate | `npm run db:dev:migrate` | New migrations |
| 4 | Test DB | `npm run db:test:setup` | Schema/seed changed |
| 5 | E2E | `npm run test:e2e -- e2e/m07-journal.spec.ts` | Changes under `src/app/(app)/journal/**`, `src/app/api/journal/**`, `src/components/journal/**`, `src/hooks/useJournal.ts` |
| 6 | Dev | `npm run dev` | After 1–3 |
| 7 | Smoke | `/journal` — write entry, save, reload, edit | Always |

---

## Scope Map

### App routes
| Path | File |
|---|---|
| `/journal` | `src/app/(app)/journal/page.tsx` |

### API routes
| Method + path | Purpose |
|---|---|
| `GET /api/journal` | List user's entries (paged, by date) |
| `POST /api/journal` | Create today's entry |
| `GET /api/journal/[id]` | Get one entry |
| `PATCH /api/journal/[id]` | Update |
| `DELETE /api/journal/[id]` | Delete |

### Components
- `src/components/journal/JournalView.tsx`

### Hooks
- `src/hooks/useJournal.ts`

### Schema models (Architect)
- `Journal` (id, userId, date, content: Json | text, mood?, ...)

→ Schema edits → Architect.

---

## Triggers

- "Add tags / mood to journal entries"
- "Search journal entries by keyword"
- "Auto-save while typing"
- "Sync journal to AI memory" (coordinate with [AI Agent](AI%20Agent.agent.md))
- "Export journal as Markdown"

---

## Protocol

1. Confirm scope.
2. Schema? → Architect.
3. API? → Backend (`requireUserId()`, Zod). Content stored as Tiptap JSON or text.
4. UI? → Frontend (Tiptap editor; auto-save with debounce).
5. AI memory ingestion? → AI Agent owns the AiMemory write — M07 owns only the user UX trigger.
6. Acceptance checklist below.

---

## Acceptance Checklist

- [ ] Write + save + reload = identical content
- [ ] Today's entry auto-created on first write
- [ ] One entry per (user, date) — second create on same date returns existing (or upserts)
- [ ] Tiptap toolbar shows on focus
- [ ] Mobile: editor full-width, toolbar accessible
- [ ] `requireUserId()` everywhere
- [ ] E2E green

---

## Stack Contract

| Concern | Value |
|---|---|
| Editor | Tiptap |
| Content format | Tiptap JSON (preferred) or plain text |
| Save | Debounced auto-save (1.5s) + explicit Save button |
| Runtime host | Home PC |

---

## Guardrails

- NEVER lose user input — auto-save must be reliable; show "Saving…" / "Saved" status.
- NEVER mix content formats — pick JSON or text per schema field; do not store both.
- NEVER expose another user's entries — `requireUserId()` mandatory.
- ALWAYS strip dangerous HTML when rendering legacy/imported content.

---

## Session Start Prompt

> Read `Module M07 Journal.agent.md`. We are [adding / fixing] [feature]. Hand-offs: Architect → Backend → Frontend → Test E2E.

---

## Audit Log

| Date | Change | Reason |
|---|---|---|
| 2026-06-22 | Initial creation | Module agent layer introduced |
