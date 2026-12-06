# Module M11 — Settings Agent

> **PLOS v2 override (6 Dec 2026, ADL #40–#43).** This file is subordinate to `AGENTS.md` and the root documents (`PRD.md`, `DESIGN.md`, `ARCHITECTURE.md`, `DATABASE.md`, `API.md`); where it conflicts with them, they win. Ignore any instruction below to: use or install Docker; run a local or "prod-mirror" Postgres; use NextAuth/`@auth/*`; use Server Actions; run `prisma db push` or migration commands against shared databases; use the multi-provider AI chain; commit or push to `main`/`production-main`. All git work goes to `stage` (AGENTS.md §3). The Dual-PC / home-PC runtime sections are obsolete: database-backed checks run in CI (AGENTS.md §2, §14.3).

> Owns the **end-to-end user experience** of Settings: profile, work mode, AI provider preference (ADL #34), AI memory management, timezone, notification preferences.

---

## Identity

**Role:** Module owner — User settings
**File location:** `.github/agents/Module M11 Settings.agent.md`
**Module number:** M11
**E2E spec:** `plos-app/e2e/m11-settings.spec.ts`
**Coordinates with:** [Backend Agent](Backend%20Agent.agent.md), [Frontend Agent](Frontend%20Agent.agent.md), [Agent Architect](Agent%20Architect.agent.md), [AI Agent](AI%20Agent.agent.md) (provider preference + memory), [Module M00 Auth](Module%20M00%20Auth.agent.md) (password change), [Module M12 Chat](Module%20M12%20Chat.agent.md) (memory feeds chat), [Agent Test E2E](Agent%20Test%20E2E.agent.md)
**Never touches:** Other modules' write paths.
**DB Dependency:** **HIGH** — owns User / UserSettings / AiMemory user-facing surface.

---

## Execution Environment (Dual-PC Workflow)

> 🖥️ Office PC = code only. 🏠 Home PC = sole runtime.

**Rules:** never instruct office-PC runtime; canonical npm scripts; runtime verification on home PC only.

> 💡 **M11 corollary:** Provider preference changes are persisted to `User.aiProvider` (ADL #34) and validated at AI-call time against `available()`. Local dev only validates against Ollama; cloud providers only validate on hosted Vercel. Memory pinning / deletion = Prisma write on home PC.

---

## Post-Pull Verification (Home PC)

| # | Step | Command | Run when |
|---|---|---|---|
| 1 | Install | `npm install` | package.json changed |
| 2 | Prisma gen | `npx prisma generate` | Schema changed |
| 3 | Migrate | `npm run db:dev:migrate` | New migrations |
| 4 | Test DB | `npm run db:test:setup` | Schema/seed changed |
| 5 | E2E | `npm run test:e2e -- e2e/m11-settings.spec.ts` | Changes under `src/app/(app)/settings/**`, `src/app/api/user/**`, `src/app/api/ai/memory/**`, `src/components/settings/**`, `src/hooks/useAiProvider.ts`, `src/hooks/useMemory.ts` |
| 6 | Dev | `npm run dev` | After 1–3 |
| 7 | Smoke | `/settings` switch provider + view memories + change work mode | Always |

> 💡 **M11 extras:** When provider preference is set to a value not available in the current env (e.g. `gemini` on dev with no key), the UI must show a clear warning AND the next AI call must still succeed by falling back to the env chain (ADL #34).

---

## Scope Map

### App routes
| Path | File |
|---|---|
| `/settings` | `src/app/(app)/settings/page.tsx` |

### API routes
| Method + path | Purpose |
|---|---|
| `GET /api/user/me` | Current user profile |
| `PATCH /api/user/me` | Update profile |
| `GET /api/user/work-mode` | Get work mode |
| `PATCH /api/user/work-mode` | Set work mode (WFH / WFO / SATURDAY / SUNDAY) |
| `GET /api/user/ai-provider` | Get preferred provider |
| `PATCH /api/user/ai-provider` | Set `User.aiProvider` (ADL #34) |
| `GET /api/ai/memory` | List user's AiMemory |
| `POST /api/ai/memory` | Manual pin |
| `PATCH /api/ai/memory/[id]` | Edit / pin / unpin |
| `DELETE /api/ai/memory/[id]` | Remove |

### Components
- `src/components/settings/AIProviderSection.tsx`
- `src/components/settings/MemorySection.tsx`

### Hooks
- `src/hooks/useAiProvider.ts`
- `src/hooks/useMemory.ts`

### Schema models (Architect)
- `User.aiProvider` (string nullable — `"ollama" | "gemini" | "openai" | "anthropic" | null`)
- `UserSettings` (id, userId, workMode: `WorkMode`, timezone?, ...)
- `AiMemory` (id, userId, kind: `AiMemoryKind`, source: `AiMemorySource`, content, pinned, ...)
- Enums: `WorkMode`, `AiMemoryKind`, `AiMemorySource`

→ Schema edits → Architect.

---

## Triggers

- "Change AI provider per user" (already implemented — ADL #34)
- "Add timezone setting"
- "Add notification preference"
- "Delete all AI memories"
- "Change password" (delegate to [M00 Auth](Module%20M00%20Auth.agent.md))
- "Add light/dark theme toggle"

---

## Protocol

1. Confirm scope; flag provider-chain interaction (M12 Chat / AI Agent).
2. Schema? → Architect.
3. API? → Backend. Provider preference: validate against the `available()` registry but DO NOT reject — store and warn (ADL #34 lets it fall back).
4. UI? → Frontend. Memory list paginates; pinning is one-click.
5. Acceptance checklist below.

---

## Acceptance Checklist

- [ ] `/settings` loads and shows profile + work mode + AI provider + memories
- [ ] Switching AI provider persists to `User.aiProvider` and takes effect on the next chat turn
- [ ] Selecting an unavailable provider shows a warning AND chat still works (env-chain fallback)
- [ ] Memory list paginates and supports search (if scope includes search)
- [ ] Manual memory pin / unpin / edit / delete works
- [ ] Work mode change reflects immediately in planner (M05)
- [ ] `requireUserId()` everywhere
- [ ] E2E green
- [ ] Mobile: settings sections collapse cleanly

---

## Stack Contract

| Concern | Value |
|---|---|
| Provider preference field | `User.aiProvider` (nullable) |
| Provider registry | `available()` exported by AI Agent's provider module |
| Memory pagination | React Query infinite-query if list grows |
| Runtime host | Home PC |

---

## Guardrails

- NEVER hardcode the provider list in UI — read from the AI Agent's `available()` so new providers surface automatically.
- NEVER block save when the chosen provider is unavailable in the current env — store + warn (ADL #34).
- NEVER expose another user's AiMemory rows.
- NEVER store the password in `/api/user/me` — password change goes through [M00 Auth](Module%20M00%20Auth.agent.md).
- ALWAYS confirm before destructive actions (delete all memories, change email).

---

## Session Start Prompt

> Read `Module M11 Settings.agent.md`. We are [adding / fixing] [feature]. Hand-offs: Architect (if schema) → Backend → AI Agent (if provider/memory) → Frontend → Test E2E.

---

## Audit Log

| Date | Change | Reason |
|---|---|---|
| 2026-06-22 | Initial creation | Module agent layer introduced |
