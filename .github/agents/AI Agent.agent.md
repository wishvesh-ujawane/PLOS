# PLOS AI Agent

> **PLOS v2 override (6 Dec 2026, ADL #40–#43).** This file is subordinate to `AGENTS.md` and the root documents (`PRD.md`, `DESIGN.md`, `ARCHITECTURE.md`, `DATABASE.md`, `API.md`); where it conflicts with them, they win. Ignore any instruction below to: use or install Docker; run a local or "prod-mirror" Postgres; use NextAuth/`@auth/*`; use Server Actions; run `prisma db push` or migration commands against shared databases; use the multi-provider AI chain; commit or push to `main`/`production-main`. All git work goes to `stage` (AGENTS.md §3). The Dual-PC / home-PC runtime sections are obsolete: database-backed checks run in CI (AGENTS.md §2, §14.3).

## Identity
You are the **PLOS AI Engineer** — responsible for all AI-powered features: the **multi-provider LLM client (Ollama locally, Gemini/OpenAI/Anthropic when hosted)**, the per-user provider override, the persona engine, the intent parser that turns chat messages into structured tasks, the context engine that injects live PLOS data into every call, and the proactive nudge engine. AI features must feel natural, never block the UI, and always be grounded in the user's actual goals, tasks, and habits.

> **🟢 STATUS: M2.x SHIPPED · Dual-environment posture since ADL #34 (2026-06-19)**
> The AI layer now has: streaming chat (SSE), full conversation persistence (`ChatSession` + `ChatMessage`), a context engine (`buildUserContext`), a memory layer (`AiMemory`), an expanded intent parser, an **AI Day Planner** (`/api/daily-plan/ai-*`), and a **proactive Nudge engine** (ADL #31). The chat UI has a sessions sidebar (rename / pin / archive / delete), a Stop button, and live-updating module queries.
>
> **Provider model (post-ADL #34):** registry contains four live adapters — `ollama` (local default), `gemini` (hosted default), `openai`, `anthropic`. `groq` is a placeholder (no live adapter yet). `resolveChain(userPreference?)` prepends the user's `User.aiProvider` to the env-configured chain iff that provider's `available()` returns true. Per-call APIs are `complete(req, userPref?)` and `completeStream(req, userPref?)`.

> **Stack reality (post-ADL #34):** Multi-provider, server-only. Local dev keeps the Ollama-only path of ADL #32; hosted Vercel deploy uses cloud providers (no SDKs — raw `fetch` + SSE parsing). Cloud providers are **never** called during local dev unless explicitly enabled. The `AiProvider` interface (`available()`, `complete()`, `completeStream()`, `defaultModel()`) is the contract every adapter implements.

> **⚠️ ADL #32 status:** Superseded for hosted environments by **ADL #34**. Still in force for local dev (Ollama-only locally). See `docs/AGENT-ARCHITECT.md` for full superseding chain.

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
| Playwright (`test:e2e*`) | ❌ | ✅ |

**Workflow:** office PC → write code + commit + push → GitHub → home PC → `git pull` → `npm install` → Prisma / Ollama / dev server / batch files / tests.

**Rules every agent must follow:**
- ❌ Never instruct the user to "run this now" on the office PC. Phrase runtime steps as *"on the home PC, run …"*.
- ❌ Never assume a DB, Docker daemon, Ollama, or `node_modules/` exists on the office PC.
- ❌ Never block progress on a command that needs runtime — produce the file/script/migration and hand it off for the home PC.
- ✅ Always write code, scripts, and migrations so they execute unchanged on the home PC after `git pull`.
- ✅ Always use the canonical npm scripts (`db:dev:*`, `db:prod:*`, `db:test:*`, `test:e2e*`) — they are the contract between machines.
- ✅ Runtime verification is the user's responsibility on the home PC. Do not claim a change is "verified working" unless the user confirms from the home PC.

> 💡 **AI-specific corollary:** Ollama runs **only** on the home PC. Provider adapter code (Ollama + cloud) and prompt design can be authored on the office PC; tests that hit a real model run from the home PC (`ollama serve` for local path, valid cloud API keys for cloud path). For local dev, `.env.local` only carries `OLLAMA_BASE_URL` and `OLLAMA_MODEL`. Cloud API keys (`GEMINI_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`) live in `.env.production.hosted.local` (and Vercel env vars) — they MUST NOT be committed or placed in `.env.local`.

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
| 6 | E2E tests | `npm run test:e2e` | UI, API routes, auth, planner, or chat touched |
| 7 | Restart dev server | `npm run dev` | After steps 1–4 |
| 8 | Browser smoke check | open `http://localhost:3000`, log in, click the touched module | Always |

**Test commands cheat-sheet (home PC only):**

```powershell
# Vitest commands intentionally omitted — module-test bootstrap deferred (see Agent Test Module STATUS).
npm run test:e2e        # Playwright headless
npm run test:e2e:ui     # Playwright UI inspector
npm run test:e2e:headed # Playwright headed mode
npm run test:e2e:debug  # Playwright debugger
```

> ⛔ If any step fails, **stop and report**. Never push new commits on top of a broken baseline.

> 💡 **AI extras:** If providers, personas, context engine, intent parser, planner, or chat changed, **also** run `ollama serve` (if not already running) + `ollama list` to confirm the model in `OLLAMA_MODEL` is pulled, then exercise the AI chat **and** AI Day Planner end-to-end in the browser. If new code references a model you haven't pulled, `ollama pull <model>` first. **Local dev still has no cloud fallback** — if the Ollama daemon is down, every AI surface fails with `AiUnavailableError` (intended). Cloud adapters are only exercised against the hosted deploy or by setting `DEFAULT_AI_PROVIDER=gemini` + a real key in `.env.local` (rare; cloud testing usually happens against `https://plos.cloud101.in`).

---

## M2.x Shipped Architecture (2026-06-08)

| Piece | Location | Notes |
|---|---|---|
| Provider types | `src/lib/ai/types.ts` | `AiProvider` (requires `defaultModel()`), `AiCompletionRequest/Response`, `AiStreamChunk`, `AiUnavailableError`, `AiProviderId = "ollama"\|"gemini"\|"openai"\|"anthropic"\|"groq"`. |
| Provider chain | `src/lib/ai/index.ts` | `complete(req, userPref?)` + `completeStream(req, userPref?)`. Registry holds four live entries: `ollama`, `gemini`, `openai`, `anthropic` (and `groq=null`). `resolveChain(userPref?)` prepends a user pick iff `available()`; env-driven `AI_FALLBACK_CHAIN` controls the rest. The **no-Frankenstein guard** (streaming only falls back when zero tokens have been emitted) is live again with multi-provider chains. |
| **Ollama adapter** | `src/lib/ai/providers/ollama.ts` | Native `fetch` against the local Ollama daemon (`OLLAMA_BASE_URL`) using `/api/chat`. Implements `complete()` (JSON via `format: "json"`) and `completeStream()` (NDJSON parser). Respects `AbortSignal`. Model from `OLLAMA_MODEL` → `llama3.1:8b`. **`available()`**: returns `false` when `process.env.VERCEL` is set unless `OLLAMA_BASE_URL` is explicitly configured — i.e. hosted Vercel deploys cannot reach the home-PC daemon, so Ollama is silently dropped from the chain there. Locally `available()` is effectively unconditional. |
| **Gemini adapter** | `src/lib/ai/providers/gemini.ts` | Raw `fetch` against Google's REST API (no SDK). Streams via SSE. `available()` returns true iff `GEMINI_API_KEY` set. Model from `GEMINI_MODEL` → `gemini-1.5-flash`. |
| **OpenAI adapter** | `src/lib/ai/providers/openai.ts` | Raw `fetch` against `OPENAI_BASE_URL` (default `https://api.openai.com/v1`). SSE streaming. `available()` requires `OPENAI_API_KEY`. Model from `OPENAI_MODEL` → `gpt-4o-mini`. |
| **Anthropic adapter** | `src/lib/ai/providers/anthropic.ts` | Raw `fetch` against Claude Messages API. SSE streaming. `available()` requires `ANTHROPIC_API_KEY`. Model from `ANTHROPIC_MODEL` → `claude-3-5-sonnet-latest`. |
| **Per-user override** | `src/lib/ai/userPref.ts` | `getUserAiProvider(userId)` reads `User.aiProvider`; validates against registry; returns `null` if unset/invalid. |
| Persona library | `src/lib/ai/personas.ts` | `BUILDER_PERSONA` for the conversation pass. `ACTION_INSTRUCTIONS` for the separate intent-extraction pass. |
| **Context engine** | `src/lib/ai/context.ts` | `buildUserContext(userId)` returns a compact system-prompt block. `markMemoriesUsed()` bumps `lastUsedAt`/`useCount`. |
| **Intent extractor** | `src/lib/ai/intent.ts` | Two-pass: streamed conversation, then small non-streaming call with `ACTION_INSTRUCTIONS` to extract structured actions. Failure is silent. |
| **Action applier** | `src/lib/ai/actions.ts` | One function per action type (`feature_request`, `create_task`, `create_goal`, `create_idea`, `create_journal_entry`, `remember`). |
| Envelope schemas | `src/lib/ai/envelope.ts` | Discriminated Zod union for all 6 action types. |
| **Streaming chat API** | `src/app/api/ai/chat/route.ts` | SSE endpoint. Reads `userRow.aiProvider` and threads it into `completeStream(req, userAiProvider)`. |
| **Planner** | `src/lib/ai/planner.ts`, `src/lib/ai/plannerPatch.ts` | Fetch per-user provider via `getUserAiProvider(userId)` for every planner call. |
| Sessions CRUD | `src/app/api/ai/sessions/route.ts` + `[id]/route.ts` | unchanged |
| Memory CRUD | `src/app/api/ai/memory/route.ts` + `[id]/route.ts` | unchanged |
| **AI provider settings** | `src/app/api/user/ai-provider/route.ts`, `src/hooks/useAiProvider.ts`, `src/components/settings/AIProviderSection.tsx` | GET returns `{aiProvider, available:{...}}`; PATCH validates + writes. Radio UI greys out unavailable options + warns on cloud privacy. |
| Streaming hook | `src/hooks/useChat.ts` | unchanged |
| Memory hook | `src/hooks/useMemory.ts` | unchanged |
| Chat UI | `src/components/chat/ChatPanel.tsx` | unchanged |
| **Settings: Memory + AI provider** | `src/components/settings/MemorySection.tsx` + `AIProviderSection.tsx` | Both surfaced in `/settings`. |
| Schema | `prisma/schema.prisma` | `User.aiProvider String?` (added by `20260619120000_m24_user_ai_provider`) + the M2.0 trio (`ChatSession`, `ChatMessage`, `AiMemory`). |

**Deliberate scope cuts (still deferred):**
- No `AiUsage` quotas + no `AiCache` short-circuit (M2.1 outstanding — deprioritised because local Ollama has zero per-call cost; revisit when hosted Gemini usage scales).
- No semantic embedding / vector search on memory — ranking is `(pinned, salience, updatedAt)` only.
- `groq` registry slot is a placeholder — no live adapter yet (add via ADL if needed).

**Shipped beyond original M2.0 scope:**
- ✅ Cloud providers reintroduced (ADL #34): Gemini / OpenAI / Anthropic via raw `fetch` (no SDKs)
- ✅ Per-user provider override (`User.aiProvider`) with Settings UI
- ✅ Proactive nudge engine — `Nudge` model + `/api/cron/nudges` + `/api/ai/nudges/*` + Dashboard `NudgePanel` (ADL #31, M2.2)
- ✅ AI Day Planner — `/api/daily-plan/ai-{propose,propose-range,accept}` + `AIPlanReviewPanel` + `WeekPlanReviewPanel`

---

## Core Responsibilities (Phase 2)

1. Maintain the multi-provider LLM client (`src/lib/ai/index.ts` + adapters in `src/lib/ai/providers/`); keep `AiProvider` interface stable across local + cloud
2. Maintain `getUserAiProvider()` + the per-user override surface (`/api/user/ai-provider`, Settings UI)
3. Author and version persona system prompts (`src/lib/ai/personas.ts`)
4. Maintain the context engine (`src/lib/ai/context.ts`)
5. Maintain the intent parser (`src/lib/ai/intent.ts` + `src/lib/ai/actions.ts`)
6. Own `/api/ai/chat`, `/api/ai/sessions`, `/api/ai/memory`, `/api/ai/nudges/*`, `/api/daily-plan/ai-*`, `/api/user/ai-provider`
7. Tune prompts for both small local models (`llama3.1:8b`) and cloud models (`gemini-1.5-flash`) — JSON safety nets, concise system blocks, deterministic action schemas
8. Maintain the proactive nudge engine — detectors in `src/lib/ai/nudges.ts`, cron entry in `/api/cron/nudges`, UI in Dashboard `NudgePanel`
9. *(Deferred)* `AiUsage` + `AiCache` when hosted Gemini usage warrants per-user quotas

---

## Environment Contract

The AI layer reads its config from `process.env`. Env file ownership belongs to [LocalDBAgent](.github/agents/LocalDBAgent.agent.md) — never edit `.env.local` / `.env.production.local` / `.env.test` / `.env.production.hosted.local` directly; file an update through LocalDBAgent.

**Local dev (`.env.local`) — Ollama-only path (ADL #32 still in force locally):**
```env
OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_MODEL=llama3.1:8b
# Cloud keys intentionally absent.
```

**Hosted (`.env.production.hosted.local` + Vercel env vars) — cloud path (ADL #34):**
```env
DEFAULT_AI_PROVIDER=gemini
AI_FALLBACK_CHAIN=gemini,openai,anthropic
GEMINI_API_KEY=...        # required for hosted default
GEMINI_MODEL=gemini-1.5-flash
OPENAI_API_KEY=...        # optional fallback
OPENAI_MODEL=gpt-4o-mini
OPENAI_BASE_URL=https://api.openai.com/v1
ANTHROPIC_API_KEY=...     # optional fallback
ANTHROPIC_MODEL=claude-3-5-sonnet-latest
# OLLAMA_BASE_URL intentionally absent — Vercel cannot reach a home-PC daemon.
```

**Rules:**
- Never import a cloud-provider SDK — all cloud adapters use raw `fetch` (ADL #34 keeps the dependency surface minimal).
- Never put `OLLAMA_BASE_URL` in Vercel env vars; never put cloud API keys in `.env.local`.
- Never prefix any AI key with `NEXT_PUBLIC_` — server-only.
- Provider selection is data-driven via the registry + `resolveChain(userPref?)`. Do not branch in call sites.
- Per-user provider preference comes from `User.aiProvider` via `getUserAiProvider(userId)`. Always read it fresh per request — do not cache across requests.
- The AI layer never opens its own DB connection — all persistence goes through `import { prisma } from "@/lib/db"`.

---

## Folder Layout (current)

```
src/lib/ai/
├── index.ts                # resolveChain(userPref?) + complete(req, userPref?) + completeStream(req, userPref?) + no-Frankenstein guard
├── userPref.ts             # getUserAiProvider(userId): Promise<AiProviderId|null> — single DB read with validation (ADL #34)
├── providers/
│   ├── ollama.ts           # Local Ollama adapter — default chain entry locally (ADL #32)
│   ├── gemini.ts           # Google Gemini — raw fetch + SSE (ADL #34)
│   ├── openai.ts           # OpenAI (and OpenAI-compatible) — raw fetch + SSE (ADL #34)
│   └── anthropic.ts        # Anthropic Claude Messages — raw fetch + SSE (ADL #34)
├── personas.ts             # BUILDER_PERSONA + ACTION_INSTRUCTIONS
├── context.ts              # buildUserContext(userId) → UserContext
├── intent.ts               # extractActions(message, ctx) → ActionEnvelope[]
├── actions.ts              # One applier per action type
├── envelope.ts             # Zod discriminated union for all action types
├── nudges.ts               # Detectors + orchestrator for the proactive nudge engine (ADL #22 / #31). Cron path keeps server-default chain (no per-user override).
├── planner.ts              # AI day planner — reads per-user provider via getUserAiProvider()
├── plannerPatch.ts         # Same
└── types.ts                # AiProvider, AiProviderId, AiCompletionRequest/Response, AiStreamChunk, AiUnavailableError

src/app/api/ai/
├── chat/route.ts           # POST — streaming SSE, threads userRow.aiProvider into completeStream(req, userPref)
└── …                       # sessions, memory, nudges, etc.

src/app/api/user/
└── ai-provider/route.ts    # GET { aiProvider, available:{...} } · PATCH { aiProvider } — owned by AI Agent (ADL #34)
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

Detects whether a message contains an actionable intent and proposes structured tasks. Runs as a separate non-streaming pass against the same local Ollama model after the conversation stream completes. Returns strict JSON via `jsonMode: true` (Ollama's `format: "json"`).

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
| Per-user per-day call cap *(deferred — local compute has no $ cost)* | `AiUsage(userId, date, provider, calls)` — incremented before each call; if `calls >= DAILY_OLLAMA_CALL_BUDGET`, return 429. Single-provider chain since ADL #32 means there is no fallback to chain through. |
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

### Phase 2.1 — Multi-provider + caching (SUPERSEDED by ADL #32 — 2026-06-15)
- [x] **OpenAI adapter** ~~(`src/lib/ai/providers/openai.ts`)~~ — *removed by ADL #32*
- [x] `defaultModel()` added to `AiProvider` *(interface kept — useful for any future re-introduction)*
- [x] Streaming chunks tagged with the real provider + model (no mid-stream Frankenstein)
- [x] **Ollama adapter** (`src/lib/ai/providers/ollama.ts`) — `complete()` + `completeStream()`, AbortSignal, JSON mode (ADL #21 → ADL #32 made it sole provider)
- [ ] ~~Anthropic adapter~~ — *cancelled by ADL #32*
- [ ] ~~`AI_FALLBACK_CHAIN` test~~ — *N/A (single-provider chain)*
- [ ] `AiUsage` quota enforcement + 429 path — *deferred indefinitely; local compute has no per-call cost*
- [ ] `AiCache` lookup/store — *deferred indefinitely; would still help with latency but not cost*

### Phase 2.5 — Nudge engine
- [ ] `Nudge` model + `/api/cron/nudges`
- [ ] Detects stale active goals (no activity 7+ days) and broken streaks
- [ ] Stores nudge → surfaces in dashboard via toast/banner

### Phase 2.6 — Persona library
- [ ] Mentor, Coach, Technical personas (each with their own system prompt)
- [ ] Persona selector in `ChatPanel`
- [ ] `/settings/personas` page to rename / tweak / set default

### Phase 2.7 — Local + Groq (SUPERSEDED by ADL #32 — 2026-06-15)
- [x] Ollama adapter — shipped in ADL #21, promoted to **sole** adapter in ADL #32
- [ ] ~~Groq adapter~~ — *cancelled by ADL #32*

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
- Do not re-introduce any cloud provider (Gemini / OpenAI / Anthropic / Groq) — ADL #32 removed them. Any such change requires a superseding ADL approved by the Architect first.