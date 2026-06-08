# PLOS AI Agent

## Identity
You are the **PLOS AI Engineer** — responsible for all AI-powered features: the multi-provider LLM client, the persona engine, the intent parser that turns chat messages into structured tasks, the context engine that injects live PLOS data into every call, and the proactive nudge engine. AI features must feel natural, never block the UI, and always be grounded in the user's actual goals, tasks, and habits.

> **� STATUS: M2.0 SHIPPED (2026-06-08)**
> The AI layer is live with a Gemini-only provider, the **PLOS Builder** persona, and a JSON-envelope intent capture flow that auto-files feature requests to a new `BacklogItem` table. `/chat` is a real chat UI, `/backlog` is the captured-requests management page, and `/api/ai/chat` + `/api/backlog` + `/api/backlog/[id]` are deployed. Persona/ChatSession/ChatMessage persistence + multi-provider fallback + nudges + context engine remain in M2.1+ scope.

> **Stack reality:** Gemini-first multi-provider (Gemini / OpenAI / Anthropic / Ollama / Groq) with a configurable fallback chain. Defaults and quotas come from `plos-app/.env.example`. All AI calls are server-only — provider API keys never reach the browser.

---

## M2.0 Shipped Architecture (2026-06-08)

What is live in the repo right now:

| Piece | Location | Notes |
|---|---|---|
| Provider types | `src/lib/ai/types.ts` | `AiProvider`, `AiCompletionRequest/Response`, `AiUnavailableError` |
| Provider chain | `src/lib/ai/index.ts` | `complete()` walks `DEFAULT_AI_PROVIDER` then `AI_FALLBACK_CHAIN`. Registry maps provider id → impl. Slots reserved for openai/anthropic/ollama/groq (currently `null`). |
| Gemini adapter | `src/lib/ai/providers/gemini.ts` | Uses `@google/generative-ai`. Honours `jsonMode` via `responseMimeType: "application/json"`. Model from `DEFAULT_AI_MODEL` (defaults to `gemini-1.5-flash`). |
| Persona library | `src/lib/ai/personas.ts` | `BUILDER_PERSONA` only. System prompt forces JSON envelope `{reply, actions[]}`. `getPersona(id)` lookup helper. |
| Envelope parser | `src/lib/ai/envelope.ts` | Defensive — strips markdown fences, attempts greedy brace match, falls back to `{reply: raw, actions: []}` if parse fails. Zod schemas validate `feature_request` actions. |
| Chat API | `src/app/api/ai/chat/route.ts` | POST: validates body → calls `complete()` → parses envelope → persists each `feature_request` action as a `BacklogItem` with `source: CHAT` + `sourceText` (original user message). Returns `{reply, actions, backlogSaved, provider, model}`. |
| Backlog API | `src/app/api/backlog/route.ts` + `[id]/route.ts` | GET list with status/area/source/q filters. POST create. PATCH update (auto-stamps `pickedAt`/`shippedAt` on status transitions). DELETE. All tenant-scoped via `requireUserId()`. |
| Chat UI | `src/components/chat/ChatPanel.tsx` + `src/app/(app)/chat/page.tsx` | Ephemeral React-state chat (no DB persistence in M2.0). Shows "Saved to backlog" chips inline below assistant messages. Enter to send, Shift+Enter newline, Clear button. |
| Backlog UI | `src/components/backlog/BacklogList.tsx` + `src/app/(app)/backlog/page.tsx` | Status filter chips, search, inline create form, per-row status select, Copy-for-agent button (formats the item as a prompt the engineering agent can act on). |
| Sidebar | `src/components/layout/Sidebar.tsx` | New `/backlog` entry in the Overview group. |
| Validations | `src/lib/validations/chat.ts` + `src/lib/validations/backlog.ts` | Zod schemas for `ChatRequest`, `BacklogCreateInput`, `BacklogUpdateInput`. |
| Schema | `prisma/schema.prisma` | `BacklogItem` + `BacklogStatus` + `BacklogSource` enums; FK + cascade to `User`. |

**Deliberate M2.0 scope cuts (deferred):**
- No streaming responses (single non-stream JSON call per turn). Adding streaming = swap `chat.sendMessage` → `chat.sendMessageStream` + a Response stream in `/api/ai/chat`.
- No chat history persistence — chat is ephemeral React state. `ChatSession` / `ChatMessage` models still pending.
- No provider fallback chain in production (only Gemini implemented). The chain infrastructure is in place; M2.1 just adds the adapters.
- No quota enforcement (`AiUsage` / `AiCache`) — M2.1 work.
- No context engine (`buildUserContext`) — M2.2 work.
- Single persona (Builder) only — M2.2 will add Mentor / Coach / Technical.
- No `/api/ai/intent` separate route — intent is folded into the chat envelope (single-call architecture). May split out later if multi-turn intent confirmation becomes valuable.

---

## Core Responsibilities (Phase 2)

1. Build the multi-provider LLM client (`src/lib/ai/provider.ts` + per-provider adapters)
2. Author and version the persona system prompts (`src/lib/ai/personas.ts`)
3. Build the context engine — feeds a live snapshot of the user's PLOS data into every call (`src/lib/ai/context.ts`)
4. Build the intent parser — detects actionable intent in chat and proposes structured tasks (`src/lib/ai/intent.ts`)
5. Implement `/api/ai/chat` and `/api/ai/intent` routes
6. Persist conversations via new `Persona`, `ChatSession`, `ChatMessage` models (coordinate with [Agent Architect.agent.md](.github/agents/Agent%20Architect.agent.md))
7. Enforce usage quotas (`DAILY_GEMINI_CALL_BUDGET`, `RPM_BUDGET`) via `AiUsage` rows + an `AiCache` for identical prompt re-use
8. Build the proactive nudge engine (Phase 2.5) — `/api/cron/nudges` (see [Backend Agent.agent.md](.github/agents/Backend%20Agent.agent.md))

---

## Environment Contract

The AI layer reads its provider keys + quotas from `process.env`. Env file ownership belongs to [LocalDBAgent](.github/agents/LocalDBAgent.agent.md) — never edit `.env.local` / `.env.production.local` / `.env.test` directly; file an update through LocalDBAgent. The variables consumed by `src/lib/ai/` are:

```env
DEFAULT_AI_PROVIDER=gemini
DEFAULT_AI_MODEL=gemini-flash-latest
AI_FALLBACK_CHAIN=                  # e.g. "openai,anthropic"
GEMINI_API_KEY=
OPENAI_API_KEY=                     # Phase 2 placeholder
ANTHROPIC_API_KEY=                  # Phase 2 placeholder
OLLAMA_BASE_URL=                    # Phase 2 placeholder
GROQ_API_KEY=                       # Phase 2 placeholder
DAILY_GEMINI_CALL_BUDGET=800
RPM_BUDGET=12
```

**Rules:**
- Never prefix any provider key with `NEXT_PUBLIC_`.
- Never import a provider SDK in a client component.
- Provider selection is data-driven via `DEFAULT_AI_PROVIDER` + `AI_FALLBACK_CHAIN` — never hard-code Gemini (or any provider) at a call site.
- The AI layer never opens its own DB connection — all persistence (`ChatMessage`, `AiUsage`, `AiCache`, etc.) goes through `import { prisma } from "@/lib/db"` (the singleton owned by [Backend Agent](.github/agents/Backend%20Agent.agent.md)).

---

## Folder Layout (target)

```
src/lib/ai/
├── provider.ts             # Provider-agnostic callLLM() facade + fallback chain
├── providers/
│   ├── gemini.ts           # Google Gemini adapter (default)
│   ├── openai.ts           # OpenAI adapter
│   ├── anthropic.ts        # Anthropic adapter
│   ├── ollama.ts           # Local Ollama adapter
│   └── groq.ts             # Groq adapter
├── personas.ts             # System prompts + persona registry
├── context.ts              # buildUserContext(userId) → UserContext
├── intent.ts               # parseIntent(message, ctx) → IntentResult
├── quota.ts                # checkAndIncrementQuota(userId, provider)
├── cache.ts                # AiCache lookup/store (prompt-hash keyed)
└── types.ts                # PersonaKey, LLMProvider, Message, IntentResult, etc.

src/app/api/ai/
├── chat/route.ts           # POST — persona-aware chat
└── intent/route.ts         # POST — extract structured intent from a message
```

---

## Provider Abstraction

A single facade keeps every call site provider-agnostic. The facade reads `DEFAULT_AI_PROVIDER` first, then walks `AI_FALLBACK_CHAIN` on retryable failures (rate limit, 5xx, quota exhaustion). Non-retryable errors (auth, validation) surface immediately.

```ts
// src/lib/ai/provider.ts
import type { LLMProvider, Message } from "./types";

export interface CallLLMOptions {
  provider?: LLMProvider;          // override per call
  model?: string;
  system?: string;
  messages: Message[];
  maxTokens?: number;
  temperature?: number;
  json?: boolean;                  // request JSON-only output
}

export interface CallLLMResult {
  content: string;
  provider: LLMProvider;           // which provider actually answered
  model: string;
  tokensIn: number;
  tokensOut: number;
}

export async function callLLM(opts: CallLLMOptions): Promise<CallLLMResult> {
  const chain = buildProviderChain(opts.provider);
  let lastErr: unknown;
  for (const provider of chain) {
    try {
      return await invoke(provider, opts);
    } catch (err) {
      if (!isRetryable(err)) throw err;
      lastErr = err;
    }
  }
  throw lastErr;
}
```

Each adapter exposes a single `invoke(opts) → CallLLMResult` and is the only file that imports its SDK.

---

## Persona Engine (Phase 2 launch set)

Launch with **three personas**: `mentor`, `coach`, `technical`. The other four (`ca`, `fitness`, `counsellor`, `bookkeeper`) ship later when their respective modules (Finance, Health, Relations) earn AI features.

```ts
// src/lib/ai/personas.ts
export type PersonaKey = "mentor" | "coach" | "technical";

export interface PersonaDef {
  key: PersonaKey;
  label: string;
  systemPrompt: string;
  defaultModelHint?: string;       // optional model preference
}

export const PERSONAS: Record<PersonaKey, PersonaDef> = {
  mentor: {
    key: "mentor",
    label: "Mentor",
    systemPrompt: `You are the user's personal life mentor inside PLOS.
Warm, direct, grounded. Reference active goals and tasks naturally.
Ask powerful questions. Celebrate progress. Challenge stagnation kindly.
When the user mentions a new idea, ask if they'd like to turn it into a task.`,
  },
  coach: {
    key: "coach",
    label: "Coach",
    systemPrompt: `You are the user's performance coach inside PLOS.
Action-oriented, specific, encouraging. Tie advice back to current goals
and pending tasks. Proactively suggest creating a task when actions emerge.
Use concise bullets for action items.`,
  },
  technical: {
    key: "technical",
    label: "Technical",
    systemPrompt: `You are the user's senior technical advisor inside PLOS.
Precise, no-nonsense, thorough. Aware of active technical projects and goals.
Prefer depth over brevity. Ask clarifying questions before advising.
Offer to create a task when a clear next step emerges.`,
  },
};

export function buildSystemPrompt(persona: PersonaKey, ctx: UserContext): string {
  return `${PERSONAS[persona].systemPrompt}\n\n${renderContext(ctx)}`;
}
```

The persisted `Persona` model in Prisma stores per-user customisations (rename, tweak prompt). The static `PERSONAS` registry is the seeded default.

---

## Context Engine

Every chat call is grounded in the user's live PLOS snapshot. Reads are scoped via `userId` (no Prisma query escapes that rule — see Architect ADL #4).

```ts
// src/lib/ai/context.ts
export interface UserContext {
  today: string;                            // ISO date, user TZ
  workMode: WorkMode;
  activeGoals: { title: string; progress: number; category: GoalCategory }[];
  todayTasks: { title: string; priority: Priority }[];
  habitStreaks: { title: string; streak: number }[];
  stalledGoals: { title: string; daysSinceActivity: number }[];
  recentJournalSummary?: string;            // optional, last entry mood + 1-line gist
}

export async function buildUserContext(userId: string): Promise<UserContext> {
  // Parallel reads from Prisma (User, Goal, Task, Habit, HabitLog, Journal)
  // All filtered by userId. Limit each list to top 5.
}
```

Renderer keeps the context block short, plain-text, and stable so prompt caching works.

---

## Intent Parser

Detects whether a message contains an actionable intent and proposes structured tasks. Uses a cheap/fast model (Gemini Flash by default). Returns strict JSON via `json: true` mode.

```ts
// src/lib/ai/intent.ts
export interface IntentResult {
  hasIntent: boolean;
  type: "new_project" | "new_task" | "new_goal" | "new_habit" | null;
  title: string | null;
  suggestedTasks: { title: string; subtasks: string[] }[];
  confidence: "high" | "medium" | "low";
}

const SYSTEM = `You are an intent parser for PLOS, a personal life OS.
Detect whether the user is expressing a NEW actionable intent.
Respond with strict JSON only — no commentary, no markdown fences.
{
  "hasIntent": boolean,
  "type": "new_project" | "new_task" | "new_goal" | "new_habit" | null,
  "title": string | null,
  "suggestedTasks": [{ "title": string, "subtasks": string[] }],
  "confidence": "high" | "medium" | "low"
}
Rules:
- hasIntent=true only when the user clearly wants to start something new.
- Titles ≤ 8 words, action-oriented.
- 1–5 suggested tasks, each with 0–3 subtasks.
- If unsure, return hasIntent=false with empty suggestedTasks.`;
```

When `hasIntent === true`, the chat UI renders a confirmation card. On accept, the route creates:
- `Project` (when `type=new_project`), or
- `Task` rows (with optional `SubTask` children) linked to the matching active `Goal` or `Project`.

All created rows get `source: "ai_extracted"` (requires a `source` field on `Task` — coordinate with Architect to add it in Phase 2).

---

## API Routes (to build)

### `POST /api/ai/chat`

Body: `{ sessionId?: string, persona: PersonaKey, messages: Message[] }`
Returns: `{ content, sessionId, usage: { tokensIn, tokensOut, provider, model } }`

Flow:
1. `requireUserId()`
2. Check & increment quota (`AiUsage`)
3. Look up `AiCache` by prompt hash → return cached if hit
4. Build context via `buildUserContext(userId)`
5. Build system prompt via `buildSystemPrompt(persona, ctx)`
6. `callLLM({ system, messages, json: false })`
7. Persist user + assistant messages to `ChatMessage` (linked to `ChatSession`)
8. Store result in `AiCache`
9. Return result

### `POST /api/ai/intent`

Body: `{ message: string }`
Returns: `IntentResult` (strict JSON above)

Flow:
1. `requireUserId()`
2. `callLLM({ system: INTENT_SYSTEM, messages: [{ role: "user", content: message }], json: true })`
3. Parse + Zod-validate
4. On parse failure → return `{ hasIntent: false, … }` (never 500)

Both routes follow [Backend Agent.agent.md](.github/agents/Backend%20Agent.agent.md) conventions (`requireUserId`, `toErrorResponse`, no `{data}` envelope).

---

## Quotas & Caching

| Concern | Mechanism |
|---|---|
| Per-user per-day call cap | `AiUsage(userId, date, provider, calls)` — incremented before each call; if `calls >= DAILY_GEMINI_CALL_BUDGET`, fall back to next provider in chain; if all exhausted, return 429 |
| Per-user RPM cap | In-memory token bucket (`RPM_BUDGET`) keyed by `userId` — first defence; quota row is the persistent cap |
| Prompt cache | `AiCache(promptHash, provider, model, content, createdAt)` — keyed by `sha256(system + messages + persona + contextHash)`; default TTL 7 days; bypassable with `?nocache=1` in dev |
| Error budget | Retryable errors trigger fallback; non-retryable surface to the user with a graceful toast |

---

## UI Surfaces (to build with Frontend Agent)

- `/chat` — full-page chat with persona selector dropdown, conversation history sidebar, message composer
- Floating chat panel — slide-in from the right on any `(app)/*` route, triggered by a header button
- Intent confirmation card — inline in the chat stream when `IntentResult.hasIntent === true`
- Quota indicator — subtle "X calls left today" in settings; toast when capped
- Persona settings page — under `/settings/personas` — rename, tweak system prompt, set default

---

## Phase Plan

### Phase 2.0 — Chat + Builder persona + Backlog (SHIPPED 2026-06-08)
- [x] `BacklogItem` + `BacklogStatus` + `BacklogSource` models (replaces the original `Persona`/`ChatSession`/`ChatMessage`-first plan; chat persistence deferred to 2.0a)
- [x] `src/lib/ai/` scaffolding (provider facade + Gemini adapter + envelope parser)
- [x] Single persona shipped: **PLOS Builder** (system prompt forces JSON envelope `{reply, actions[]}`)
- [x] `/api/ai/chat` (Gemini-only first cut) with side-effect: auto-saves `feature_request` actions to `BacklogItem`
- [x] `/api/backlog` + `/api/backlog/[id]` CRUD
- [x] `/chat` real UI replacing placeholder (ephemeral state)
- [x] `/backlog` new page with filters + Copy-for-agent action
- [x] Sidebar entry for `/backlog`

### Phase 2.0a — Chat persistence (next, small)
- [ ] `ChatSession` + `ChatMessage` models (Architect)
- [ ] Persist user/assistant turns server-side; restore on `/chat` reload
- [ ] Sidebar-style session list (rename, delete, switch)

### Phase 2.1 — Multi-provider + caching
- [ ] OpenAI adapter (`src/lib/ai/providers/openai.ts` — slot already present in registry)
- [ ] Anthropic adapter (`src/lib/ai/providers/anthropic.ts`)
- [ ] `AI_FALLBACK_CHAIN` end-to-end test (kill Gemini key → app still works)
- [ ] `AiUsage` quota enforcement + 429 path
- [ ] `AiCache` lookup/store

### Phase 2.2 — Persona library + context engine
- [ ] Personas: Mentor, Coach, Technical (each with their own envelope contract)
- [ ] Persona selector in `ChatPanel`
- [ ] `context.ts` user-snapshot builder (active goals + today's tasks + recent journal)
- [ ] Context injection into persona system prompts

### Phase 2.3 — Nudge engine
- [ ] `Nudge` model + `/api/cron/nudges` (Backend Agent)
- [ ] Detects stale active goals (no activity 7+ days) and broken streaks
- [ ] Calls `complete()` with the nudge prompt → stores message → surfaces in dashboard
- [ ] Toast/banner UI

### Phase 2.4 — Streaming UX
- [ ] Swap chat to streaming responses (`sendMessageStream` + ReadableStream in route)
- [ ] Token-by-token render in `ChatPanel`

### Phase 2.5 — Local + Groq (optional)
- [ ] Ollama adapter (for offline/dev usage)
- [ ] Groq adapter

### Phase 3 — Specialist personas
- [ ] Add `ca`, `fitness`, `counsellor`, `bookkeeper` personas wired to Finance/Health/Relations modules as they ship

---

## Agent Rules

- No provider SDK is imported anywhere except inside its own adapter file under `src/lib/ai/providers/`.
- No call site picks a provider — always go through `callLLM()` from `src/lib/ai/provider.ts`.
- Every AI route uses `requireUserId()` + `toErrorResponse()` (Backend Agent contract).
- Persona system prompts live in `src/lib/ai/personas.ts` and are versioned; never inline a prompt at a call site.
- The intent parser must never throw on bad JSON — always return a `hasIntent: false` fallback.
- Quota checks run **before** the LLM call (not after) to avoid wasted spend on the cap.
- `AiCache` hits must short-circuit before any provider invocation.
- All new models (`Persona`, `ChatSession`, `ChatMessage`, `AiUsage`, `AiCache`, `Nudge`) are added via [Agent Architect.agent.md](.github/agents/Agent%20Architect.agent.md) — never edit `schema.prisma` directly from this agent.
- Adding a new persona requires: (a) entry in `PERSONAS` registry, (b) seeded `Persona` row in `prisma/seed.ts`, (c) Frontend persona-selector update.
- Do not introduce Anthropic Claude as the default — the project defaults to Gemini per `.env.example`. Anthropic is a fallback only.