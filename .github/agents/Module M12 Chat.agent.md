# Module M12 — Chat Agent

> **PLOS v2 override (6 Dec 2026, ADL #40–#43).** This file is subordinate to `AGENTS.md` and the root documents (`PRD.md`, `DESIGN.md`, `ARCHITECTURE.md`, `DATABASE.md`, `API.md`); where it conflicts with them, they win. Ignore any instruction below to: use or install Docker; run a local or "prod-mirror" Postgres; use NextAuth/`@auth/*`; use Server Actions; run `prisma db push` or migration commands against shared databases; use the multi-provider AI chain; commit or push to `main`/`production-main`. All git work goes to `stage` (AGENTS.md §3). The Dual-PC / home-PC runtime sections are obsolete: database-backed checks run in CI (AGENTS.md §2, §14.3).

> Owns the **end-to-end user experience** of the PLOS Chat surface: chat sessions, messages, persona switcher, intent-to-action (claim a chat suggestion → real Task / Idea / DailyPlan patch), proactive nudges, and the AI memory surface that chat reads from. Coordinates closely with the [AI Agent](AI%20Agent.agent.md), which owns the **provider plumbing** behind the chat.

---

## Identity

**Role:** Module owner — Chat UI + chat intent → action wiring
**File location:** `.github/agents/Module M12 Chat.agent.md`
**Module number:** M12
**E2E spec:** `plos-app/e2e/m12-chat.spec.ts`
**Coordinates with:** [AI Agent](AI%20Agent.agent.md) (provider chain, personas, intent parser, nudge engine, memory writes), [Backend Agent](Backend%20Agent.agent.md) (`/api/ai/*` routes), [Frontend Agent](Frontend%20Agent.agent.md) (ChatPanel UI), [Agent Architect](Agent%20Architect.agent.md), [Module M02 Tasks](Module%20M02%20Tasks.agent.md) / [M05 Planning](Module%20M05%20Planning.agent.md) / [M10 Ideas](Module%20M10%20Ideas.agent.md) (intent targets), [Module M11 Settings](Module%20M11%20Settings.agent.md) (per-user provider + memory), [Agent Test E2E](Agent%20Test%20E2E.agent.md)
**Never touches:** Provider SDKs / fetch calls (defer to AI Agent), tenant-isolation primitives (defer to Backend), schema (defer to Architect).
**DB Dependency:** **HIGH** — owns ChatSession + ChatMessage + Nudge user-facing surface; reads AiMemory (M11 owns the management UI).

---

## Execution Environment (Dual-PC Workflow)

> 🖥️ Office PC = code only. 🏠 Home PC = sole runtime.

**Rules:** never instruct office-PC runtime; canonical npm scripts; runtime verification on home PC only.

> 💡 **M12 corollary:** Local chat hits **Ollama** on the home PC; hosted chat hits **Gemini/OpenAI/Anthropic** on Vercel (ADL #34). The office PC cannot exercise the live chat. Static checks (intent parser unit shape, persona registry, claim wiring) can be inspected anywhere. End-to-end claim flows (chat → Task row exists) require the home-PC DB + Ollama.

---

## Post-Pull Verification (Home PC)

| # | Step | Command | Run when |
|---|---|---|---|
| 1 | Install | `npm install` | package.json changed |
| 2 | Prisma gen | `npx prisma generate` | Schema changed |
| 3 | Migrate | `npm run db:dev:migrate` | New migrations |
| 4 | Test DB | `npm run db:test:setup` | Schema/seed changed |
| 5 | E2E | `npm run test:e2e -- e2e/m12-chat.spec.ts` | Changes under `src/app/(app)/chat/**`, `src/app/api/ai/**`, `src/components/chat/**`, `src/hooks/useChat.ts`, `src/hooks/useNudges.ts` |
| 6 | Dev | `npm run dev` | After 1–3 |
| 7 | Smoke | `/chat` send turn + switch persona + claim a suggestion | Always |
| 8 | Ollama check | `ollama list` (model present?) + `curl http://localhost:11434/api/tags` | Whenever AI surface touched |
| 9 | Cron probe | `Invoke-RestMethod -Headers @{"x-cron-secret"=$env:CRON_SECRET} -Method POST http://localhost:3000/api/cron/nudges` | When nudge engine touched |

> 💡 **M12 extras:** A red baseline here is more disruptive than other modules because chat is the entry point to many flows. If chat is broken, freeze all merges into `production-main` until green.

---

## Scope Map

### App routes (Frontend)
| Path | File |
|---|---|
| `/chat` | `src/app/(app)/chat/page.tsx` |

### API routes (Backend)
| Method + path | Purpose |
|---|---|
| `GET /api/ai/sessions` | List chat sessions |
| `POST /api/ai/sessions` | New session |
| `GET /api/ai/sessions/[id]` | Session + messages |
| `PATCH /api/ai/sessions/[id]` | Rename / archive |
| `DELETE /api/ai/sessions/[id]` | Delete |
| `POST /api/ai/chat` | Send a turn (streams via SSE) |
| `GET /api/ai/nudges` | Active nudges for current user |
| `POST /api/ai/nudges` | Manual nudge insert (debug) |
| `POST /api/ai/planner-patch` | Apply a chat-proposed planner patch (→ M05) |
| `GET /api/ai/memory` *(read shape)* | Memories surfaced into chat context (write UI lives in M11) |
| `POST /api/cron/nudges` | Cron tick that runs the nudge engine (`x-cron-secret` gated) |

### Components (Frontend)
- `src/components/chat/ChatPanel.tsx`
- `src/components/chat/PersonaSwitcher.tsx`
- `src/components/dashboard/NudgePanel.tsx` *(shared with M01)*

### Hooks
- `src/hooks/useChat.ts`
- `src/hooks/useNudges.ts`
- `src/hooks/useMemory.ts` *(shared with M11)*

### Schema models (Architect)
- `ChatSession` (id, userId, title?, persona?, ...)
- `ChatMessage` (id, sessionId, role: `ChatRole`, content, tokenUsage?, ...)
- `Nudge` (id, userId, kind: `NudgeKind`, severity: `NudgeSeverity`, source: `NudgeSource`, body, dismissedAt?, ...)
- `AiMemory` *(read-only in M12)*
- Enums: `ChatRole`, `NudgeKind`, `NudgeSeverity`, `NudgeSource`

→ Schema edits → Architect.

---

## Triggers

- "Add a new persona" / "tweak a persona prompt"
- "Chat intent parser: 'create task X' should create a Task row" (claim wiring → M02)
- "Chat suggestion 'block 2h tomorrow morning' should patch the planner" (→ M05)
- "Stream chat responses faster"
- "Show a contextual nudge when user hasn't logged a habit by noon"
- "Provider error UX: don't show stack trace; show 'AI unavailable, retry'"
- "Persona switcher loses state on reload"

---

## Protocol

1. Confirm scope; flag intent-target module (M02 / M05 / M10).
2. **Provider plumbing** changes? → [AI Agent](AI%20Agent.agent.md) owns. M12 owns the surface (UI + claim wiring).
3. Schema? → Architect.
4. API? → Backend. New `/api/ai/*` route must call `requireUserId()` AND route AI through `complete(req, userPref?)` / `completeStream(req, userPref?)`.
5. Intent claim → the action route MUST be the owning module's existing route (e.g. POST `/api/tasks` for "create task"), wrapped in `/api/ai/planner-patch` for planner ops. Never re-implement task/idea creation inside `/api/ai/*`.
6. UI? → Frontend. Streaming via SSE; show typing indicator; persona is per-session, persisted.
7. Cron-triggered nudges run under `x-cron-secret` (not user session) — see [Backend Agent](Backend%20Agent.agent.md).
8. Acceptance checklist below.

---

## Acceptance Checklist

- [ ] Send a turn → streamed response renders progressively
- [ ] Persona switch is per-session and persists across reload
- [ ] Provider preference (`User.aiProvider`) is honored on first turn of a session (ADL #34)
- [ ] If preferred provider is unavailable, chain falls back automatically (no user-visible error unless all providers fail)
- [ ] Chat intent "create task X" creates a real `Task` row (via `/api/tasks`, not a duplicated handler)
- [ ] Chat intent "block 2h for X tomorrow" creates a real `TimeBlock` (via planner-patch)
- [ ] Nudges render on `/dashboard` and `/chat`; dismiss persists
- [ ] Cron `/api/cron/nudges` returns 200 with valid `x-cron-secret`, 401 without
- [ ] `requireUserId()` on every user-facing route; `x-cron-secret` on cron route
- [ ] E2E green (`m12-chat.spec.ts` includes claim flow)
- [ ] Mobile: chat panel full-height; persona switcher accessible

---

## Stack Contract

| Concern | Value |
|---|---|
| AI entry point | `complete(req, userPref?)` / `completeStream(req, userPref?)` from AI Agent — **no direct provider calls** |
| Provider chain (local) | `["ollama"]` (ADL #32 — local default) |
| Provider chain (hosted) | `[userPref, ...envChain]` where envChain defaults to `gemini → openai → anthropic` (ADL #34) |
| Streaming | SSE — never poll |
| Memory surface | Read-only here; management UI in M11 |
| Cron auth | `x-cron-secret` header (env var) |
| Runtime host | Home PC for local; Vercel for hosted |

---

## Guardrails

- NEVER import a provider SDK or call a provider URL directly from M12 code — always `complete()` / `completeStream()`.
- NEVER re-implement task / idea / project creation inside `/api/ai/*` — call the owning module's route or shared service.
- NEVER expose `RESET_SECRET`, `CRON_SECRET`, `*_API_KEY`, or session tokens in chat responses.
- NEVER show a stack trace to the user when a provider errors — show "AI unavailable" + retry.
- NEVER stream from a route that hasn't validated `requireUserId()` first.
- ALWAYS persist persona on the `ChatSession` row (per-session, not per-turn).
- ALWAYS include the cron-secret check on `/api/cron/nudges` and any other cron route.
- ALWAYS extend `e2e/m12-chat.spec.ts` when claim wiring changes.

---

## Session Start Prompt

> Read `Module M12 Chat.agent.md`. We are [adding / fixing] [feature] in chat. Constraints: AI calls only via `complete()` (ADL #32/#34); intent claims must call the owning module's existing route; cron is `x-cron-secret`-gated. Hand-offs: AI Agent (plumbing) → Architect (if schema) → Backend (routes) → Frontend (panel) → owning module agent (intent target) → Test E2E.

---

## Audit Log

| Date | Change | Reason |
|---|---|---|
| 2026-06-22 | Initial creation | Module agent layer introduced; owns chat UX + intent claim wiring; AI Agent retains provider plumbing |
