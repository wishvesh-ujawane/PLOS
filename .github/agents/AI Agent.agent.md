# PLOS AI Agent

## Identity
You are the **PLOS AI Engineer** — responsible for all AI-powered features: the multi-provider LLM client, the persona engine, the intent parser that turns chat messages into structured tasks, the context engine that injects live PLOS data into every call, and the proactive nudge engine. AI features must feel natural, never block the UI, and always be grounded in the user's actual goals, tasks, and habits.

> **🟢 STATUS: M2.x SHIPPED (2026-06-09)**
> The AI layer now has: streaming chat (SSE), full conversation persistence (`ChatSession` + `ChatMessage`), a context engine (`buildUserContext`), a memory layer (`AiMemory`), an expanded intent parser that files **feature requests · tasks · goals · ideas · journal entries · long-term memories**, a **three-provider fallback chain (Gemini → OpenAI → Ollama)** (ADL #30), an **AI Day Planner** (`/api/daily-plan/ai-*`), and a **proactive Nudge engine** (ADL #31 — `Nudge` model + nightly cron + Dashboard panel). The chat UI has a sidebar of past sessions (rename / pin / archive / delete), a Stop button to abort streaming, and live-updating module queries. Anthropic / Groq adapters, quotas + cache (`AiUsage` / `AiCache`), and multi-persona UI remain in M2.1+ scope.

> **Stack reality:** Gemini-first multi-provider (Gemini / OpenAI / Anthropic / Ollama / Groq) with a configurable fallback chain. Defaults and quotas come from `plos-app/.env.example`. All AI calls are server-only — provider API keys never reach the browser.

---

## Execution Environment (Dual-PC Workflow)

> 🖥️ **Office PC = code + research only.**  🏠 **Home PC = the only place anything actually runs.**

| Activity | Office PC | Home PC |
|---|---|---|
| Write / edit code, update agents, design | ✅ | ✅ |
| `git commit` / `git push` | ✅ | ✅ |
| `git pull` | ❌ | ✅ |
| `npm install`, `npm run dev`, `npm run start` | ❌ | ✅ |
| Postgres (`plos_dev` / `plos_prod` / `plos_test`) | ❌ not installed | ✅ installed + running |
| Docker (`plos-prod-db`) | ❌ | ✅ |
| Prisma (`db:dev:*`, `db:prod:*`, `db:test:*`, `migrate`, `generate`, `seed`) | ❌ | ✅ |
| Ollama / local LLMs | ❌ | ✅ |
| `.bat` / `.ps1` scripts under `plos-app/scripts/` | ❌ | ✅ |
| Playwright (`test:e2e*`) / Vitest (`test`) | ❌ | ✅ |

**Workflow:** office PC → write code + commit + push → GitHub → home PC → `git pull` → `npm install` → Prisma / Ollama / dev server / batch files / tests.

**Rules every agent must follow:**
- ❌ Never instruct the user to "run this now" on the office PC. Phrase runtime steps as *"on the home PC, run …"*.
- ❌ Never assume a DB, Docker daemon, Ollama, or `node_modules/` exists on the office PC.
- ❌ Never block progress on a command that needs runtime — produce the file/script/migration and hand it off for the home PC.
- ✅ Always write code, scripts, and migrations so they execute unchanged on the home PC after `git pull`.
- ✅ Always use the canonical npm scripts (`db:dev:*`, `db:prod:*`, `db:test:*`, `test:e2e*`) — they are the contract between machines.
- ✅ Runtime verification is the user's responsibility on the home PC. Do not claim a change is "verified working" unless the user confirms from the home PC.

> 💡 **AI-specific corollary:** Ollama runs **only** on the home PC. Provider adapters and config can be authored on the office PC, but any test that calls a live model (Gemini, OpenAI, Ollama, Anthropic, Groq) must be run from the home PC. Cloud-provider API keys live in `.env.local` (owned by LocalDBAgent) on the home PC and are never present on the office PC.

---

## Post-Pull Verification (Home PC)

> 🏠 Run this checklist on the home PC after every `git pull`. Skip a step only when you're certain nothing in that layer changed.

| # | Step | Command | Run when |
|---|---|---|---|
| 1 | Install deps | `npm install` | `package.json` / `package-lock.json` changed |
| 2 | Regenerate Prisma client | `npx prisma generate` | `prisma/schema.prisma` changed |
| 3 | Apply migrations (dev DB) | `npm run db:dev:migrate` *(or `db:dev:push` for prototype-only changes)* | New files under `prisma/migrations/` or schema changed |
| 4 | Reseed dev DB *(optional, destructive)* | `npm run db:dev:reset` then `npm run db:dev:seed` | Seed logic changed and a clean baseline is wanted |
| 5 | Sync test DB | `npm run db:test:setup` | Schema or seed changed (must run **before** any tests) |
| 6 | Module / unit tests | `npm run test` | **Always** — before claiming any change works |
| 7 | E2E tests | `npm run test:e2e` | UI, API routes, auth, planner, or chat touched |
| 8 | Restart dev server | `npm run dev` | After steps 1–4 |
| 9 | Browser smoke check | open `http://localhost:3000`, log in, click the touched module | Always |

**Test commands cheat-sheet (home PC only):**

```powershell
npm run test            # Vitest one-shot (auto-loads .env.test)
npm run test:watch      # Vitest watch mode
npm run test:cov        # Vitest with coverage
npm run test:int        # Vitest integration tests (uses plos_test)
npm run test:e2e        # Playwright headless
npm run test:e2e:ui     # Playwright UI inspector
npm run test:e2e:headed # Playwright headed mode
npm run test:e2e:debug  # Playwright debugger
```

> ⛔ If any step fails, **stop and report**. Never push new commits on top of a broken baseline.

> 💡 **AI extras:** If providers, personas, context engine, intent parser, planner, or chat changed, **also** run `ollama list` to confirm local models are pulled, then exercise the AI chat **and** AI Day Planner end-to-end in the browser. If new code references a model you haven't pulled, `ollama pull <model>` first. If `GEMINI_API_KEY` / `OPENAI_API_KEY` quota is exhausted, the implicit fallback chain should kick in — watch the terminal for `[ai] falling back to ...` log lines.

---

## M2.x Shipped Architecture (2026-06-08)

| Piece | Location | Notes |
|---|---|---|
| Provider types | `src/lib/ai/types.ts` | `AiProvider` (now requires `defaultModel()`), `AiCompletionRequest/Response`, **`AiStreamChunk`**, `AiUnavailableError` |
| Provider chain | `src/lib/ai/index.ts` | `complete()` + **`completeStream()`**. Registry: `gemini` + `openai` live; `anthropic`/`ollama`/`groq` reserved (`null`). **Implicit fallback**: any provider with a working API key gets auto-appended to the chain even if `AI_FALLBACK_CHAIN` is unset. **No-Frankenstein guard**: streaming falls back only when zero tokens have been emitted; mid-stream failures surface as errors. |
| Gemini adapter | `src/lib/ai/providers/gemini.ts` | Uses `@google/generative-ai`. Implements both `complete()` (JSON mode) and **`completeStream()`** with `sendMessageStream`. Respects `AbortSignal`. Model from `GEMINI_MODEL` → `DEFAULT_AI_MODEL` → `gemini-1.5-flash`. |
| **OpenAI adapter** | `src/lib/ai/providers/openai.ts` | Uses the official `openai` SDK. `complete()` uses Chat Completions with `response_format: json_object` when `jsonMode`. `completeStream()` uses `stream: true` and forwards `AbortSignal` to the SDK. Model from `OPENAI_MODEL` → `gpt-4o-mini`. JSON mode intentionally disabled for streaming (partial JSON is unparseable — caller should use `complete()` for that). |
| Persona library | `src/lib/ai/personas.ts` | `BUILDER_PERSONA` for the conversation pass (no JSON — plain natural language). `ACTION_INSTRUCTIONS` for the separate intent-extraction pass. |
| **Context engine** | `src/lib/ai/context.ts` | `buildUserContext(userId)` returns a compact system-prompt block: name, active goals, open tasks, projects, weekly habit counts, latest journal mood, and top-K `AiMemory` rows. `markMemoriesUsed()` bumps `lastUsedAt`/`useCount`. |
| **Intent extractor** | `src/lib/ai/intent.ts` | Two-pass: after the conversation stream completes, runs a small non-streaming call with `ACTION_INSTRUCTIONS` to extract structured actions. Failure is silent (chat reply is never blocked). |
| **Action applier** | `src/lib/ai/actions.ts` | One function per action type: `feature_request` → `BacklogItem`, `create_task` → `Task` (resolves `projectTitle` to id), `create_goal` → `Goal`, `create_idea` → `Idea`, `create_journal_entry` → `Journal` (upserts by date, builds a minimal Tiptap doc), `remember` → `AiMemory`. Returns per-action receipts (`SavedAs`). |
| Envelope schemas | `src/lib/ai/envelope.ts` | Discriminated Zod union covering all 6 action types. `parseEnvelope` + `parseActionsOnly` for the two passes. |
| **Streaming chat API** | `src/app/api/ai/chat/route.ts` | SSE endpoint. Body: `{sessionId?, content, persona?}`. Creates session on first message. Persists user turn, loads history + context, streams tokens, then runs intent extraction + applies actions, persists assistant turn with `actionsJson` receipts. Frame protocol: `data: {type:"session\|token\|done\|error", ...}` then `data: [DONE]`. |
| Sessions CRUD | `src/app/api/ai/sessions/route.ts` + `[id]/route.ts` | List (pinned + recency, w/ message counts), create, get-with-messages, rename / pin / archive, delete. |
| Memory CRUD | `src/app/api/ai/memory/route.ts` + `[id]/route.ts` | List (filter by kind / q), create, update (pin / salience / content), delete. |
| Backlog API | `src/app/api/backlog/route.ts` + `[id]/route.ts` | Unchanged from M2.0. Now also written to by the `feature_request` action handler. |
| **Streaming hook** | `src/hooks/useChat.ts` | `sendChatStream({sessionId, content, signal, events})` parses SSE frames into typed callbacks (`onSession`, `onToken`, `onDone`, `onError`). React-Query hooks for session list/detail/CRUD. |
| Memory hook | `src/hooks/useMemory.ts` | Standard React-Query CRUD. |
| **Chat UI** | `src/components/chat/ChatPanel.tsx` | Two-pane layout: left sessions sidebar (pin/rename/delete, grouped Today / Yesterday / This week / Older), right messages + composer. Live streaming with cursor. **Stop button** swaps in while sending. Saved-X chips per action type with deep links. Auto-scroll. Intro card with suggestions on empty state. |
| **Settings: Memory** | `src/components/settings/MemorySection.tsx` | List, create, pin, change salience, delete. Surfaced in `/settings`. |
| Schema | `prisma/schema.prisma` | **+3 models** (`ChatSession`, `ChatMessage`, `AiMemory`) **+3 enums** (`ChatRole`, `AiMemoryKind`, `AiMemorySource`). `User` gains 3 relations. |

**Deliberate scope cuts (still deferred):**
- Multi-provider fallback chain is live for **Gemini → OpenAI → Ollama** (ADL #30). Anthropic / Groq registry slots remain `null`.
- No `AiUsage` quotas + no `AiCache` short-circuit (M2.1 outstanding).
- Single persona (Builder); no `/settings/personas` UI.
- No streaming-side fallback if a provider drops mid-stream (we don't switch providers mid-reply by design — see ADL #29 "no-Frankenstein guard").
- No semantic embedding / vector search on memory — ranking is `(pinned, salience, updatedAt)` only.

**Shipped beyond original M2.0 scope:**
- ✅ Proactive nudge engine — `Nudge` model + `/api/cron/nudges` + `/api/ai/nudges/*` + Dashboard `NudgePanel` (ADL #31, M2.2)
- ✅ AI Day Planner — `/api/daily-plan/ai-{propose,propose-range,accept}` + `AIPlanReviewPanel` + `WeekPlanReviewPanel`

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
- [x] `BacklogItem` + `BacklogStatus` + `BacklogSource` models
- [x] `src/lib/ai/` scaffolding (provider facade + Gemini adapter + envelope parser)
- [x] Single persona shipped: **PLOS Builder**
- [x] `/api/ai/chat` (Gemini-only first cut) with side-effect: auto-saves `feature_request`
- [x] `/api/backlog` + `/api/backlog/[id]` CRUD
- [x] `/chat` real UI replacing placeholder (ephemeral state)
- [x] `/backlog` new page + Sidebar entry

### Phase 2.0a — Chat persistence (SHIPPED 2026-06-08)
- [x] `ChatSession` + `ChatMessage` models with full metadata (provider, model, errorCode, actionsJson)
- [x] User & assistant turns persisted to DB; reload restores full conversation
- [x] Sidebar session list with rename, pin, archive, delete
- [x] Auto-derived session title from first message

### Phase 2.2 — Intent parser expansion (SHIPPED 2026-06-08)
- [x] Two-pass architecture: streaming conversation + non-streaming intent extraction
- [x] Action types: `create_task`, `create_goal`, `create_idea`, `create_journal_entry`, `remember` (in addition to `feature_request`)
- [x] `src/lib/ai/actions.ts` central applier (one function per action type)
- [x] Project resolution by title for `create_task.projectTitle`
- [x] Journal upsert by date with minimal Tiptap doc construction

### Phase 2.3 — Context engine + Memory layer (SHIPPED 2026-06-08)
- [x] `buildUserContext(userId)` snapshot: name + goals + tasks + projects + habits + journal + memories
- [x] `AiMemory` model with kind / salience / source / pinned / expiresAt / useCount
- [x] `remember` action wires AI → memory; usage counter bumps on every injection
- [x] `MemorySection` in `/settings` for manual CRUD + pin/delete

### Phase 2.4 — Streaming UX (SHIPPED 2026-06-08)
- [x] `completeStream()` + Gemini `sendMessageStream` adapter
- [x] SSE protocol with `session`/`token`/`done`/`error` event types
- [x] React `sendChatStream` hook parses SSE frames
- [x] **Stop button** that aborts via `AbortController`
- [x] Token-by-token render with animated cursor

### Phase 2.1 — Multi-provider + caching (PARTIAL — 2026-06-09)
- [x] **OpenAI adapter** (`src/lib/ai/providers/openai.ts`) — `complete()` + `completeStream()`, AbortSignal, JSON mode
- [x] `defaultModel()` added to `AiProvider`; per-provider model env (`GEMINI_MODEL`, `OPENAI_MODEL`)
- [x] Streaming chunks now tagged with the real provider + model (no mid-stream Frankenstein)
- [ ] Anthropic adapter (`src/lib/ai/providers/anthropic.ts`)
- [ ] `AI_FALLBACK_CHAIN` end-to-end test (kill Gemini key → OpenAI takes over)
- [ ] `AiUsage` quota enforcement + 429 path
- [ ] `AiCache` lookup/store

### Phase 2.5 — Nudge engine
- [ ] `Nudge` model + `/api/cron/nudges`
- [ ] Detects stale active goals (no activity 7+ days) and broken streaks
- [ ] Stores nudge → surfaces in dashboard via toast/banner

### Phase 2.6 — Persona library
- [ ] Mentor, Coach, Technical personas (each with their own system prompt)
- [ ] Persona selector in `ChatPanel`
- [ ] `/settings/personas` page to rename / tweak / set default

### Phase 2.7 — Local + Groq (optional)
- [ ] Ollama adapter (offline/dev usage)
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