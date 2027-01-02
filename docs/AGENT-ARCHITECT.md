# Agent — Architect

Responsibilities: system design, Prisma schema evolution, folder structure, **Architecture Decisions Log (ADL)**.

This file is the single source of truth for architectural decisions in PLOS. Every decision that deviates from the original product blueprint MUST be logged here **before** code is written.

---

## Architecture Decisions Log

### ADL #1–#20 — see prior history
Recorded in `Master Orchestrator` mode header. Summary:

| # | Decision |
|---|---|
| #12 | Phase 1 redefined to include Health/Learning/Journal/Ideas; AI module is Phase 2 |
| #13 | Direct password reset (no token) |
| #14 | `DailyPlan.topPriorities` as JSON field |
| #15 | `HealthLog` / `LearningItem` as final model names |
| #16 | Dev-only auth routes gated by `NODE_ENV` |
| #17 | Supabase JS client fully removed |
| #18 | `prisma.config.ts` replaces `.env` loading |
| #19 | `@@index([userId])` on `Account` / `Session` |
| #20 | All DB connections moved to localhost (dev 5432, prod 5433 Docker) |
| #28 | Implicit AI fallback chain includes Ollama; `.env.example` defaults realigned to ADL #21 |
| #32 | **AI is Ollama-only; cloud providers (Gemini/OpenAI/Anthropic/Groq) deprecated and removed** |
| #34 | **Cloud AI providers (Gemini / OpenAI / Anthropic) reinstated for hosted environments; per-user selectable via Settings UI; Ollama remains default for local dev** |
| #35 | **Managed remote Postgres permitted for hosted environments only (Vercel `plos.cloud101.in`); localhost remains the rule for dev / prod-mirror on the home PC** |
| #36 | **Password-reset endpoint requires `RESET_SECRET` bearer token when `NODE_ENV=production`; UI shows "contact admin"; admin runs `scripts/auth/admin-reset.ps1` from the home PC** |
| #37 | **Vercel production cutover** — `production-main` is the protected production branch and auto-deploys to Vercel; `@vercel/analytics` mounted in root layout; hosted Neon DB (ADL #35) now live |
| #38 | **Finance Tracker module (Phase 3 slice 1): 4 new models (`FinanceAccount`, `FinanceCategory`, `FinanceTransaction`, `Budget`), 3 new enums, migration `m25_finance_module`; introduces `Decimal` handling convention (JSON-as-string); adds AI intents `log_expense`, `log_income`, `set_budget`** |

---

### ADL #21 — Ollama becomes the default AI provider (2026-06-14)

**Context.** Original AI architecture used a Gemini-first multi-provider chain (Gemini → OpenAI → Anthropic → Ollama → Groq) to maximise availability. User has decided PLOS is a personal "second brain" and prefers all AI to run **locally** for privacy and ownership.

**Decision.**
- Default AI provider switches from `gemini` to `ollama`.
- An `OllamaProvider` is implemented against the local Ollama daemon (`http://localhost:11434` by default) using the `/api/chat` endpoint, with full streaming + JSON-mode support.
- Cloud provider files (`gemini.ts`, `openai.ts`) and their npm SDKs are **kept in the repo** as an optional safety net. Users who set `GEMINI_API_KEY` or `OPENAI_API_KEY` get them as implicit fallback in the chain — but with Ollama always primary.
- Default model: `llama3.1:8b`. Overridable via `OLLAMA_MODEL` env.
- Default base URL: `http://localhost:11434`. Overridable via `OLLAMA_BASE_URL`.
- Ollama is treated as always-available in the chain (no API key to check); reachability errors surface at call time with a clear message ("Is the daemon running? Try `ollama serve`").

**Consequences.**
- PLOS is now functional with **zero cloud API keys**. No usage cost.
- Production deployment changes: Vercel cannot reach a user's local Ollama, so the product moves toward self-hosted Docker (see ADL #22, planned next).
- First-token latency depends on local hardware; CPU-only is ~5–10s, GPU is near-instant.
- Persona prompts and intent-extraction prompts may need tuning for smaller models; existing prompts work but quality is model-dependent.
- The `AiUnavailableError` default message is updated to mention Ollama, not Gemini.

**Status.** Implemented in M2.1.

---

### ADL #22 — Proactive Nudge Engine (2026-06-14)

**Context.** Chat is reactive — the user must initiate. The second-brain promise needs PLOS to surface insights on its own: stale goals, broken streaks, overdue work, empty plans, and a morning brief.

**Decision.**
- New `Nudge` model owns one row per surfaced insight (kind + entity ref + body + lifecycle timestamps).
- Detectors live in `src/lib/ai/nudges.ts` as pure functions returning `NudgeDraft[]` (no DB writes). One detector per kind: `STALE_GOAL`, `BROKEN_STREAK`, `OVERDUE_TASKS`, `EMPTY_PLAN`, `MORNING_BRIEF`.
- Orchestrator `generateNudges(userId)` runs all detectors, dedupes against existing non-dismissed rows on `(userId, kind, entityId)`, and persists new ones.
- **AI rephrase is optional and silent**: if any provider in the chain (Ollama first per ADL #21) is reachable, the deterministic template body is rewritten in a warmer voice. Failures swallow back to the template — engine works with zero providers configured.
- Endpoints: per-user `GET /api/ai/nudges`, `POST /api/ai/nudges/generate`, `POST /api/ai/nudges/[id]/dismiss`, `POST /api/ai/nudges/[id]/act`. Multi-user batch runner: `POST /api/cron/nudges` gated by `x-cron-secret` header (uses `CRON_SECRET` env).
- Trigger source is environment-agnostic: Vercel cron in prod, Windows Task Scheduler locally via `scripts/cron/run-nudges.{bat,ps1}`. The dashboard also calls `generate` once-per-day on mount as a self-healing fallback when scheduled runs are missed (laptop off, etc.).
- UI: `NudgePanel` mounted above `DashboardStats` on `/dashboard`. Dismiss `×` per nudge; optional CTA deep-link to the relevant module.

**Consequences.**
- Adds 1 model + 3 enums to the schema. No breaking changes to existing models.
- The cron endpoint is the only PLOS route that authenticates by header secret instead of `requireUserId()` — clearly isolated under `/api/cron/`.
- Nudge dedupe relies on `(kind, entityId)` so re-running the generator is idempotent within the same day for the same entity.
- No notifications (email/push) and no snooze-with-duration in this milestone — just dismiss + expiry.

**Status.** Implemented in M2.2.

---

### ADL #23 — Persona library expansion + per-session persona lock (2026-06-15)

**Context.** Phase 2 originally planned three persona stubs (Mentor, Coach, Technical). Only `builder` shipped. The chat UI has no persona switcher, and Zustand `activePersonaId` is unused. Multi-persona behaviour was always part of the AI module's brief and is the Phase 2 capstone.

**Decision.**
- Persona library expands from 1 → **4 personas**: `builder`, `coach`, `mentor`, `tactician`. Each has a distinct `systemPrompt` shaping voice, focus, and filing-intensity.
  - `builder` — product partner; high filing intensity (tasks/backlog/ideas).
  - `coach` — habits + accountability; nudges toward routines; medium filing.
  - `mentor` — reflective, long-horizon; low filing (favours `remember` + journal).
  - `tactician` — execution focus; high filing of tasks + journal-of-record.
- `PersonaId` union, `chatSendSchema.persona`, `sessionCreateSchema.persona` are widened to the 4 IDs.
- **Persona is immutable per `ChatSession`.** Once a session has ≥1 user message, persona is locked. Switching personas means starting a new chat. Rationale: persona shapes the system prompt for every turn — mid-session swaps produce incoherent context.
- Persona switcher lives in the chat header. On a new (empty) chat it's interactive; on any chat with history it renders the locked persona as a static badge.
- Default persona for a new chat reads from Zustand `activePersonaId`, falling back to `builder`. Selecting a persona in the switcher updates Zustand so the next new chat starts there.
- Chat header also shows the **real** provider/model from the last assistant message (e.g. `ollama · llama3.1:8b`), replacing the hardcoded `"gemini"` string left over from pre-ADL #21.

**Consequences.**
- No schema change. `ChatSession.persona` was already `String @default("builder")` — existing rows are valid.
- `getPersona()` falls back to `builder` for unknown IDs, so a future persona removal can't break old sessions.
- Zero new dependencies. Office-PC safe (no `npm install`, no migration).
- Intent-extraction prompt (`ACTION_INSTRUCTIONS`) is persona-agnostic and unchanged — actions are extracted the same way regardless of which persona generated the reply.

**Status.** Implemented in M2.3.

---

### ADL #24 — AI Memory management UI v2 (2026-06-15)

**Context.** `MemorySection` shipped in Phase 2 as a minimal create-list-pin-delete table. With 12 memories injected into every chat turn (per `lib/ai/context.ts`), users need to curate the list confidently — find a row, fix its wording, dial salience up or down.

**Decision.**
- `MemorySection` gains: debounced search box, kind filter chips (FACT / PREFERENCE / CONTEXT / GOAL / all), inline edit of `content` and `salience`, and a richer empty state.
- Server-side filtering already exists on `GET /api/ai/memory` (`?kind=`, `?q=`) — UI now wires both query params instead of filtering client-side.
- No schema change, no API change.

**Status.** Implemented in M2.3.

---

### ADL #25 — AI Day Planner: propose-then-review (2026-06-15)

**Context.** Today the planning page generates a day from a deterministic per-WorkMode template (`/api/time-blocks/generate`) and re-shifts flex blocks around a busy window (`/api/time-blocks/replan`). Neither call uses an LLM. The user wants an AI that **thinks about their day** — pulls together today's tasks, undone habits, active goals, and the work-mode template — and **proposes a block plan they review before committing**.

**Decision.**
- New flow split into two endpoints:
  - `POST /api/daily-plan/ai-propose` — read-only. Gathers context, calls the LLM, validates the JSON shape with Zod, fixes any collisions vs existing locked/manual blocks server-side, and returns a `PlanProposal`. **No DB writes.**
  - `POST /api/daily-plan/ai-accept` — persists accepted proposal blocks in one transaction. All written rows carry `source: "AI"`. Existing manual + locked blocks are preserved untouched. Pre-existing `AI` and `TEMPLATE` blocks overlapping the accepted windows are deleted first so a re-plan replaces them cleanly.
- The proposal lives **only in the client** between propose and accept (no draft table). The user can deselect individual proposed blocks before accepting. Discard is a no-op (nothing to clean up).
- **Manual + locked blocks are sacred.** If the LLM emits a block that overlaps a locked or manual block, the server trims or drops it before returning the proposal. The LLM never directly writes the schedule.
- **JSON safety net.** Small local models (Ollama llama3.1:8b) occasionally fail the strict JSON output rule. The planner runs the LLM call once; on Zod failure it retries **once** with a tighter "OUTPUT ONLY JSON — your previous reply failed validation" prompt and returns an explicit error if that also fails. This is the lightweight mitigation for the broader "small models skip JSON" concern; full prompt tuning is deferred.
- **Reasoning fields.** Each proposed block carries a short `reason` string from the LLM, surfaced in the review UI so the user can see why the AI placed it where it did. The `reason` is **not persisted** on accept (TimeBlock has no such column and adding one is out of scope this milestone — it would only show during review).
- **AI button.** Planning page gets a new "AI plan my day" button next to "Apply template" (existing `Sparkles` icon already used for re-plan; new button uses a different glyph). Reviewing locks the timeline interaction until accept/discard so the user can't double-write.

**Consequences.**
- No schema change. `BlockSource.AI` already exists.
- The propose endpoint can fail without side effects, which is the safe default for an experimental feature dependent on local LLM quality.
- Daily plans become a hybrid: deterministic skeleton from the template + AI-proposed work blocks layered on top + user's manual additions, with `source` distinguishing each.
- Cost is local Ollama compute only — zero cloud cost.
- Trigger is manual (user clicks the button). No background generation, no daily cron — keeps user agency intact and avoids surprise overwrites.

**Status.** Implemented in M2.4.

---

### ADL #26 — AI action vocabulary expansion + multi-day planning (2026-06-15)

**Context.** Three feedback loops surfaced together after M2.4:
1. The chat intent extractor knew six actions (`feature_request`, `create_task`, `create_goal`, `create_idea`, `create_journal_entry`, `remember`) but couldn't *manage* a daily life — it couldn't create a project, create or log a habit, mark a task as "today", or complete a task from chat.
2. The AI Day Planner's per-block `reason` field was returned by the LLM and stored as a `notes` prefix (`"AI: …"`) but the timeline never surfaced it — the user couldn't see *why* the AI chose a given block once accepted.
3. The planner thought one day at a time. Users want the AI to "plan my week" — think across multiple days in one pass and let them review per-day before accepting any of it.

**Decision.**

*Action vocabulary (five new types):*
- `create_project` → `Project` (defaults: `type: PERSONAL`, `status: ACTIVE`).
- `create_habit` → `Habit` (defaults: `workModes: []`, `isRitual: false`). Optional `ritualType: "morning"|"evening"`.
- `log_habit` → `HabitLog`. Resolves `habitTitle` case-insensitively against the user's habits. Date defaults to today. Upsert on `(habitId, date)` so re-logging same day updates rather than throws.
- `add_task_to_today` → flips `Task.todayFlag = true`. Resolves by case-insensitive title match (most recently updated incomplete task wins ties).
- `complete_task` → sets `Task.completed = true, completedAt = now()`. Same resolution rule.

Both task-targeting actions are **idempotent** — re-running them is a no-op. Both fail gracefully (returning `kind: "error"`) when no matching habit/task is found rather than guessing wrong.

*"Why this block?" UX:*
The accepted `TimeBlock.notes` already carry `"AI: <reason>"`. No schema change. The timeline now shows the reason as a small caption under AI-source blocks (≤ 2 lines, expandable to full text in the edit dialog which already shows `notes`).

*Multi-day planner:*
- New endpoint `POST /api/daily-plan/ai-propose-range` returns `{ proposals: PlanProposal[] }`. Accepts `startDate`, `endDate` (max **7 days**), optional `workModeByDate` map. Sequential per-day calls share the same gathered user context (built once) and the LLM is told *"day N of M in this week's plan"* so it doesn't double-book the same task across days.
- `proposeDayPlan` is refactored: extracts `proposeDayPlanWithContext({ userId, date, workMode, context, immovable, hint })` taking pre-built context so the range endpoint doesn't re-query goals/tasks 7 times. The single-day endpoint still works unchanged.
- Accept is reused as-is — the client posts each accepted day's blocks to the existing `POST /api/daily-plan/ai-accept`. Each day is its own transaction so a failure on Tuesday doesn't roll back Monday.
- Review UI: `WeekPlanReviewPanel` wraps the existing `AIPlanReviewPanel` in a horizontal day-tab strip. Each tab carries its own selection state; "Accept all selected days" issues one accept call per non-empty day.
- New button "Plan this week" sits next to "AI plan my day". It always plans the next 7 days starting from the page's current date.

**Snooze / "remind me tomorrow"** is explicitly **out of scope**. The button is opt-in — not clicking it *is* the snooze.

**Consequences.**
- No schema change. All five actions and the range planner use existing tables.
- Action extractor prompt grows (~+50 lines in `ACTION_INSTRUCTIONS`) — well within the 1024-token budget.
- Range planner cost = N × single-day cost. Local Ollama makes this affordable; with a cloud fallback this could get expensive — surfaced in the UI as "Planning 7 days, this may take a minute".
- Task title resolution by substring is **fuzzy by design**. If the user has two tasks "Email Dad" and "Email Dad about flights", the AI says "complete Email Dad" → we complete the most recently updated one. Better than refusing.

**Status.** Implemented in M2.5.

---

### ADL #27 — PLOS is an installable PWA (2026-06-15)

**Context.** The orchestrator session of 2026-06-15 surfaced a hard blocker for everyday use: the sidebar was `hidden md:flex` and there was no replacement on phones, so the user literally could not switch modules on mobile. Phase A (`feat(layout): mobile shell`) fixed the chrome. With the shell now mobile-fit, the next question was *how does the user actually launch PLOS from their phone* — a browser tab is awkward; a real home-screen app is not.

**Decision.** Ship PLOS as an installable PWA. Strictly **shell-only** (no service worker, no offline cache, no push notifications) — those are deferred to Phase 3.

*Manifest (`public/manifest.json`):*
- `display: "standalone"` — no browser chrome when launched from home screen.
- `start_url: "/dashboard"` — `(auth)` middleware redirects to `/login` if there is no session.
- `scope: "/"` — entire app stays in the installed shell.
- `orientation: "any"` — planning grid benefits from landscape; chat/journal from portrait.
- `theme_color` and `background_color` both `#0a0a0a` (matches `--background` HSL `240 10% 4%`).
- `categories: ["productivity", "lifestyle"]`.

*Icons (SVG-first, no PNG pipeline):*
- `icon.svg`, `icon-192.svg`, `icon-512.svg` for Android / Chrome / standard PWA install.
- `icon-maskable.svg` (separate file, no rounded corners, glyph shrunk into safe zone) for Android adaptive-icon masks — without this, Android crops the rounded corners off and the icon looks clipped on Pixel/OneUI launchers.
- `apple-icon.svg` (180×180) for iOS Add-to-Home-Screen.
- All icons are inline SVG (white "P" on `#1e6fff` rounded square — same family as the in-app `bg-primary` sidebar logo). Chosen because: (a) SVG is crisp at any density without a PNG export step the office PC can't run; (b) easy to swap when we have a real logo; (c) Next 14 + iOS 16.4+ + all evergreen Android browsers support SVG manifest icons.

*Root layout (`app/layout.tsx`):*
- Adds `metadata.manifest`, `metadata.icons.{icon,apple,shortcut}`, `metadata.appleWebApp` (`capable: true`, `statusBarStyle: "black-translucent"`).
- `metadata.formatDetection.{telephone,address,email}: false` — stops iOS Safari from auto-linking numeric/email substrings inside task titles and AI replies.
- The Phase A `viewport.themeColor: "#0a0a0a"` already matches the manifest theme color, so the iOS status bar tints correctly the moment the app is installed.

*Indexing (`public/robots.txt`):*
- `User-agent: * / Disallow: /`. PLOS is a personal app; if it ever ships to Vercel under a public URL, search engines should never index `/dashboard`, `/journal`, etc.

**Out of scope (explicit non-decisions, deferred to Phase 3):**
- Service worker / `next-pwa` / Workbox. We are not promising offline behaviour.
- IndexedDB write queue. All mutations remain online-only.
- Web Push API. Nudges remain in-app banners.
- App-store wrapping (TWA / Bubblewrap). Home-screen install is enough.

**Consequences.**
- **Zero deps added** — pure Next 14 file-based metadata.
- **Zero schema change.**
- The user can `Add to Home Screen` on iOS Safari and Android Chrome and PLOS opens full-screen with the PLOS icon and the dark-theme status bar.
- Because there is no service worker, *any* offline state (lost WiFi mid-chat) will fail with a network error — that is acceptable for v1; the app already assumes connectivity to the local Postgres / Ollama on the home PC.
- Robots.txt blocks all crawlers globally — if PLOS ever becomes multi-tenant SaaS (Phase 3), this file is the first thing to revisit.

**Status.** Implemented in Phase B (mobile delivery plan).

---

### ADL #28 — Implicit fallback chain includes Ollama (2026-06-15)

**Context.** A user-facing AI call died with `All AI providers failed → gemini: 429 quota exceeded | openai: 429 quota exceeded` even though `ollama serve` was running on the home PC with a healthy `llama3.1:8b`. The provider chain should have failed over to the local model and returned a successful answer; instead it surfaced an error.

**Root cause.** `resolveChain()` in `src/lib/ai/index.ts` built its **implicit fallback** list from `["gemini", "openai", "anthropic", "groq"]` — Ollama was deliberately excluded with a comment claiming it would otherwise appear twice when `DEFAULT_AI_PROVIDER=ollama`. The comment was wrong: the `seen` Set immediately below already dedupes against `primary` and `explicit`. The exclusion silently dropped the only always-available provider from every chain whose primary was a cloud provider.

A secondary drift compounded the bug: `.env.example` still shipped `DEFAULT_AI_PROVIDER="gemini"` despite ADL #21 making Ollama the default in code. Any user who copied the example got cloud-first with **no local safety net** — the exact configuration that just bit us.

**Decision.**

1. **Append `"ollama"` to `implicitOrder`** in `resolveChain()`. The `seen` Set already prevents double-listing, so the special case was never needed.
2. **Align `.env.example` with ADL #21**: `DEFAULT_AI_PROVIDER="ollama"`, document `OLLAMA_MODEL` / `OLLAMA_BASE_URL`, and add a comment block explaining that implicit fallback auto-picks up any provider whose `available()` returns true (Ollama always; cloud only when their API key is set).
3. **No code outside those two files changes.** No schema, no migration, no new deps.

**Consequences.**
- After this change, the chain that just failed (`gemini → openai`) becomes `gemini → openai → ollama`. Today's cloud quota exhaustion would have silently fallen through to the local model and returned a usable answer.
- Users who set up a fresh `.env.local` from the template now get the documented ADL #21 behaviour (Ollama-first) instead of the legacy Gemini-first config.
- The Frankenstein guard in `completeStream()` is unaffected — fallback still only happens before any token reaches the client.

**Status.** Shipped.

---

### ADL #32 — AI is Ollama-only; cloud providers deprecated (2026-06-15)

**Context.** ADL #21 (2026-06-14) made Ollama the default provider. ADL #28 (2026-06-15) added Ollama as the implicit last-resort fallback after the cloud chain. With local Ollama proven sufficient for PLOS's personal-scale workload — chat, intent extraction, nudges, day planner, week planner — and the privacy / zero-cost / no-vendor-lockin argument decisive, the remaining cloud providers are now dead weight: extra npm dependencies (`@google/generative-ai`, `openai`), extra environment surface, extra failure modes in tests and CI, and the user has explicitly stated no intent to reintroduce cloud AI in the foreseeable future.

**Decision.**

- The active AI provider chain collapses to **`["ollama"]`**. No Gemini, no OpenAI, no Anthropic, no Groq.
- `resolveChain()` in `src/lib/ai/index.ts` returns `["ollama"]` unconditionally; `AI_FALLBACK_CHAIN`, `DEFAULT_AI_PROVIDER`, and cloud API keys are ignored.
- Cloud adapter files (`src/lib/ai/providers/{gemini,openai}.ts`) and their npm SDKs are **removed from the repo** (not kept as optional, unlike ADL #21).
- Env vars removed from `.env.example`: `GEMINI_API_KEY`, `OPENAI_API_KEY`, `GEMINI_MODEL`, `OPENAI_MODEL`, `ANTHROPIC_API_KEY`, `GROQ_API_KEY`, `AI_FALLBACK_CHAIN`, `DEFAULT_AI_PROVIDER`. Only `OLLAMA_BASE_URL` and `OLLAMA_MODEL` remain.
- `AiProvider` interface stays unchanged so future re-introduction of a cloud provider is purely additive (non-breaking).
- The streaming "no-Frankenstein" guard in `completeStream()` becomes vestigial (single-provider chain) but is retained at zero cost — protects any future re-expansion.
- Historical `ChatMessage.provider` rows holding `"gemini"` or `"openai"` are left untouched as record-of-truth; new rows will always be `"ollama"`.

**Consequences.**

- −2 npm dependencies, −2 provider files, smaller `.env.example`, smaller mental footprint for every new contributor.
- All AI features now hard-require `ollama serve` running locally. `AiUnavailableError` becomes terminal — no cloud safety net.
- Vercel production deploy is **not viable** until self-hosted (see ADL #22) — Vercel cannot reach the user's home-PC Ollama. Production usage is the home-PC dev server for now.
- Supersedes the **provider-choice** dimension of ADL #11, #21 (cloud-as-optional clause), #24, #25, #27, #28, #29, #30. Their *other* architectural decisions (SSE streaming protocol, chat persistence, persona system, action vocabulary, no-Frankenstein guard, JSON-safety retry) remain in force.
- Audit / Backend / AI / Frontend / Master Orchestrator agent files that still describe the chain as Gemini-first must be updated to match — follow-up task.

**Status.** Decided. Code cleanup tracked as a separate follow-up commit — this ADL precedes implementation per the orchestrator's mandatory "log before code" rule.

---

### ADL #33 — Planner is template-as-source + per-date overrides; AI is patch-only (2026-06-15)

**Context.** The original daily-planner UX required the user to press **"Apply template"** on every blank date and exposed two heavyweight Ollama buttons — *"AI plan my day"* and *"AI plan this week"* — that asked the local 8B model to author an entire schedule from scratch. Three problems surfaced in real use on the home PC:

1. The user's actual mental model is *"one canonical day for WFH, one for WFO, one for SAT, one for SUN; tweak as needed"* — they do not want to materialise a fresh plan every morning.
2. The 8B local model is not strong enough to reliably produce a full validated `PlanProposal` JSON envelope for 12+ blocks under timeout pressure; failures cascade into the "AI couldn't fit any blocks" empty-state.
3. The Apply-template button hit `POST /api/time-blocks/generate` and surfaced a generic `Failed to fetch` in the browser when the dev server reloaded mid-request — a UX dead-end that the redesign makes obsolete by removing the button.

**Decision.**

- **Template = source of truth.** A user has at most four templates (one per `WorkMode`: WFH / WFO / SATURDAY / SUNDAY). Editing a template applies to *every future* day of that mode automatically — there is no per-day materialisation step.
- **Per-date overrides via `TimeBlock` rows.** Each persisted row for a date *replaces* any template slot it overlaps in the merged view; non-overlapping rows are appended. Manual edits and AI patches both write rows; the merge layer is pure and lives in `src/lib/planning/merge.ts`.
- **New read endpoint `GET /api/planning/day?date=YYYY-MM-DD`** returns `{ date, workMode, blocks: MergedBlock[], topPriorities }`. The merged `blocks` array carries a `persistent: boolean` flag so the UI can distinguish "this is a template slot you're seeing for free" from "this is a row in the DB you can directly edit / delete".
- **New AI endpoint `POST /api/ai/planner-patch`** asks Ollama for AT MOST THREE small edits — `add_block`, `move_block`, or `set_priorities` — in response to a one-line natural-language request. The merged day is shown to the model as context so it only has to reason about one delta. Output is validated against a strict zod envelope (`reply` + `actions[]`), with ONE retry on failure. Overlap detection happens server-side; rejected actions are reported back to the UI in a `rejections[]` array.
- **Deprecated routes left in place this commit.** `POST /api/time-blocks/generate`, `POST /api/daily-plan/ai-propose`, `POST /api/daily-plan/ai-propose-range` and their related UI panels (`AIPlanReviewPanel`, `WeekPlanReviewPanel`) are no longer reachable from the rewritten `/planning` page but remain in the codebase. **Follow-up commit** will delete them once we're confident the new flow covers all use cases.
- **Dashboard surfaces the live day.** A new `DashboardDayTimeline` widget reads from the same `/api/planning/day` endpoint, renders today's full schedule in a scrollable list (max-height 480px), auto-scrolls the **currently-active** block into view on mount, and ticks the highlight every 60s as time advances. Past blocks dim to 50%; "Now" gets a primary-color ring + pulse pill; "Next" gets a lighter ring when no block is active.
- **Priorities source unchanged.** `DailyPlan.topPriorities` continues to be the read/write target for both the existing `DailyPlanPanel` (manual entry) and the new `set_priorities` AI action. Read-only on the planner page and the dashboard timeline header.
- **No schema migration required.** Existing `TimeBlock`, `TimeBlockTemplate`, and `DailyPlan` tables cover every requirement.

**Consequences.**

- The user never sees an empty planner again — even a brand-new account renders the bundled `DEFAULT_TEMPLATES[mode]` slots.
- Local Ollama load drops from "design 12 blocks" to "pick at most 3 from a strict tool vocabulary" — feasible on an 8B model.
- The dashboard becomes the user's "this is your day, right now" view rather than just a morning-entry form.
- Removing a template slot for a specific date is **not yet supported** (the merge layer can only replace via overlap, not subtract). Planned for M2.7: add `DailyPlan.skipTemplateSlots Json @default("[]")` and a `remove_block` AI action.
- The legacy `AIPlanReviewPanel`/`WeekPlanReviewPanel` components are dead code as of this commit — guard against re-use until they're deleted.
- Audit-friendly: the new endpoint is read-only, the new AI endpoint constrains the model to three vetted action types, and overlap rules are enforced server-side so a misbehaving model cannot corrupt a day.

**Status.** Shipped (M2.6).

---

### ADL #34 — Cloud AI providers reinstated for hosted environments; per-user selectable (2026-06-19)

**Context.** ADL #32 (2026-06-15) collapsed the AI chain to Ollama-only, which is correct for local home-PC use but makes the product **un-deployable** to Vercel — Vercel functions cannot reach `http://localhost:11434` on the user's home PC. The user has now decided to publish PLOS at `https://plos.cloud101.in` (Vercel) for mobile / out-of-home access while continuing to use Ollama for free local dev. Cloud providers must come back, but only where Ollama can't reach.

**Decision.**

- **Provider registry is restored** to wire `gemini`, `openai`, and `anthropic` adapters alongside `ollama`. `groq` remains a reserved (`null`) slot for now.
- **`AiProvider` interface stays unchanged** (ADL #32 explicitly preserved it for additive re-introduction — this ADL is the planned use).
- **Cloud SDKs return as runtime dependencies**: `@google/generative-ai`, `openai`, `@anthropic-ai/sdk`. Each adapter's `available()` returns `true` only when its API key env var is set, so a missing key never breaks the chain.
- **Env surface re-introduced** in `src/lib/env.ts` and `.env.example` (all optional, default empty):
  - `GEMINI_API_KEY`, `GEMINI_MODEL` (default `gemini-2.0-flash`)
  - `OPENAI_API_KEY`, `OPENAI_MODEL` (default `gpt-4o-mini`)
  - `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` (default `claude-3-5-haiku-latest`)
  - `DEFAULT_AI_PROVIDER` and `AI_FALLBACK_CHAIN` re-honoured.
- **Per-user provider override (the headline feature of this ADL).** A new field `User.aiProvider String?` (nullable, default null = use server chain) is added via Prisma migration. The Settings page gains an **AI Provider** section listing each provider whose key is configured server-side, plus a radio for "Use server default". The selected provider is the **first** provider tried for that user's requests; the rest of `resolveChain()` still fills in as fallback.
- **`resolveChain()` becomes user-aware.** Signature changes to `resolveChain(userPreference?: AiProviderId)`. When called from an authenticated request, the user's `aiProvider` is read once and passed in. Unauthenticated callers (e.g. cron nudges) keep the env-driven chain.
- **Environment-driven defaults**:
  - **Local dev** (`NODE_ENV=development`, no cloud keys): `DEFAULT_AI_PROVIDER=ollama`, no fallback chain. Identical behaviour to ADL #32 today.
  - **Vercel prod** (`VERCEL=1`, cloud keys set, no Ollama): `DEFAULT_AI_PROVIDER=gemini`, `AI_FALLBACK_CHAIN=openai,anthropic`. Ollama is *not* in the chain because Vercel can't reach it.
  - **Home-PC prod mirror** (`NODE_ENV=production`, localhost): can run either chain; defaults remain Ollama unless the user opts in.
- **No streaming Frankenstein**. The existing `completeStream()` guard from ADL #21 is reactivated and tested — multi-provider chains can now fail mid-stream again, and the guard ensures we only commit to a provider once it has produced its first token.
- **`ChatMessage.provider` and `.model` columns** continue to record the *actual* provider that answered (never the configured chain). Settings UI shows a per-message badge so the user can see whether a reply came from Gemini, Ollama, etc.
- **Cost & privacy disclosure**. The Settings UI must show a short notice: "Cloud providers send your messages to a third party. Choose Ollama for local-only privacy (home PC required)."
- **Tests.** Each adapter ships with a `MockProvider` and a unit test verifying chain resolution including user override; the existing Vitest matrix is restored. E2E tests stay on Ollama via `DEFAULT_AI_PROVIDER=ollama` in `.env.test`.

**Consequences.**

- **Supersedes ADL #32** in part: the "single-provider chain" rule is dropped; the "no cloud keys in `.env.example`" rule is dropped. ADL #32's privacy-by-default stance is preserved as the *local-dev default*.
- +3 npm dependencies, larger `.env.example`, +1 Prisma migration (`User.aiProvider`), +1 Settings UI section.
- Vercel deploy becomes viable in tandem with ADL #35 (remote DB). Self-hosted Docker path (originally hinted in ADL #22) is no longer required for hosting.
- Per-call cloud cost re-enters the product. Mitigation: respect existing `RPM_BUDGET` rate-limit; surface provider/model + token counts in the chat header so the user sees what each message cost.
- Cron nudges (`scripts/cron/run-nudges.*`) on the home PC continue to use Ollama (their env file is local). Vercel does **not** run the nudge cron yet — out of scope for this ADL.
- Audit / Backend / AI / Frontend / Master Orchestrator agent files that still describe the chain as "Ollama-only" must be updated to reflect the dual posture (local = Ollama; hosted = cloud chain; per-user override) — follow-up task.

**Status.** Decided. Implementation pending user sign-off on the orchestrator plan.

---

### ADL #35 — Managed remote Postgres permitted for hosted environments (2026-06-19)

**Context.** ADL #20 (2026-06) mandated zero remote DBs after the Supabase removal — `plos_dev` on `localhost:5432`, `plos_prod` on `localhost:5433` in Docker. The new Vercel deployment at `https://plos.cloud101.in` cannot reach either; Vercel functions resolve `localhost` to the function sandbox, not the user's home PC. A hosted database is therefore a hard requirement for the public deploy.

**Decision.**

- **Localhost rule survives for dev / prod-mirror.** All home-PC development continues to point at `localhost:5432` (`plos_dev`) and `localhost:5433` (`plos_prod` Docker). No change to `db:dev:*` / `db:prod:*` / `db:test:*` scripts. The `AGENT-LOCALDB.md` contract stands for local work.
- **A new third tier — `plos_hosted` — is permitted exclusively for the Vercel deployment.** Provider: **managed Postgres** (Neon, Vercel Postgres, Supabase, or Railway — see open question below). Pooled `DATABASE_URL` for Vercel functions; direct `DIRECT_URL` for Prisma migrations.
- **Connection string lives in Vercel env vars only**, never committed. `.env.example` gets a commented `# DATABASE_URL=postgres://...neon.tech/... (Vercel only — see ADL #35)` block.
- **Migration path is push-based**: Vercel's build step runs `prisma generate` (already standard) but **not** `prisma migrate deploy` automatically — migrations are applied manually from the home PC with `DATABASE_URL=<hosted>` `npx prisma migrate deploy`. This keeps the home PC as the authoritative migration runner and avoids surprise schema drift on every deploy.
- **Seed is opt-in.** `prisma/seed.ts` is not run against `plos_hosted` automatically; first-time seeding is a one-shot manual command. No demo data is shipped to the public host.
- **Tenant isolation unchanged.** `requireUserId()` in `src/lib/api.ts` continues to be the only isolation layer. **No Postgres RLS is enabled on the hosted DB** — same application-layer rule as local. This is explicitly accepted: the hosted instance is single-tenant for the foreseeable future (just the owner / family on a public URL).
- **Backups.** The chosen managed provider's automatic daily backups are sufficient for v1; a periodic `pg_dump` from the home PC into the existing `scripts/db/restore-local.ps1` flow gives a local copy for disaster recovery.
- **NextAuth session table.** No changes — `Account`, `Session`, `User`, `VerificationToken` tables already work on any Postgres. `NEXTAUTH_URL=https://plos.cloud101.in` and `AUTH_TRUST_HOST=true` are set on Vercel.
- **Connection limits.** Vercel's serverless functions can blow past direct-connection limits on free Postgres tiers. The chosen managed provider must offer **PgBouncer / connection pooling** in front of the database (Neon's pooled URL, Vercel Postgres' `POSTGRES_URL`, Supabase pooler, Railway's PgBouncer plugin) — Prisma uses the pooled URL as `DATABASE_URL` and the direct URL as `DIRECT_URL`.

**Open question — managed provider choice.** All four candidates work. Defaults assumed unless user picks otherwise during planning:

| Provider | Free-tier fit | Notes |
|---|---|---|
| **Neon** (recommended) | 0.5 GB storage, autoscale, branching | Cleanest Prisma + Vercel story; pooled URL native; cold-start ~300ms |
| Vercel Postgres | 256 MB free, integrates with project env | Backed by Neon under the hood; simplest setup but smallest free tier |
| Supabase | 500 MB free, includes Auth/Storage we won't use | More moving parts; ADL #17 removed their JS client — only the Postgres URL would be used |
| Railway | 500 MB free, no built-in pooler (needs PgBouncer plugin) | Most generic; extra setup for pooling |

**Consequences.**

- **Partially reverses ADL #20.** Localhost remains the rule for dev/prod-mirror; the carve-out is one named DB (`plos_hosted`) for one named environment (Vercel). No other remote DBs are permitted.
- New columns in `AGENT-LOCALDB.md`: a section documenting the hosted tier, the manual migration command, and the prohibition on running it from the office PC (no Prisma installed there per the dual-PC contract).
- `npm run db:*` scripts gain no new entries — hosted operations are one-shot manual commands with explicit env overrides, deliberately *not* aliased to avoid accidental destructive use.
- Audit agent gains a new red flag: any new code that hardcodes `localhost` in a `DATABASE_URL` is fine; any code that hardcodes a `*.neon.tech` / `*.supabase.co` / `*.railway.app` URL outside of documentation is a 🔴 Critical violation.
- Cron jobs (nudges) stay on the home PC against `plos_prod`; they do not touch `plos_hosted` in this ADL.

**Status.** Decided. Provider choice pending — see open question. Migration runbook to be added to `MIGRATION-RUNBOOK.md` as part of implementation.

---

### ADL #36 — Production password-reset gated by RESET_SECRET (2026-06-19)

**Context.** ADL #13 (2026-06) made `/api/auth/reset-password` a **direct no-token flow** — any unauthenticated `POST { email, password }` rewrites the password. Fine for `localhost`, **catastrophic** on a public URL: with public signups closed (per Batch 3 hardening) but the reset route open, a stranger could still take over an account by guessing the email. Yet a full token + email reset flow is heavy for a single-tenant deploy and was deliberately rejected by ADL #13.

**Decision.**

- **Local dev / prod-mirror behaviour unchanged.** When `NODE_ENV !== "production"`, the endpoint stays open exactly as ADL #13 specified — the test suite, dev seed flow, and home-PC mirror keep working without ceremony.
- **In production, the endpoint requires `Authorization: Bearer <RESET_SECRET>`.** `RESET_SECRET` is a fresh `openssl rand -hex 32` value, stored only as a Vercel environment variable. Missing or wrong header → `401`. Same JSON body as today: `{ email, password }`.
- **UI surface in production.** The `/login` page's "Forgot password?" link displays "Contact admin for a reset" instead of routing to the reset form. The reset form itself is removed from the production bundle via a server-side check that returns a 404 page when `NODE_ENV=production` and no admin session is present.
- **Admin reset workflow on home PC.** A new script `scripts/auth/admin-reset.ps1` wraps the call:
  ```powershell
  .\scripts\auth\admin-reset.ps1 -Email "you@cloud101.in" -NewPassword "<plaintext>"
  ```
  The script reads `RESET_SECRET` and the target host (`PLOS_PROD_URL`, default `https://plos.cloud101.in`) from `.env.production.hosted.local` — a file that lives ONLY on the home PC, mirrors the Vercel env values, and is `.gitignore`'d.
- **Last-resort fallback.** If `RESET_SECRET` is lost, the Neon SQL console can run `UPDATE "User" SET "passwordHash" = '<bcrypt-of-new-pw>' WHERE email = ...`. Documented in the runbook, not automated.
- **Test coverage.** When E2E tests run with `NODE_ENV=test` they hit the open path (no header required), so M00 auth tests need no change. A new unit test asserts the production gate (`NODE_ENV=production` + no header → 401; with valid header → 200).
- **No new dependencies, no new tables, no new env vars beyond `RESET_SECRET` and the home-PC-only `PLOS_PROD_URL`.**

**Consequences.**

- Public visitors can no longer hijack accounts even though signups are closed.
- The owner (you) can still recover lockouts from the home PC in one command without paying the engineering cost of a token-table + email pipeline.
- The endpoint becomes effectively single-tenant in production — fine while PLOS is a personal product, **revisit** if it ever ships to multiple users (then upgrade to a real token+email flow, reversing parts of ADL #13).
- `AGENT-AUDIT.md` gains a new red flag: any production deploy where the reset route returns 200 without a bearer header is a 🔴 Critical violation.

**Status.** Decided. Implementation lands in Batch 3 alongside the Vercel deploy.

---

### ADL #37 — Vercel production cutover (2026-06-22)

**Context.** After ADL #34 (cloud AI providers), ADL #35 (Neon carve-out) and ADL #36 (`RESET_SECRET` gate) were decided, the remaining work to take PLOS public at `https://plos.cloud101.in` was operational: pick the production branch, wire Vercel, and add basic web analytics so the owner can see if anything is actually being used. This ADL records the cutover.

**Decision.**

- **`production-main` is the protected production branch.** It tracks ahead of `main` and is the only branch Vercel auto-deploys. `main` remains the integration target for local work; promotions to production happen via fast-forward merges from `main` → `production-main` from the home PC.
- **Vercel project configuration.** Root directory `plos-app/`, framework Next.js, Node 20, build command `next build`, install command `npm install`, output `.next`. `prisma generate` runs in the postinstall hook — `prisma migrate deploy` is intentionally NOT in the build (ADL #35 mandates manual migrations from the home PC via `scripts/db/migrate-hosted.ps1`).
- **Env vars on Vercel** (production environment only): `DATABASE_URL` + `DIRECT_URL` (Neon pooled + direct, per ADL #35), `NEXTAUTH_SECRET`, `NEXTAUTH_URL=https://plos.cloud101.in`, `AUTH_TRUST_HOST=true`, `RESET_SECRET` (per ADL #36), `DEFAULT_AI_PROVIDER=gemini`, `AI_FALLBACK_CHAIN=openai,anthropic`, `GEMINI_API_KEY`/`OPENAI_API_KEY`/`ANTHROPIC_API_KEY`. **`OLLAMA_BASE_URL` is intentionally absent** — Vercel functions cannot reach a home-PC daemon.
- **Web analytics.** `@vercel/analytics@^2.0.1` added as a runtime dep; `<Analytics />` mounted once in `src/app/layout.tsx` below the `<Providers>` tree. First-party only — no Google Analytics, no third-party tag manager, no cookie banner needed (Vercel Analytics is cookie-less).
- **Domain.** Custom domain `plos.cloud101.in` attached via the existing Cloudflare DNS for `cloud101.in` (CNAME → Vercel). HTTPS terminated by Vercel; no edge config.
- **Smoke check after every promotion.** Home PC opens `https://plos.cloud101.in`, logs in with the production credentials, checks: dashboard renders, chat round-trips through Gemini, a new task persists. If any of those fail, the promotion is rolled back via the Vercel dashboard's instant-rollback button.

**Consequences.**

- +1 runtime dep (`@vercel/analytics`). +2 lines in `src/app/layout.tsx`.
- The `production-main` branch becomes the de-facto release contract — anything merged there is live within Vercel's deploy window (~2 min).
- Migrations diverge from deploys: schema changes now require a deliberate two-step (push code → run hosted migration from home PC) instead of being implicit in the build. This is the correct trade-off per ADL #35.
- Web Analytics surfaces unique visitors + page views without any PII or cookies. The cookie banner question is therefore moot for v1; revisit only if a third-party analytics tool is added.
- Ollama-on-localhost path remains valid for dev (per ADL #34) — hosted environment is cloud-AI by configuration, not by code change.

**Status.** Shipped. Cutover completed 2026-06-22; `production-main` is live at `https://plos.cloud101.in`.

---

### ADL #38 — Finance Tracker module (Phase 3 slice 1) (2026-06-22)

**Context.** Phase 2 is production-live on Vercel + Neon (per ADL #37). The next product slice is the **Finance Tracker** — a personal ledger covering accounts, categorised transactions, and monthly budgets, deliberately scoped down from the full Phase 3 vision (no bank-feed import, no receipt OCR, no investment tracking). The user is in India and runs PLOS as a single-tenant personal product; multi-currency conversion and multi-tenant SaaS concerns are out of scope for this slice. The AI chat surface (ADL #25/#26) gains three new intents so transactions can be logged conversationally without leaving the chat panel.

**Naming-collision note.** NextAuth already owns `model Account` (OAuth provider link table) in `prisma/schema.prisma`. Re-using the bare name `Account` for a financial account would be ambiguous in code (`prisma.account.*` would silently target the wrong table), break IDE autocomplete, and create a landmine for future refactors. Similarly, `Category` is too generic and is likely to be wanted later for project / learning / habit categorisation. **All Finance models therefore take the `Finance*` prefix** (`FinanceAccount`, `FinanceCategory`, `FinanceTransaction`). `Budget` does not need a prefix — it is unambiguous and unlikely to clash with future modules.

**Decision.**

- **4 new Prisma models** (full field shapes are defined here; the LocalDB agent transcribes them into `plos-app/prisma/schema.prisma` verbatim):

  1. **`FinanceAccount`** — a user's place to keep money.
     - `id String @id @default(cuid())`
     - `userId String` + `user User @relation(fields: [userId], references: [id], onDelete: Cascade)`
     - `name String` (e.g. "HDFC Savings", "Cash Wallet")
     - `kind FinanceAccountKind`
     - `currency String @default("INR")` (ISO 4217, 3 chars — see *Currency* below)
     - `openingBalance Decimal @db.Decimal(12, 2) @default(0)`
     - `archived Boolean @default(false)`
     - `createdAt DateTime @default(now())`
     - `updatedAt DateTime @updatedAt`
     - Relations: `transactions FinanceTransaction[] @relation("AccountTransactions")`, `incomingTransfers FinanceTransaction[] @relation("AccountIncomingTransfers")`
     - `@@index([userId])`
     - `@@index([userId, archived])`

  2. **`FinanceCategory`** — income or expense bucket.
     - `id String @id @default(cuid())`
     - `userId String` + cascading `User` relation
     - `name String`
     - `kind FinanceCategoryKind`
     - `color String @default("#64748b")` (hex, displayed in the UI)
     - `icon String @default("circle")` (lucide-react icon name)
     - `archived Boolean @default(false)`
     - `createdAt DateTime @default(now())`
     - `updatedAt DateTime @updatedAt`
     - Relations: `transactions FinanceTransaction[]`, `budgets Budget[]`
     - `@@unique([userId, name, kind])` — a user can have one "Food" expense category and one "Food" income category, but not two of the same kind
     - `@@index([userId])`

  3. **`FinanceTransaction`** — single ledger row.
     - `id String @id @default(cuid())`
     - `userId String` + cascading `User` relation
     - `accountId String` (the "from" account; for INCOME this is the receiving account)
     - `account FinanceAccount @relation("AccountTransactions", fields: [accountId], references: [id], onDelete: Restrict)`
     - `categoryId String?` (nullable — uncategorised is a valid state)
     - `category FinanceCategory? @relation(fields: [categoryId], references: [id], onDelete: SetNull)`
     - `kind FinanceTransactionKind`
     - `amount Decimal @db.Decimal(12, 2)` (always positive; sign is implied by `kind`)
     - `currency String` (denormalised from the account at write-time for audit stability)
     - `occurredAt DateTime` (user-supplied date/time of the transaction, defaults to "now" at insert)
     - `note String?` (≤ 500 chars, enforced via zod at the API boundary — not via DB constraint)
     - `tags String[]` (Postgres text array; lower-cased + trimmed at the API layer)
     - `transferToAccountId String?` (set ONLY when `kind = TRANSFER`)
     - `transferToAccount FinanceAccount? @relation("AccountIncomingTransfers", fields: [transferToAccountId], references: [id], onDelete: Restrict)`
     - `createdAt DateTime @default(now())`
     - `updatedAt DateTime @updatedAt`
     - `@@index([userId, occurredAt])` — covers the dominant "show me this month" query
     - `@@index([accountId])`
     - `@@index([categoryId])`
     - `@@index([userId, kind])` — used by the summary endpoint

  4. **`Budget`** — monthly cap per category.
     - `id String @id @default(cuid())`
     - `userId String` + cascading `User` relation
     - `categoryId String` + `category FinanceCategory @relation(fields: [categoryId], references: [id], onDelete: Cascade)`
     - `monthStart DateTime @db.Date` (always the first day of the month, normalised at the API layer)
     - `amount Decimal @db.Decimal(12, 2)`
     - `createdAt DateTime @default(now())`
     - `updatedAt DateTime @updatedAt`
     - `@@unique([userId, categoryId, monthStart])` — one budget per category per month
     - `@@index([userId, monthStart])`

  `User` gets four new back-relations (`financeAccounts`, `financeCategories`, `financeTransactions`, `budgets`) — added by LocalDB at migration time.

- **3 new enums:**
  ```prisma
  enum FinanceAccountKind {
    CHECKING
    SAVINGS
    CREDIT_CARD
    CASH
    INVESTMENT
    LOAN
  }

  enum FinanceCategoryKind {
    INCOME
    EXPENSE
  }

  enum FinanceTransactionKind {
    INCOME
    EXPENSE
    TRANSFER
  }
  ```
  Placed in the `// ─── Enums ───` block of `schema.prisma` alongside the existing enums.

- **`Decimal` handling convention — first use in PLOS, set the precedent now:**
  - **Storage.** Always `Decimal @db.Decimal(12, 2)` for monetary values. 12 total digits, 2 after the decimal — supports up to 9,999,999,999.99 in any currency. Never use `Float` / `Double` for money.
  - **Prisma client.** Returns `Prisma.Decimal` (Decimal.js instance). Comparisons must use `.equals()` / `.lt()` / `.gt()`, never `===`.
  - **API serialisation.** The API layer (handlers under `src/app/api/finance/**`) MUST convert every `Decimal` to a **string** before returning JSON. `JSON.stringify` on a `Prisma.Decimal` produces a string by default — but explicit `.toFixed(2)` is required so the wire format is always `"1234.50"`, never `"1234.5"` and never the scientific-notation form that very large or very small numbers would take. Numbers in JSON are IEEE-754 doubles and silently lose precision at 17+ digits — never send a money value as a JSON number.
  - **Frontend display.** Components in `components/finance/**` parse strings with `parseFloat` only at the boundary of `Intl.NumberFormat` formatting. Display uses the user's browser locale (`navigator.language`) with `{ style: "currency", currency: <txn.currency> }`. Arithmetic in React state stays as strings until the very last moment to avoid accumulating float error in running totals.
  - **Validation.** Zod schemas in `src/lib/validations/finance.ts` accept `amount` as `z.string().regex(/^\d+(\.\d{1,2})?$/)` then `.transform(s => new Prisma.Decimal(s))`. This keeps the wire contract uniform with the read path.
  - This convention applies to every future PLOS model that introduces a `Decimal` column. Document it in the new module's README when the LocalDB agent creates one.

- **Transfer semantics.**
  - A TRANSFER is **ONE `FinanceTransaction` row**, not two. The row carries `kind = TRANSFER`, `accountId` = source, `transferToAccountId` = destination, and a single `amount`.
  - Net effect per account is computed in the read layer: source account treats the row as outgoing, destination treats it as incoming. The summary endpoint (see below) handles this branching.
  - **Rationale for ONE row, not two:** (a) editing or deleting a transfer is a single operation — no risk of leaving a half-applied transfer if the second write fails; (b) category sums naturally exclude transfers because `categoryId` is `null` for them (transfers don't have a category); (c) the audit trail shows the user's intent as a single event, not as a pair of cancelling entries; (d) avoids needing a `transferGroupId` correlation column.
  - TRANSFER rows MUST have `categoryId = null` and `transferToAccountId != null`. Enforced at the zod layer, not the DB — keeps the constraint visible in code.
  - A TRANSFER between two accounts in different currencies is **rejected** at the API layer for this slice (multi-currency conversion is out of scope). Same-currency transfers only.

- **Currency.**
  - Default `"INR"` (Indian Rupee). User confirmed to be in India per existing AGENTS notes; this entry treats that as established. **Open question for the user:** if the production deploy at `plos.cloud101.in` ever serves users outside India, this default needs revisiting. Flag in the implementation PR if user disputes the default.
  - Each `FinanceAccount` carries its own `currency`. The user can hold a CAD account and an INR account simultaneously.
  - Every `FinanceTransaction` denormalises `currency` from its account at insert time and never updates it. If the user later edits the account's currency (which we won't allow in this slice — there's no UI for it), historical transactions retain their original currency.
  - The summary endpoint groups totals **per currency** — there is no implicit FX conversion. Multi-currency totals are an explicit non-goal of this slice.

- **Migration.**
  - **Slot name: `m25_finance_module`.** Confirmed against `plos-app/prisma/migrations/` — existing slots on disk are `20260614181848_m22_nudge_engine/` and `20260619120000_m24_user_ai_provider/`. Next free `m`-slot is `m25` (gap between m22 and m24 is historical and intentional; do not reuse `m23`).
  - **Office PC (where this ADL is written):** does **not** run any Prisma commands. The schema edit and `prisma migrate dev --create-only --name m25_finance_module` are produced by the LocalDB agent on the home PC, then the resulting migration folder is committed and pushed.
  - **Home PC sequence:**
    1. `npm run db:dev:migrate` against `plos_dev` on `localhost:5432`.
    2. `scripts/db/migrate-hosted.ps1 -DryRun` to print the SQL that would run against Neon.
    3. `scripts/db/migrate-hosted.ps1` (without `-DryRun`) to apply against `plos_hosted` on Neon, per ADL #35.
    4. `npm run db:test:setup` to refresh the test DB schema before the next Playwright run.
  - **Hosted-DB carve-out (ADL #35) compliance.** The migration uses no Postgres extensions beyond what Neon supports out of the box (no `pg_cron`, no `pgvector`, no `pg_trgm` — none are needed here). No `LOCALTIMESTAMP`-style server-clock-dependent defaults. `Decimal` and `Date` types are core PostgreSQL and work identically on both engines. Verified to be Neon-safe.

- **API surface (declarative — Backend agent implements):**
  - `GET    /api/finance/accounts` — list; query `?archived=true|false` (default false)
  - `POST   /api/finance/accounts` — create
  - `GET    /api/finance/accounts/[id]` — fetch one
  - `PATCH  /api/finance/accounts/[id]` — update (name, kind, color, archived; `currency` immutable in this slice)
  - `DELETE /api/finance/accounts/[id]` — soft-delete (sets `archived = true`); hard-delete blocked while transactions exist (`onDelete: Restrict` enforces this at the DB layer)
  - `GET    /api/finance/categories` — list; query `?kind=INCOME|EXPENSE`, `?archived=`
  - `POST   /api/finance/categories`
  - `PATCH  /api/finance/categories/[id]`
  - `DELETE /api/finance/categories/[id]` — soft-delete; transactions referencing it have their `categoryId` `SetNull`'d per the relation policy
  - `GET    /api/finance/transactions` — list; query `?from=YYYY-MM-DD`, `?to=YYYY-MM-DD`, `?accountId=`, `?categoryId=`, `?kind=`, `?page=`, `?pageSize=` (default 50, max 200)
  - `POST   /api/finance/transactions`
  - `GET    /api/finance/transactions/[id]`
  - `PATCH  /api/finance/transactions/[id]`
  - `DELETE /api/finance/transactions/[id]`
  - `GET    /api/finance/budgets?month=YYYY-MM` — list active budgets for the month
  - `POST   /api/finance/budgets` — upsert by `(userId, categoryId, monthStart)`
  - `DELETE /api/finance/budgets/[id]`
  - `GET    /api/finance/summary?month=YYYY-MM` — returns `{ month, currency: string[], totalIncome: Record<currency, string>, totalExpense: Record<currency, string>, net: Record<currency, string>, byCategory: Array<{ categoryId, name, kind, currency, total }>, byAccount: Array<{ accountId, name, currency, balance, income, expense }> }`. TRANSFER rows are excluded from `totalIncome` / `totalExpense` / `byCategory` and contribute only to `byAccount.balance` movement.
  - **Every route opens with `const userId = await requireUserId();`** and scopes every Prisma query on `{ userId }`. No exceptions. This is the Phase-1 isolation contract, unchanged.

- **AI intent additions** (additive to the action vocabulary from ADL #26 — no existing action changes shape):
  ```ts
  // src/lib/ai/actions.ts — additions, not replacements
  type LogExpenseAction = {
    type: "log_expense";
    amount: string;              // decimal as string per the Decimal convention
    category?: string;           // case-insensitive name match
    account?: string;            // case-insensitive name match
    note?: string;
    occurredAt?: string;         // ISO date; defaults to now()
  };
  type LogIncomeAction = {
    type: "log_income";
    amount: string;
    category?: string;
    account?: string;
    note?: string;
    occurredAt?: string;
  };
  type SetBudgetAction = {
    type: "set_budget";
    category: string;            // required; budgets without a category are meaningless
    amount: string;
    month?: string;              // YYYY-MM; defaults to current month in user's timezone
  };
  ```
  **Resolution rules (executed server-side in `src/lib/ai/actions.ts` when persisting the action's side-effect):**
  - **Account resolution.** Case-insensitive exact match on `FinanceAccount.name`. If multiple match (shouldn't happen — names should be unique-per-user by convention, but we don't enforce it at the DB level), pick the most-recently-used: `ORDER BY (SELECT MAX(occurredAt) FROM FinanceTransaction WHERE accountId = FinanceAccount.id) DESC NULLS LAST`. If no match, fall back to the user's globally most-recently-used non-archived account. If the user has zero accounts, the action is rejected with a friendly error in the chat `rejections[]` array (per the envelope convention from ADL #25).
  - **Category resolution.** Case-insensitive exact match on `FinanceCategory.name` filtered by the inferred `kind` (`EXPENSE` for `log_expense`, `INCOME` for `log_income`). If no match, the transaction is persisted with `categoryId = null` (uncategorised) — **the action does NOT fail just because the category is unknown.** The chat reply includes a "saved to Uncategorised — you can recategorise from /finance" note.
  - **Currency.** Inherited from the resolved account. Never set by the AI directly.
  - **`occurredAt`.** Parsed with `chrono-node` (already a dep via existing planner code). If unparseable, defaults to `new Date()` at server time.
  - **`set_budget` resolution.** Category match is required — if it doesn't exist, the action creates the category on the fly with `kind = EXPENSE` (budgets are expense-side only in this slice), `color = "#64748b"`, `icon = "circle"`, then upserts the budget. `month` defaults to the first day of the current month in `Asia/Kolkata` (user's timezone — see Open Questions below if this needs to be configurable).
  - Each action returns a `FinanceTransaction.id` or `Budget.id` in the action's `result` so the chat UI can render a "Saved expense → ₹250 Food" chip with a click-through to `/finance/transactions/[id]`.

- **Frontend route.**
  - **`plos-app/src/app/(app)/finance/page.tsx`** — replaces the current "Coming in Phase 3" stub. Server component that gates on the existing `(app)/layout.tsx` session check (no new gating logic).
  - **Components under `plos-app/src/components/finance/`:**
    - `AccountList` — grid of cards, one per non-archived account, showing name, kind icon, current balance (computed client-side from `useFinance()`), currency. Click → drawer to edit / archive.
    - `TransactionTable` — paginated table with month + category + account filters. Columns: date, account, category (colored pill with icon), kind icon, note, amount (right-aligned, sign-coloured: red for EXPENSE, green for INCOME, neutral for TRANSFER). Row click → edit drawer. Empty state with primary CTA "Log your first transaction".
    - `BudgetRings` — one ring per category with an active budget for the selected month; ring fills based on `spent / budget`. Tooltip shows raw numbers. Over-budget rings turn red.
    - `MonthSummary` — header strip showing total income, total expense, net, and a thin sparkline of daily net for the month.
  - **Hook: `plos-app/src/hooks/useFinance.ts`** — React Query wrapper exposing `accounts`, `categories`, `transactions`, `budgets`, `summary` with the standard `data` / `isLoading` / `error` shape. Mutations: `createTransaction`, `updateTransaction`, `deleteTransaction`, `upsertBudget`, etc., each invalidating the relevant query keys (`["finance", "transactions", monthKey]` etc.).
  - No new layout, no new navigation entries beyond what the existing sidebar already shows for `/finance`.

- **Out of scope (explicit non-decisions, all deferred to later Phase 3 sub-slices and tracked here so future agents don't re-litigate):**
  1. **Receipt OCR** (photograph → transaction draft). Deferred to a later slice; would require image upload + an OCR provider; trivial to bolt on once a `receiptUrl` column lands.
  2. **Bank-feed import** (Plaid, Salt Edge, Account Aggregator). Deferred; provider choice depends on user's bank, and Indian AA framework needs separate vetting.
  3. **Multi-currency conversion / FX rates.** Deferred; the per-currency segmentation in `/api/finance/summary` is the workaround for now.
  4. **Recurring transactions** (rent, salary, EMIs). Deferred; would add a `RecurringTransaction` model + a cron job similar to the nudge engine (ADL #22).
  5. **Debt payoff / loan amortisation calculators.** Deferred; `LOAN` is included in `FinanceAccountKind` as a forward-looking placeholder but the slice has no dedicated UI for amortisation.
  6. **Investment portfolio tracking** (positions, prices, returns). Deferred; `INVESTMENT` accounts in this slice are treated as cash-balance accounts.
  7. **Tax categorisation** (HSN codes, GST, ITR-mapping). Deferred; out of personal-product scope until the user explicitly asks.
  8. **CSV import / export.** Deferred; once the manual UI is solid, a CSV importer is a small follow-up.
  9. **Multi-tenant / household sharing of accounts.** Deferred; the model is single-user (one `userId` per row); a future "shared workspace" feature would need a separate `Workspace` model and is not on the roadmap.
  10. **Split transactions** (one purchase across multiple categories). Deferred; would require a `TransactionSplit` child table.

**Consequences.**

- **+4 models** (`FinanceAccount`, `FinanceCategory`, `FinanceTransaction`, `Budget`), **+3 enums** (`FinanceAccountKind`, `FinanceCategoryKind`, `FinanceTransactionKind`), **+1 migration** (`m25_finance_module`), **+5 API route groups** (≈15 individual handlers including `[id]` and `summary`), **+3 AI intents** (`log_expense`, `log_income`, `set_budget`), **+1 page** (`/finance`), **+1 hook** (`useFinance`), **+4 components** (`AccountList`, `TransactionTable`, `BudgetRings`, `MonthSummary`).
- **No changes to existing models or routes.** This is a purely additive slice. `User` gains four back-relations but no field changes.
- **Tenant-isolation rule unchanged.** Every new route uses `requireUserId()`; every new query is scoped on `{ userId }`. No Postgres RLS is added.
- **First use of `Decimal` in PLOS** — the serialisation convention above (string-in-JSON, never float) becomes the PLOS-wide rule for monetary or otherwise precision-sensitive numerics. Future modules must follow it.
- **`onDelete` semantics now include `Restrict`** — first use in the schema. Used to prevent deleting an account or a transfer-target account that still has transactions pointing at it, forcing the user to archive instead. Documented in the model invariants for future agents.
- **AI action vocabulary grows by 3.** No existing action is changed. The new actions follow the same `JSON-envelope side-effect` pattern from ADL #25 / #26 — the chat stream stays plain text; structured actions come from the second-pass intent extractor.
- **Hosted-DB compatibility preserved.** The migration is Neon-safe (no extensions, no engine-specific SQL). ADL #35's carve-out is satisfied.
- **PWA shell unchanged.** No new service-worker assets, no new offline behaviour beyond what `/finance` inherits from the existing app shell (ADL #27).

**Hand-off — LocalDB agent.** The schema changes below should be applied **in this order** to keep the diff reviewable and the migration apply cleanly:

1. Add the three new enums (`FinanceAccountKind`, `FinanceCategoryKind`, `FinanceTransactionKind`) in the existing `// ─── Enums ───` block of `plos-app/prisma/schema.prisma`, alphabetically near the existing `Finance*`-adjacent enums.
2. Add the four new models (`FinanceAccount`, `FinanceCategory`, `FinanceTransaction`, `Budget`) at the end of the schema file, grouped under a new `// ─── Finance ───` section comment.
3. Add the four new back-relations to `model User` (`financeAccounts FinanceAccount[]`, `financeCategories FinanceCategory[]`, `financeTransactions FinanceTransaction[]`, `budgets Budget[]`).
4. Run `npx prisma format` and confirm a clean diff.
5. Run `prisma migrate dev --create-only --name m25_finance_module` on the home PC against `plos_dev`. Review the generated SQL — confirm no `pg_trgm` / `pgvector` / `pg_cron` extensions are referenced, confirm `Decimal(12,2)` becomes `DECIMAL(12,2)`, confirm all FK constraints carry `ON DELETE CASCADE` / `ON DELETE SET NULL` / `ON DELETE RESTRICT` matching the relation directives.
6. Apply via `npm run db:dev:migrate`, then test-DB via `npm run db:test:setup`.
7. Hosted apply: `scripts/db/migrate-hosted.ps1 -DryRun` → review → `scripts/db/migrate-hosted.ps1` for Neon.
8. Commit the migration folder under `plos-app/prisma/migrations/<timestamp>_m25_finance_module/` and push.
9. Hand off to the Backend agent for `src/app/api/finance/**` and to the Frontend agent for `src/components/finance/**` + `src/app/(app)/finance/page.tsx` + `src/hooks/useFinance.ts`. The AI agent picks up the three new intents in `src/lib/ai/actions.ts` + the resolution rules above.

**Resolved decisions** (user-confirmed at planning time, 2026-06-22):

1. **Default currency = `"INR"`.** Confirmed. `@default("INR")` on `FinanceAccount.currency`; account-creation form defaults the dropdown to INR. Multi-currency conversion remains out of scope; per-account currency stays free-form ISO 4217.
2. **Timezone for `set_budget` month resolution = `Asia/Kolkata` (IST).** Confirmed. Server resolves "current month" / "this month" / "June" by computing `startOfMonth(now, { timeZone: "Asia/Kolkata" })`. No client-supplied timezone for v1; revisit only if the user reports drift while travelling.
3. **Cross-currency transfers — rejected.** Confirmed. API returns `400 { error: "Cross-currency transfers are not supported" }` when `fromAccount.currency !== toAccount.currency`. No `exchangeRate` column added; ledger stays single-currency-per-row.
4. **`LOAN` account balance semantics = plain sum, sign-as-shown.** Confirmed. `balance = openingBalance + Σ incoming − Σ outgoing`. The user records loan payments as positive `EXPENSE` rows on the `LOAN` account; no special negative-balance semantics. Document this in the `/finance` empty-state copy when the user creates their first `LOAN` account.

**Status.** Decided. Implementation pending — LocalDB agent next.

---

### ADL #39 — Native mobile app deferred to Phase 3; React Native / Expo path; no agent file yet (2026-06-22)

**Context.** PLOS already has a credible mobile story today: the layout is fully responsive (every module agent enforces this), the mobile shell shipped under ADL #27 Phase A, and the app is installable as a PWA under ADL #27 Phase B (manifest, icons, Add-to-Home-Screen). The orchestrator session of 2026-06-22 asked whether to spin up a dedicated *mobile* agent now. The honest answer: *we don't need one yet, but we do need to lock the path so the question doesn't keep coming back*. Three options were on the table — (A) keep hardening the PWA, (B) wrap the existing Next.js build in Capacitor, (C) build a separate React Native / Expo app. The user chose **C** and explicitly **deferred it to Phase 3**, with the orchestrator dispatching to the (future) mobile agent on demand — same dispatch pattern as the module agents.

**Decision.**

- **No `Agent Mobile RN.agent.md` file is created today.** Creating an agent file before its phase is active violates the "never implement Phase 3 features while Phase 2 is incomplete" guardrail. The agent is *specified* here so Agent Builder can scaffold it in one shot when Phase 3 begins.
- **Path C — React Native + Expo (managed workflow), separate `plos-mobile/` repo-sibling.** Not Capacitor. Not a PWA-only future. Capacitor was tempting (high code reuse) but the user wants real native feel, real native push, and store presence without the long-term ceiling Capacitor imposes on gesture / animation / hardware-integration work. Expo is chosen over bare RN for OTA updates (EAS Update), prebuilt push infra (Expo Notifications), and store-submit tooling (EAS Submit) — all of which save weeks of plumbing for a single-developer project.
- **Phase gate.** Mobile native work is **Phase 3, slice 2** — strictly after **Finance Tracker (ADL #38, Phase 3 slice 1)** ships and after the Phase 2 AI work (personas, intent parser, nudge engine, cloud provider chain — ADL #22/#23/#26/#34) is feature-complete on the web. No mobile commits before then.
- **Dispatch model.** Orchestrator-only. When the user says *"work on the mobile app"*, the orchestrator activates the (then-existing) `Agent Mobile RN.agent.md`, which dispatches downward to Backend (for any mobile-specific API additions), AI (for any mobile-specific prompt shaping), and Architect (for any schema impact — none expected for v1). Module agents (M00–M12) are **not** rewritten for mobile; mobile screens are a parallel UI that consumes the same `/api/*` routes via a typed client.
- **Code-sharing rule.** The mobile app shares **only**: (1) Zod validators under `src/lib/validations/**` (lifted into a shared `@plos/shared` workspace package at Phase 3 kickoff), (2) the typed API contract (auto-generated from Zod or hand-mirrored — decided at kickoff), (3) the persona prompts (`src/lib/ai/personas.ts` → shared). It does **not** share React components, hooks, or Tailwind classes — the RN UI is its own tree.
- **What the mobile app owns natively (and the web does not).** Biometric unlock (Face ID / fingerprint), real push notifications routed through the nudge engine (ADL #22), background daily-brief refresh, share-sheet integration for "save to Ideas" / "save to Tasks", and (stretch) a homescreen widget for today's top priority.
- **Auth contract for mobile.** NextAuth's cookie-session model does not extend cleanly to native apps. When mobile work begins, a new ADL will introduce a **mobile-only token endpoint** (bearer JWT, short-lived access + refresh, server-side issued via the existing email+password verify path) — this is the single biggest backend change the mobile app will force. Flagging it here so it is not forgotten.
- **Hosted backend assumed.** The mobile app talks to `https://plos.cloud101.in` (ADL #37). It never tries to reach a home-PC Ollama daemon. Local-dev mobile testing points at `npm run dev` on the home PC's LAN IP — never at office-PC, never at production.

**Consequences.**

- Zero code change today. One ADL entry + one planning stub (`docs/MOBILE-APP-PLAN.md`).
- Locks the user out of the Capacitor / PWA-only paths for future native work — those are now explicit non-goals.
- Reserves namespace: `plos-mobile/` at the workspace root, `@plos/shared` workspace package name, `Agent Mobile RN.agent.md` agent filename. None created today; reserved by reference.
- Reserves a future ADL slot for the mobile auth token endpoint (likely **ADL #40+** once Phase 3 begins and the contract is finalised).
- The orchestrator greeting and dispatch table do **not** change today — there is no mobile agent to dispatch to yet. They will be updated in the same commit that creates the agent file at Phase 3 kickoff.

**Status.** Deferred. Phase 3 slice 2. Specification frozen. Implementation not started; no agent file created. See [docs/MOBILE-APP-PLAN.md](MOBILE-APP-PLAN.md) for the full plan that Agent Builder will use to scaffold `Agent Mobile RN.agent.md` when Phase 3 slice 2 opens.

> **Update (17 Dec 2026).** Started as release R3 under **ADL #55**, which supersedes this entry's auth contract, `@plos/shared` package, first-slice module list and store/EAS steps. The choice of React Native with Expo and the `plos-mobile/` folder stand.

### ADL #40 — PLOS v2 rebuild: project source-of-truth documents (2026-12-06)

**Context.** The owner approved a rebuild of PLOS into a single AI-powered life system ("one board, one brain") that absorbs the Life-Board PWA and integrates Finance Clarity and the Master Financial Planner. Six documents were written and approved: `PRD.md`, `DESIGN.md`, `ARCHITECTURE.md`, `DATABASE.md`, `API.md`, `AGENTS.md`, plus `docs/IMPLEMENTATION-PLAN.md`.

**Decision.** These root documents are the source of truth. Precedence for rules: PRD → DESIGN → ARCHITECTURE → DATABASE → API → AGENTS. `API.md` is authoritative for endpoint details; `DATABASE.md` for schema details. `.github/agents/*.agent.md` are subordinate. Existing code is not precedent.

**Superseded earlier decisions** (where they conflict with the documents):
- ADL #21, #28, #32, #34 (AI provider chain and per-user selection) → Portkey only, other adapters kept but off (D5).
- ADL #27 (PWA shell without service worker) → minimal service worker for Web Push (D8).
- ADL #33 (planner) → Planning is refactored, tested and rebuilt (D6).
- ADL #36 (`RESET_SECRET` gate, direct reset) → emailed single-use reset tokens (ARCHITECTURE §7.1).
- ADL #38 (Finance Tracker with manual entry, accounts, budgets) → import-first finance (D4; DATABASE §7).
- ADL #39 (Expo mobile app) is kept, as release R3.

**Consequences.** Every architectural change from now on updates the relevant document and gets an ADL entry in the same change.

**Status.** Accepted.

### ADL #41 — Product decisions D1–D14 (2026-12-06)

| ID | Decision |
|---|---|
| D1 | Refactor `C:\PLOS` in place, module by module, with a bug-fix pass and tests for every module |
| D2 | Upgrade the stack first (Node 24, Next.js 16, React 19, Tailwind 4, Prisma 7 stable) |
| D3 | Sign-up closed once the owner account exists |
| D4 | No manual transactions in PLOS; Finance Clarity sync is later work |
| D5 | Portkey is the only active AI provider; other adapters stay in code, switched off |
| D6 | Planning refactored, tested thoroughly and rebuilt in the MVP |
| D7 | Backlog + Builder persona: developer only |
| D8 | Notifications: in-app + email + Web Push |
| D9 | Production domain `life.wishveshujawane.in` |
| D10 | No AI budget cap; usage tracked |
| D11 | Start fresh; no v1 data migrated |
| D12 | AI risk tiers as written in PRD §8.4 |
| D13 | Lab report extraction in R2 |
| D14 | Old Life-Board retired after feature match and verified import |

**Status.** Accepted. Details: `PRD.md` §17–§18.

### ADL #42 — Architecture decisions AD1–AD4 (2026-12-06)

| ID | Decision |
|---|---|
| AD1 | 15-minute scheduler = Supabase `pg_cron` + `pg_net` calling `/api/cron/tick` (secret in Supabase Vault) |
| AD2 | Backups = manual, owner-triggered, age-encrypted `pg_dump` + Storage export through a GitHub Actions workflow |
| AD3 | In-house session authentication replaces NextAuth (hashed opaque tokens, database sessions); must pass ARCHITECTURE §7.5 |
| AD4 | Upload limits: CSV ≤ 4 MB, JSON ≤ 1 MB through the API; images straight to Storage via signed URLs |

**Status.** Accepted. Details: `ARCHITECTURE.md` §18.

### ADL #43 — Working agreements for the rebuild (2026-12-06)

**Decision.**
- **Branching:** all agent work is committed and pushed to `stage`, which was branched from `production-main` (it already held `main` + the module agents + the Finance module). The owner opens pull requests from `stage` into `main` by hand. Agents never push to `main` or `production-main`.
- **Git identity:** only the personal account `wishvesh-ujawane` / `wishvesh.ujawane@gmail.com`, set at repo level. The remote URL names the account. The machine's global (corporate) git config is never used or changed.
- **No Docker:** Docker must not be installed or required. Docker-based scripts and compose files are removed. GitHub Actions service containers are allowed in CI only.
- **Test database (PD3):** no database on the development PC. Database-backed tests run only in CI (GitHub Actions Postgres service).
- **Secrets:** the workspace MCP configuration takes tokens through VS Code password prompts, never stored in files.

**Status.** Accepted. Details: `AGENTS.md` §2–§3.

### ADL #44 — Proposed planning decisions PD1, PD2, PD4 (2026-12-06)

| ID | Proposal | Status |
|---|---|---|
| PD1 | Migrations: `0001_baseline` = current v1 schema squashed + RLS/REVOKE on a fresh database; each module task reshapes its own tables to the v2 design; a final contract migration removes leftover v1 tables | **Proposed: awaiting owner approval** (would update DATABASE §17.1) |
| PD2 | Build order: Do modules + Planning before the Board (the Board reads their data) | **Proposed: awaiting owner approval** (would update PRD §15.1) |
| PD4 | Production during the rebuild | **Resolved by ADL #45:** production unchanged until go-live; `stage` = testing environment with its own database |

**Status.** Proposed. See `docs/IMPLEMENTATION-PLAN.md`.

---

### ADL #45 — Supabase, `main` as production branch, stage environment (2026-12-06)

**Context.** Phase 0 found that the hosted v1 database is Neon (ADL #35) while ARCHITECTURE assumes Supabase, and that Vercel's production branch is `production-main` (ADL #37) while the owner's new flow is `stage` → `main`.

**Decision (owner).**
- **Database provider: Supabase** for v2 (database, Storage, `pg_cron`, Vault), as in ARCHITECTURE.md. ADL #35 (Neon for hosted) is superseded for v2.
- **Production branch: `main`.** The owner switches Vercel's production branch from `production-main` to `main` after fast-forwarding `main` to `production-main`, so production redeploys the same commit (RUNBOOK §2.1). `production-main` is then frozen. ADL #37 is superseded.
- **Production stays as it is during the rebuild:** `plos.cloud101.in` and its current database are not touched until go-live (Phase 14), when v2 moves to a new Supabase production project.
- **Stage is the testing environment:** a stable stage website (Vercel Preview scoped to branch `stage`, optional custom domain) on its own Supabase project `plos-stage` (RUNBOOK §2). Other branch previews get no database variables.

**Consequences.** Resolves PD4. ARCHITECTURE §11.1/§16.2, AGENTS.md §3.2 and IMPLEMENTATION-PLAN (tasks 0.7, 2.4, 14.5, 14.6) updated. "Staging" in the documents means the `stage` environment.

**Status.** Accepted.

---

### ADL #46 — AI brain on Portkey (Phase 10) (2026-12-10)

**Context.** Phase 10 adds AI wording, memory, chat and proposals on top of the rule-based system (PRD §8, D5, ARCHITECTURE §9). Several details weren't fixed by the documents and were decided during the build.

**Decision.**
- **One gateway, fail-closed:** every AI call goes through `server/ai/gateway`. When `AI_PROVIDER` is unset, local runs use the fake provider and hosted runs return `AI_UNAVAILABLE`, so a missing key never reaches a real model by accident. Portkey runs with do-not-track on; the metadata carries only the feature name.
- **One model (owner decision, 9 Dec 2026):** every feature uses `AI_MODEL`; the small/large size sets only time limits and output caps. `AI_MODEL_SMALL`/`AI_MODEL_LARGE` were removed.
- **`aiStatus` from `ai_usage`:** each feature's status is its latest outcome within 24 hours, so the Board and pages need no extra state table.
- **Memory proposals live in `ai_memories`** (status PENDING, 7-day expiry), not `ai_actions`. REJECTED rows are the blocked list. Sensitivity is set by code rules; the model can only raise it.
- **Journal learning is throttled:** the setting must be on, the entry 200+ characters, and each entry is learnt from at most once every 30 minutes.
- **Morning brief stored in `daily_rankings.brief`** (owner decision). The `ranking` job was renamed `morning`.
- **Profile:** a summary the owner wrote is never rewritten by the AI. A rewrite runs only when the section's inputs change (`profile_sections.ai_inputs_hash`). Life events use a new `LIFE_EVENT` action source (Tier 2).
- **Nudge AI bodies contain no numbers:** no digits, money or health values; otherwise the rule-based body stays.
- **Chat streams (SSE) take no Idempotency-Key**; retry replaces the failed reply instead.
- **Deferred (owner decision):** the business and health chat tools move to Phase 11 (11.3, 11.5).

**Consequences.** New `ai_usage` table; `ai_memories` reshaped; `chat_*` slimmed; `daily_rankings.brief` and `profile_sections.ai_inputs_hash` columns added (DATABASE §9). API §7.3, §7.8, §7.15, §7.16, §10.1 and §11, ARCHITECTURE §5.5–§5.6 and §9, DESIGN §14, and IMPLEMENTATION-PLAN were updated. `openai` was added as the OpenAI-compatible client for Portkey.

**Status.** Accepted.

---

### ADL #47 — Reflect, life modules and onboarding (Phase 11) (2026-12-10)

**Context.** Phase 11 adds the weekly review, businesses, health, the domain coaches and the first-run wizard (PRD §7.4, §7.10, §7.11, §7.19). Some details weren't fixed by the documents or conflicted with each other, and were decided by the owner or during the build.

**Decision.**
- **Coach steps are proposals the owner accepts (owner decision, 9 Dec 2026):** `business.step` and `habit.step` are always tier 2, source `COACH` (PRD §8.4 updated). Without the AI, rules on the same data suggest steps (`aiStatus: FALLBACK`).
- **Domain-expert chat personas (owner decision, 9 Dec 2026):** PLOS manager, Business coach, Fitness coach and Finance coach join coach, mentor and tactician (PRD FR-CHT-01). A domain coach always loads its pillar into the chat context, so the Fitness coach always has `get_health_summary`. The same guardrails apply to every persona; persona ids stay plain text (no migration).
- **Weekly review draft in `reviews.ai_draft`** (status, per-pillar summaries); finalising copies scores and status to the pillars, runs the detectors and extracts memories.
- **Health is wellness only:** the coach drops any step about medicines, doses or diagnoses; nudges carry no health values. `HEALTH_METRIC` goals keep their starting value in `current_value`.
- **Onboarding routine (owner decision, 10 Dec 2026):** the profile import never proposes settings (tier 3). Routine times it finds only pre-fill the wizard's Routine step, which the owner saves through `POST /api/onboarding/routine` (new in API §7.19: the step was required but had no endpoint). Saving rebuilds the weekday templates from wake, work and side-project hours and keeps other blocks that don't overlap and fall within waking hours (wake-up to quiet hours; 10 Dec 2026: starter blocks before a later wake-up are dropped).
- **Profile import:** every proposal waits in Approvals, memories included (`proposeMemories(..., { allPending })`); new registry actions `person.create` and `key_date.create`. A new import closes the earlier import's undecided proposals.
- **Life-Board import (owner decision, 10 Dec 2026):** vision photos aren't imported; the wizard removes them before upload and a notice says how many to add again. Items already in PLOS are skipped, so the same backup can be imported twice safely. Past weekly checks become finalised reviews (latest per week).

**Consequences.** New tables `reviews`, `review_pillars`, `businesses`, checklist, KPIs and KPI entries, `medications`, `medication_doses`, `checkups`; `health_logs` reshaped; `business_id` on projects, tasks and finance transactions (DATABASE). New jobs `doses` and `review_draft`. API §7.3, §7.5, §7.6, §7.9–§7.13, §7.15 and §7.19, ARCHITECTURE §5.6 and §9.9, and PRD §8.4, FR-CHT-01 and FR-ONB-02/03 were updated. Sign-up now lands on `/onboarding`.

**Status.** Accepted.

---

### ADL #48 — Notifications, data rights and operations (Phases 12–13) (2026-12-10)

**Context.** Phases 12–13 add reminders by push and email, the scheduler, export/restore/delete, diagnostics, backups and retention (PRD §7.18, FR-NOT, FR-DAT; ARCHITECTURE §5.6–5.7, §14, §16). A few details weren't fixed by the documents and were decided during the build.

**Decision.**
- **Default preferences:** push on and email off for every type, at the PRD times. Email is the fallback whenever push is on but reaches no device (none set up, 404/410, other failure), so reminders arrive before any device is set up.
- **Delivery:** one `notification_logs` row per type, ref, slot and channel, claimed before sending. Email failures that may pass later are retried by later ticks (3 attempts in all) with the log key as Resend's Idempotency-Key; push isn't retried (email covers it). Scheduled types are due for 3 hours from their time and wait for quiet hours to end; medicine reminders ignore quiet hours.
- **Dispatch as a job:** `notify` runs on every tick with a key per 5-minute slot (ticks come every 15 minutes), after the other jobs.
- **Health alerts only once there's a baseline:** "Scheduled jobs aren't running" shows only after ticks that had been running stop for 30 minutes; the backup reminder only while the scheduler runs. Local, test and stage setups without a scheduler show neither.
- **Export scope:** every user table except sign-in secrets and devices (`sessions`, `password_reset_tokens`, `api_tokens`, `push_subscriptions`) and short-lived operational rows (`idempotency_keys`, `job_runs`). A test compares the list with the database. Restore accepts only the same schema version and refuses references to rows outside the file.
- **Backups:** one manual workflow for stage or production; the database dump and the bucket's files go into one age-encrypted tar (`plos-backup-<target>-<date>.tar.gz.age`).
- **Dependency:** `web-push` (already on the ARCHITECTURE §2.4 add list).

**Consequences.** New tables `notification_prefs`, `push_subscriptions`, `notification_logs` (DATABASE §10). New endpoints and fields: API §7.3 (`jobsStopped`, `backupOverdue`), §7.17, §7.18, §7.2, §9. RUNBOOK §2.9, §3 and §4 written. Owner steps before go-live: Resend and VAPID keys on stage, the age key and GitHub secrets, a stage backup and the restore drill.

**Status.** Accepted.

---

### ADL #49 — Future items F1–F6 (2026-12-10)

**Context.** The owner asked to build the IMPLEMENTATION-PLAN future items F1–F6.

**Decision.**
- **F1 AI model from the app:** `users.ai_model` (Portkey slug) overrides `AI_MODEL` for that owner's calls; the gateway reads it per call (one small query). A new slug is saved only after a `model_check` call answers. `AI_MODEL` stays required as the default (owner decision 10 Dec 2026: typed slug, checked by a test call).
- **F2 idle chats:** a daily `chat_archive` job archives unpinned chats unused for 120 days (owner decision); archived chats are listed and restorable in Chat. Nothing is deleted, so PRD §12 is unchanged.
- **F3–F5 Plan your day:** new tasks start unticked; an optional minutes field on add (duration only, owner decision); skeletons while the day loads and tasks are placed.
- **F6 loading states:** every server-waiting action shows a button loading state or a skeleton (audit across pages).

**Consequences.** Migration `202612101500_user_ai_model`; export schema version follows it. API §7.2 (`/api/ai/model`), §7.15 (`?archived=true`), §11; ARCHITECTURE §5.6, §9; DATABASE `users`; DESIGN §14.4b, §14.13; RUNBOOK §7.

**Status.** Accepted.

---

### ADL #50 — Ideas F7–F10: criteria, evidence, lessons, System health (2026-12-09)

**Context.** The owner scheduled the four `Ideas.md` items (from comparing PLOS with LifeOS) as F7–F10 and chose the build order F10, F8, F7, F9.

**Decision.**
- **F10 System health:** Settings → Diagnostics becomes System health. A pure function (`server/jobs/health.ts`) marks each check OK, WARN or OFF from facts the diagnostics service gathers through each owning module's service (imports, AI usage, email, approvals, memory). OFF means "not set up", never a failure. Thresholds reuse the nudge constants (7-day import, 30-day planner snapshot, 30-minute tick, 35-day backup).
- **F8 Why am I seeing this?:** each ranked item stores `why`, plain-words lines built from the same factor values as the score (`server/ranking/why.ts`), never from the AI. Rankings stored earlier read with an empty list until recomputed.
- **F7 Goal criteria:** new table `goal_criteria` replaces `goals.milestones` (owner decision: milestones migrate as open criteria). Expand → contract: the column stays, unwritten, until the Phase 14 contract migration. A `goal_criteria_met` nudge suggests marking the goal done. Business stages already had checklists, so they're unchanged.
- **F9 Lessons from reviews:** a separate `review_lessons` call after finalising proposes up to 3 lessons as REVIEW-sourced memories that always wait in Approvals (owner decision), reusing the memory pipeline (`proposeMemories` with `allPending`). Approved lessons are an explicit context section for `review_draft` and `ranking_wording`; chat gets them through normal retrieval. No new memory kind or source type.

**Consequences.** Migration `202612101600_goal_criteria`; export schema version follows it. PRD FR-OPS-01, FR-GOL-03, FR-AIM-06, §8.3, §8.6; API §7.2 (`checks`), §7.6 (criteria endpoints), `RankedItem.why`; DATABASE §6.15, §6.15a, §12; DESIGN §8.6, §8.24, §14.3, §14.13; ARCHITECTURE §9.2, §9.6, §14; RUNBOOK §4.

**Status.** Accepted.

---

### ADL #51 — Mockup redesign, dark by default, always-on motion (2026-12-09)

**Context.** The owner shared mockups (Board, Planning, Settings, Notifications template, Memory, Chat, About me) and asked for a more attractive, animated app without changing what it does. Two bugs prompted it: the top loader stopped half-way and button spinners froze mid-turn. Both came from honouring the system's reduced-motion setting (the owner's Windows has animations off), which cut every animation to a single 0.01 ms frame.

**Decision.**
- **Motion is always on** (owner decision): the reduced-motion override and the `motion-safe:` gates are removed. The top loader is rebuilt as a bar that sweeps the full width and fades out. New motion: page, card and row entrances; count-ups; growing progress fills; a ticking pop with a small confetti burst; a full burst when the One Thing or a goal is done; live dots and the radar on hero cards. Confetti and count-ups are small local helpers (`components/ui/confetti.ts`, `lib/use-count-up.ts`), not packages.
- **Look:** the mockups' green-black palette becomes the dark theme, with a matching light theme. **Dark is the default**: SYSTEM and DARK show dark; only LIGHT opts out. Radii grow (8/10/16 px), and page titles use the new `page`/`hero` sizes.
- **Shared pieces:** `PageHeader`, `SettingsGroup`/`SettingsRow`, `Card variant="hero"`, `Radar`, `BrandMark`. Every page takes the header style; Board, Planning, Settings, Memory and Chat follow their mockups.
- **Function kept:** every control, label and region name stays. Where the mockup would remove a feature (Planning's proportional, draggable timeline) or add one (chat search, "pick up where you left off", clickable prompt cards, About me "On this page"), the current behaviour stays.
- **Tests:** axe checks wait for entrance animations to finish (`e2e/support/settle.ts`). Settings links are now named by their titles, so three specs use the new names.

**Consequences.** DESIGN §1, §2, §3.1, §4.2, §6.2, §7.4a, §8.17, §8.28, §8.29, §11.2, §13, §14.1, §14.4a, §14.12, §14.13 and DD1 are updated. No API, schema or behaviour change.

**Status.** Accepted.

---

### ADL #52 — Success-criteria tracking (Phase 14.8) (2026-12-11)

**Context.** Production is live on `life.wishveshujawane.in`, so the PRD §16 8-week evaluation has started. Most metrics can be read from existing tables, but three facts were never kept: whether the home page was opened on a day, which tasks the Board suggested (rankings are overwritten when tasks change and kept 30 days), and whether a memory was decided as a proposal.

**Decision.**
- **Where (owner):** a new page, Settings → Success metrics (`GET /api/metrics`), not a System health section.
- **Window (owner):** the 8 weeks (56 days) from the IST day the production account was created. Day counts use 7-day weeks from that day; reviews and business KPIs use the calendar weeks whose Sunday is in the window. Only finished weeks are judged.
- **Board opens (owner):** recorded on `daily_entries.board_opened_at` (accurate) rather than inferred from "Plan your day". The Board also adds the tasks it shows to `daily_entries.suggested_task_ids`. Both are written after the response, only when something is new, and without touching `updated_at`.
- **Memory decisions:** `ai_memories.decided_at` is set when a PENDING proposal is approved or rejected; "Never remember this" on an ACTIVE memory isn't a decision.
- **Pure rules** (`server/metrics/rules.ts`) turn the facts into one row per metric, as with System health. Speed, privacy and regressions are listed as measured outside the app.

**Consequences.** Migration `202612111700_success_metrics` (additive, nullable); export schema version follows it. The three new facts count from this deploy on. PRD §16; API §7.2; DATABASE §6.13, §9.3; DESIGN §14.13; IMPLEMENTATION-PLAN 14.8.

**Status.** Accepted.

---

### ADL #53 — Phase 14 wrap-up: contract migration, accessibility sweep, light accent (2026-12-11)

**Context.** After go-live, the owner asked to close the remaining Phase 14 items before starting the Autopilot ideas.

**Decision.**
- **Contract (14.1):** one migration, `202612112000_contract`, drops `goals.milestones` (F7) and `users.ai_provider` (D5), and reshapes the developer backlog (D7) from the v1 `BacklogItem` table to `backlog_items` by renaming, so its rows survive. The backlog joins the data export. Because the previous build's Prisma client still selects the dropped columns, contract migrations are approved only after the new build is live (RUNBOOK §6).
- **Accessibility (14.2):** a permanent E2E sweep (`e2e/q2-a11y-sweep.spec.ts`) checks every page in both themes for serious or critical axe findings, on top of the per-journey checks. The light `--accent` moves from `#1B7A5A` to `#166B4C`: small accent text on `accent-soft` hero cards was 4.53:1 without the decorative glow and 4.0:1 with it. The Chat landing gets a screen-reader-only h1.
- **Speed (14.4) and domain (14.7):** recorded from the owner (faster after the Mumbai move; old domain disconnected, not redirected).

**Consequences.** DATABASE §5.1, §6.15, §10.5, §17.1; DESIGN §2 token table; RUNBOOK §5.6, §6; IMPLEMENTATION-PLAN Phase 14 notes. Export schema version follows the contract migration.

**Status.** Accepted.

---

### ADL #54 — Autopilot R2a: goal planner, routine designer, habits for every pillar (2026-12-11)

**Context.** The owner wants PLOS to create goals, routines and daily tasks and drive the day (`Ideas.md`, "PLOS Autopilot"). R2a builds the plan: ideas #5–#7.

**Decision (owner, 11 Dec 2026).**
- **Everything is proposed, nothing is imposed:** every plan item is its own tier-2 approval, so the owner can accept some and reject the rest with the existing Approvals select mode. New sources `GOAL_PLAN` (source id = the goal) and `ROUTINE`; any action from them is tier 2.
- **Goal planner:** on demand ("Plan this goal") and automatically after an approved AI-proposed `goal.create`. Contents: criteria, repeating tasks (reuse `task.create` with `goalId`/`repeatRule`/`estimateMin` rather than a new weekly-target table), habits, dated milestones. Pure rules (`plan-rules.ts`) dedupe against what the goal has and keep dates sensible. Without AI: one weekly check-in task.
- **Routine designer:** the routine becomes the one setting the AI may propose changes to (PRD §8.4 exception). Only add or move, never delete (deleting stays tier 3). Changes are checked against the routine and each other when proposed, and again inside the approval transaction. Without AI: timed habits without a block get one.
- **Habits:** optional days of the week and time of day (both filters apply with work modes); `habit.create` for any pillar, also from chat.

**Consequences.** Migration `202612112100_autopilot_r2a` (export schema version follows). PRD FR-GOL-04, FR-HAB-02, FR-PLN-11, §8.4; API §7.6, §7.8, §11; DATABASE §3, §6.10; DESIGN §14 (goals, approvals, habit form, routine); ARCHITECTURE §9.5. Later releases build on the habit time and goal plans: the morning plan (#8), live "Now" prompts (#9), auto re-plan (#10).

**Status.** Accepted.

---

### ADL #55 — Android app: native, local-first, R3 starts now (2026-12-17)

**Context.** On the phone PLOS was the installed PWA, which works only while the hosted site can be reached. The owner asked for a real mobile app that doesn't depend on that. ADL #39 had already chosen React Native with Expo and reserved `plos-mobile/`, but it predates the v2 rebuild: it assumed NextAuth, JWTs, a `@plos/shared` workspace package, a small first slice and store releases.

**Decision (owner, 17 Dec 2026; PRD D15).**
- **R3 is built now, ahead of R2,** as a native **Android-only** app in `plos-mobile/` (Expo, TypeScript). The web app and the PWA stay unchanged.
- **Local-first by saved copy and waiting changes.** Screens read from an encrypted copy of server answers on the phone; changes apply at once, wait in a queue and are sent when online. The server stays the single source of truth. A full on-phone replica database with its own rules was rejected: it needs delete tracking on about 45 tables, a sync protocol and the rules on both sides.
- **Scope:** every MVP screen except the developer-only Backlog, plus reminders, in-app updates, app lock, share into PLOS and a widget. AI, imports and scheduled jobs stay on the server and need a connection.
- **Bearer sessions on the existing API.** ARCHITECTURE §17 had the app using `/api/ext/v1`. Mirroring about 160 route files there would duplicate every handler, so only sign-in, sign-out and the update endpoints live under `/api/ext/v1`. `auth: "session"` routes accept a web cookie session or a mobile bearer session; `sessions.kind` binds each token to one transport, and a request with both is refused. The origin check stays for cookies only. Access tokens and the cron secret keep their strict separation.
- **Version gate.** The internal API is unversioned and an installed APK can be older than the server. The app sends `X-PLOS-Client`; the server keeps a minimum version as a code constant and answers `426 UPGRADE_REQUIRED` below it. API changes stay expand → contract.
- **`Idempotency-Key` on every change** on session routes (it was creates only), so a waiting change can be re-sent safely.
- **Code sharing by import, not by package.** `plos-mobile` imports validators, pure rules and type-only response shapes straight from `plos-app/src`, behind an ESLint allow-list. No npm workspace and no root `package.json`, so the web app's install and Vercel build don't change. This replaces ADL #39's `@plos/shared` package.
- **Notifications.** Timed types are scheduled on the phone with the shared timing rules, so they arrive offline. "Approvals waiting" and the test are sent from the server through Firebase Cloud Messaging, called with `fetch` and Node `crypto` (no Firebase SDK).
- **Build and install.** The office PC has no Android SDK. A new workflow builds a signed APK in GitHub Actions and publishes it as a GitHub release. No Play Store, no Expo account services (EAS Build, EAS Update, Expo push).
- **In-app updates through the API.** The repository is private, so the app can't read its releases. `server/app-updates` reads them with a read-only token and hands the app a short-lived signed download link; the app checks the file's SHA-256 and passes it to Android's installer.
- **Stage first.** The app points at the stage environment; a production build is added only on the owner's instruction.

**Consequences.**
- New external services: Firebase Cloud Messaging and GitHub Releases (read). New optional server variables: `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL`, `FCM_PRIVATE_KEY`, `GITHUB_RELEASES_TOKEN`. New GitHub Actions secrets for signing and `google-services.json`.
- Schema: `sessions.kind`, `push_subscriptions.kind` with nullable keys (additive migrations, shipped with their code).
- New error codes `UPGRADE_REQUIRED` and `UPDATE_UNAVAILABLE`.
- `plos-mobile` dependencies are listed in ARCHITECTURE §19.2 and approved with this decision. `plos-app` gains none. **Added 18 Dec 2026 (owner approval):** `expo-crypto`, for random ids and the update's SHA-256, which React Native doesn't provide.
- Files that `plos-mobile` imports from `plos-app/src` must stay free of server-only, Next.js and browser-only code; CI type-checks and bundles the app whenever they change.
- Documents: PRD §7.22, §9, §10, §13, §15, D15; ARCHITECTURE §1, §4, §5.7, §7, §8, §10, §11, §13, §15, §16.1, §17, §19; DATABASE §3, §5.2, §10.2, §11.2, §15.1, §20; API §1, §2, §3.6, §5, §7.17, §8.4, §10.6, §10.7, §11, §12, §13.3, §14; DESIGN §10.3, §16, §17; AGENTS §2, §3.3, §6, §8, §11, §14; RUNBOOK §8; `docs/MOBILE-APP-PLAN.md` rewritten as the R3 build plan.
- Supersedes the parts of ADL #39 that conflict: auth contract, `@plos/shared`, first-slice module list, store submission, EAS. ADL #39's choice of React Native with Expo and the `plos-mobile/` folder stand.

**Status.** Accepted.

---

### ADL #56 — Android app: shared Settings text, share-intent and widget packages (2026-12-18)

**Context.** Building M5 and M7 of `docs/MOBILE-APP-PLAN.md` hit three things ADL #55 left open. The web's plain-words text for System health and Success metrics lives in two pure files under `features/`, outside the §19.3 allow-list, and copying them is forbidden. ARCHITECTURE §19.2 named only "a share-intent module" for FR-MOB-11. `expo-widgets` (FR-MOB-12) builds Android widgets only from `@expo/ui`'s Jetpack Compose components, a package §19.2 didn't list.

**Decision (owner, 18 Dec 2026).**
- `features/data/health-text.ts` and `features/metrics/metrics-text.ts` join the §19.3 allow-list as values. They import only `lib/dates` and type-only response shapes, so the phone shows the same labels, fix hints and targets as the web.
- The share-intent module is **expo-share-intent** (community package, config plugin, no Kotlin of our own).
- The widget uses **expo-widgets** with **@expo/ui**, still TypeScript only.

**Consequences.**
- ARCHITECTURE §19.2 and §19.3 updated; `plos-mobile/eslint.config.mjs` allows the two files; `mobile.yml` re-checks the app when they change.
- A web change to either file must stay free of server-only, Next.js and browser-only code.
- Requirement ids: FR-MOB-11, FR-MOB-12, PRD §16 (Success metrics), IMPLEMENTATION-PLAN F10 (System health).

**Status.** Accepted.

---

### ADL #57 — PLOS moves to its own Vercel account (2026-12-20)

**Context.** Production (`life.wishveshujawane.in`) and stage (`plos-stage.vercel.app`) run in one Vercel Hobby team that is shared with another project. On 11 Dec 2026 that project's 2-minute job, together with PLOS's tick, used up the team's monthly CPU allowance. Vercel paused the team, so both PLOS websites answered 402 (ARCHITECTURE §16.4, RUNBOOK §9.1).

**Decision (owner, 20 Dec 2026).**
- Production and stage move to a **new Vercel account on the Hobby plan**, connected to GitHub `wishvesh-ujawane`, with the same root directory (`plos-app`), branches (`main`, `stage`), region (`bom1`) and settings.
- Production keeps `life.wishveshujawane.in`, so the scheduler, backups, planner and devices need no change.
- Stage takes a new `*.vercel.app` address in the new account, not a custom domain.
- A brief production outage while the domain moves is accepted.

**Consequences.**
- RUNBOOK §10 holds the owner's steps.
- No code, schema or API changes.
- Every Vercel setting keeps its value, so sessions, the planner token, the scheduler and push keep working.
- The stage address changes once. GitHub `STAGE_APP_URL` and `MOBILE_API_URL_STAGE` are updated, a new APK is installed by hand, and stage devices are set up again for push.
- Other projects stay out of the new account, so they can't pause PLOS again.
- Requirement ids: AD1 (scheduler), ADL #45 (branches and environments), PRD D9 (production domain).

**Status.** Done 20 Dec 2026 (owner).
- Both websites run on the new account and pass the smoke check (9/9, functions in `bom1`).
- Stage is now `https://plosapp-stage.vercel.app`.
- Lesson: on Hobby, Vercel builds a push only if the commit's GitHub author is linked to the Vercel account, so the GitHub link had to move to the new account first (RUNBOOK §10.2).
- New Vercel projects turn on Vercel Authentication for previews by default; it had to be switched off for stage (§10.4).
- 21 Dec 2026: the GitHub variables point at the new stage address, and the phone app was rebuilt for it and installed by hand (RUNBOOK §10.5).

---

### ADL #58 — Enhancement V2: trust fixes first, one push per phase (2026-12-22)

**Context.** The owner's V2 blueprint was compared with the code. The audit found data-loss bugs (the journal on production), a backup that could silently contain stage, and most of the second brain missing. Findings, decisions and phases are in `docs/plos_enhancement_V2.md`.

**Decision (owner, 22 Dec 2026).**
- **Phase 0 fixes trust before any feature.** One additive migration, `202612221930_trust_fixes`.
- **Autosaved documents:** a save that names no version may fill empty fields but never replace text. Clients send only changed fields and move to a newer version only together with its text. The journal combines both texts in a conflict.
- **Idempotency keys are claimed before the change runs** and kept 7 days. A second copy sent meanwhile gets `429`.
- **An AI change to an approved memory waits for the owner**; the old text is kept as `SUPERSEDED`.
- **Refunds are subtracted** from their category's spending.
- **Backups stay manual (AD2);** a daily job adds a reminder task when the last one is over a week old.
- **8 stored pillars, 6 display groups** (`lib/pillar-groups.ts`). No data change.
- **The Chief of Staff (`manager`) is the default chat persona;** Career Coach and Family Assistant are added. All personas share one memory, one set of tools and the approvals.
- **AI stays on the current gateway;** another provider is a configuration change plus an adapter.
- **One push per phase. An APK only on request** (`[apk]` in the commit message, or run by hand): one after Phase 0, the next after Phase 6.

**Consequences.**
- An app version older than this one may get a `409` where a blind save used to pass; it shows as a Sync issue with "Keep mine", so nothing is lost. `MIN_ANDROID_VERSION_CODE` doesn't change.
- Later phases add Google, health, social and voice services; each gets its own entry when it's built.
- Requirement ids: FR-JRN-01..02, FR-MOB-03..05, FR-MOB-12, FR-AIM-04, FR-APR-02, FR-FIN-01, FR-OPS-02, D16.

**Status.** Accepted.

---

### ADL #59 — Phase 1: version checks on edit forms, two panes, one more shared file (2026-12-22)

**Context.** Phase 1 of `docs/plos_enhancement_V2.md` (approved by the owner on 22 Dec 2026) closes the last "last save wins" gap and makes PLOS work well on tablets.

**Decision.** The scope is the owner's. The choices below were made while building it:
- **Edit forms name their version.** `expectedUpdatedAt` is optional on the edit endpoints (API §3.5) and is checked inside the `UPDATE`. Leaving it out keeps the old behaviour, so installed apps and quick actions aren't affected. No migration.
- **A stale edit is merged by field.** Fields changed only here are sent once more on the new version; a field changed on both sides is asked about. The phone's queue follows the same rule (§19.5) and keeps the starting values in a new column of its local database.
- **List and detail** share one component on the web (`components/layout/SplitView`). The open item is in the URL, and one mounted form moves between the pane and the phone sheet, so resizing keeps typed text.
- **Money, health and people proposals are never approved from the Board** without opening them (FR-APR-03).
- **`features/approvals/proposal-facts.ts` joins the §19.3 allow-list** as values, so the phone shows what a proposal sets in the same words. Not decided by the owner; to be confirmed in the Phase 1 report.
- **Landscape needs no new package on Android 16:** it ignores the portrait lock on screens of 600 dp or more. Older tablets stay in portrait.

**Consequences.**
- The server must be live before an app that sends versions; the next APK comes after Phase 6.
- `mobile.yml` also runs when `proposal-facts.ts` changes.
- Requirement ids: FR-APR-03, FR-BRD, FR-MOB-03..05.

**Status.** Accepted.

---

### ADL #60 — Phase 2 starts with text search over existing records (2026-12-30)

**Context.** V2 Phase 2 asks for one search across everything saved, text search first.

**Decision.**
- `server/search` reads the owner's records directly, in one read-only service, instead of asking each module for its own search.
- Matching is Prisma case-insensitive `contains`; no migration, index or new package (DATABASE §12). Full-text indexes come when a measured query needs them.
- The web shows results in the command palette (DESIGN §7.4).

**Consequences.**
- Finance, learning, habits, health, reviews, profile and chat are not searched yet.
- The Android app is unchanged.
- Requirement ids: D16.

**Status.** Accepted (owner, 2 Jan 2027).

---

### ADL #61 — Brain dumps are long inbox items (2026-12-30)

**Context.** V2 §9.1 asks for pasting up to 100,000 characters, keeping the original word for word.

**Decision.**
- A brain dump is an `inbox_items` row; the `text` column already holds it, so there is no migration.
- Lists and write responses carry a 500-character preview; `GET /api/inbox/:id` carries the whole text (Vercel limits a response to 4.5 MB).
- Items over 500 characters can't be converted to one task or project, which would cut and hide the original.

**Consequences.**
- The installed Android app still captures up to 500 characters and shows a long note's preview.
- AI splitting is a later change.
- Requirement ids: FR-INB-01, FR-INB-02.

**Status.** Accepted (owner, 2 Jan 2027).

---

### ADL #62 — Sorting a note reuses Approvals (2026-12-30)

**Context.** V2 §9.1: the AI splits a dump into items the owner accepts or changes.

**Decision.**
- Suggestions are ordinary proposals (`ai_actions`, and pending memories), with the new source `INBOX`; all are tier 2.
- One migration adds the enum value. AI feature: `inbox_sort` (large model).
- "Accept all" uses the existing bulk endpoint; single edits happen in Approvals.

**Consequences.**
- Notes and decisions aren't suggested: those records don't exist yet (Phase 3). Links between suggestions aren't made either.
- The note's text goes to the AI provider when the owner presses the button.
- Requirement ids: D16, FR-APR-01.

**Status.** Accepted (owner, 2 Jan 2027).

---

### ADL #63 — Note files are read in the browser (2026-12-30)

**Context.** V2 §9.1 "Import once". Exports can be larger than a Vercel request may be.

**Decision.**
- `lib/notes-import` (pure) reads the files in the browser; only the texts are sent, in batches.
- Any other valid JSON file is one note. Notes are shown by format (DESIGN §8.31) with a small local Markdown reader, no new package.
- Notes are ordinary inbox items in `PARKED`; an identical text is skipped. No migration, no new package.

**Consequences.**
- Zip files must be unpacked first. Source dates and attachments aren't kept.
- A text over 100,000 characters becomes several items, cut at line ends.
- Requirement ids: D16, FR-INB-01.

**Status.** Accepted (owner, 2 Jan 2027).

---

### ADL #64 — Speaking a capture uses the browser's speech-to-text (2026-12-30)
- **Status:** Accepted (owner chose voice capture next, 30 Dec 2026). The owner tested it on the web on 2 Jan 2027: it works.
- **Context:** V2 §9.1 and §10.1 step 1 (Listen), Phase 2, web.
- **Decision:** the Web Speech API, `en-IN`, on the capture boxes. No new package, endpoint, table or AI cost. `Permissions-Policy` allows the microphone to PLOS's own pages only.
- **Consequences:** the browser's maker may receive the audio, so PLOS asks before the first use and stores only the text. Browsers without it show no button (the phone keyboard's dictation still works). The Android app's voice stays in Phase 6.


### ADL #65 — Voice mode in chat uses the browser's own voices (2026-12-30)
- **Status:** Accepted (owner request, 30 Dec 2026). Brings the web part of V2 §10.1 step 2 (Speak) forward from Phase 6.
- **Decision:** Web Speech API for listening (ADL #64) and speech synthesis for reading replies, preferring an on-device voice. It takes turns: the microphone is off while PLOS speaks. No new package, endpoint or AI cost.
- **Consequences:** where a browser has only online voices, reply text goes to that voice's maker. One voice for every persona for now; per-persona voices stay in Phase 6, real-time conversation with interruptions in Phase 8.


### ADL #66 — Goals stay out of "Do now"; sleep is asked in the morning (2026-12-30)
- **Status:** Accepted (owner's reports U-04 and U-06 of 23 Dec 2026).
- **Context:** off-track goals and reminders about goals ranked into "Do now" (FR-BRD-04), where nothing can be done with them. The evening check-in asked about last night's sleep.
- **Decision:** ranking keeps every candidate, but "Do now" skips goal items; they can show under "Today". Sleep is entered in Plan your day and left out of the check-in form. A sleep value alone doesn't count as a check-in, so the evening reminder is still sent.
- **Consequences:** "Do now" can be empty while goals are off track. The Android app still asks sleep in its check-in until it gets its own change. PRD J4 and FR-HLT-01 were changed to match on 2 Jan 2027, with the owner's approval.

### ADL #67 — Manual goals can count down (2026-12-31)
- **Status:** Accepted (owner, after asking how a weight-loss goal updates).
- **Context:** a manual goal measured only `current / target`, so "80 kg now, target 70" showed 100% (FR-GOL-01).
- **Decision:** an optional `goals.start_value` for manual goals. A target below it measures `(start − current) / (start − target)`, the rule health goals already use. Without it, nothing changes.
- **Consequences:** an additive column. Existing goals need the starting value filled in to count down. The Android app shows the server's progress and can't set the starting value yet.

### ADL #68 — The Library is one `notes` table (2026-12-31)
- **Status:** Accepted (owner started V2 Phase 3 with the Library).
- **Context:** V2 §9 asks for notes, resources and decisions that can be found again.
- **Decision:** one `notes` table with a kind; decision fields are nullable columns. Search is the existing Postgres text match. Each row has `use_with_ai`; no AI feature reads the Library yet, and any that does must skip rows where it is false.
- **Consequences:** an additive table, and `inbox_items.converted_type` also allows `note`. Exports include it. Links between items, attachments, review reminders and the Android app are not part of this step.

### ADL #69 — After the Replit work: order of work, files, next APK (2027-01-02)
- **Status:** Accepted (owner, 2 Jan 2027).
- **Context:** between 23 and 31 Dec 2026 Replit Agent built most of Phase 2 for the web, the first step of Phase 3 and the web part of voice. A review of those 12 commits (`docs/plos_enhancement_V2.md` §19) found them sound, with four problems to fix and documents that had fallen behind.
- **Decision:**
  - ADL #60 to #63 are accepted, and sleep is asked in the morning everywhere.
  - Order: fix and align (release A), finish Phase 2 (B), finish Phase 3 (C), then Phases 4 to 8 as planned. `stage` is merged into production after A, not before.
  - Photos and PDFs go to PLOS's own private Storage bucket, with size limits. Large documents move to Google Drive in Phase 5.
  - The next APK comes after release B, because that is when the phone gets Phase 2. This replaces "none until Phase 6".
  - One tool works on `stage` at a time. Replit has stopped; its two leftovers (`plos-app/scripts/post-merge.sh`, `allowedDevOrigins` in `next.config.mjs`) are to be removed by story A-07 (the agent's proposal, unless the owner objects).
  - The work is written as user stories in `docs/USER-STORIES-V2.md`.
- **Consequences:** the phone keeps its 500-character capture and evening sleep question until stories A-05 and B-07 are built and the APK after B is installed.

### ADL #70 — Photos and PDFs are attachments in private Storage (2027-01-02)
- **Status:** Accepted (stories B-01 and B-02; owner decision 15 and ADL #69).
- **Context:** important papers and pictures should be kept with the Inbox or Library item they belong to (FR-ATT-01..04, V2 §9 "Files"). Only vision pictures were stored before.
- **Decision:**
  - One `attachments` table with exactly one parent, an Inbox item or a Library item (CHECK). The bytes go straight from the browser to the private bucket, `<userId>/files/<uuid>`, through a signed upload URL; the server checks the owner, the first bytes and the stored size before it keeps a row.
  - Limits: a picture 5 MB, a PDF 10 MB, 10 files per item, 500 MB per owner (O-3), checked under a lock on the owner's `users` row.
  - "To Library" moves the rows to the note in the same transaction. An item with files can't become a task or project, which couldn't show them.
  - Deleting a row, item or account removes the files; the daily upkeep removes files older than 24 hours without a row (never attached, or a failed removal).
  - The export lists the files; a restore keeps a row only when its path is in the owner's own folder.
- **Consequences:** the backup copies the bucket, so backups grow. Without Storage settings attaching answers `STORAGE_FAILED` and the web shows no **Add file**. Large documents move to Google Drive in Phase 5.

### ADL #71 — One `links` table for related items (2027-01-02)
- **Status:** Accepted (story C-02).
- **Context:** V2 §1 says everything is connected. Any two of tasks, projects, goals, people, businesses, Library items, journal days and Inbox items must be linkable (FR-LNK-01..03).
- **Decision:**
  - One `links` table of `(from_type, from_id, to_type, to_id)` per owner, instead of a join table for each pair of kinds.
  - A pair is stored in one order (type, then id), enforced by a CHECK, so a unique key stops a duplicate from either side without check-then-insert.
  - The ends have **no foreign keys**: they point at different tables and a journal day has no row. Both ends are looked up with the owner before writing, every delete of a linkable record calls `removeLinks` in the same transaction, and a restore leaves out links whose record isn't in the file.
  - Relations already stored (a task's project, goal and person; what an Inbox item became) are read when asked, never copied.
  - `server/links/registry.ts` holds one entry per kind; search and related items share how a record is titled, opened and marked (`server/search/hits.ts`).
- **Consequences:** an additive table, included in exports. A new linkable kind needs a registry entry, its derived relations if any, both CHECKs and `removeLinks` in its delete paths. A missed delete path would leave a hidden row, not a broken screen.

### ADL #72 — Text in files: PDFs read on the server with unpdf, pictures by the AI only when asked (2027-01-02)
- **Status:** Accepted (story B-04; owner approvals O-1 and O-2 of 2 Jan 2027).
- **Context:** "anything saved can be found" must hold for papers too (FR-SRC-02). Nothing in Node or PLOS reads a PDF, and only the AI can read a photo.
- **Decision:**
  - **PDFs:** `unpdf` 3.1.1 (MIT, no dependencies, maintained by unjs; a serverless build of pdf.js, about 2.5 MB, no native code). It runs in `after()` once a file is attached: at most 50 pages, 200,000 characters and about 30 s, one page at a time. This pdf.js never evaluates code from a file, and given the bytes it fetches nothing. It is listed in `serverExternalPackages` so the bundler leaves it alone. The daily upkeep reads what was lost; a started read is counted, so after 3 a file is `FAILED`.
  - **Pictures:** only on **Read the text**, never by itself and never for an item with "Don't use with AI". The server sends the bytes (never a link) through the gateway; JSON output; nothing of it is logged.
  - The text is kept in `attachments.text` (search, export, restore), corrected by the owner at will (`text_source` then null).
  - It is untrusted data: chat sees only short excerpts of a Library item's files it may read.
- **Consequences:** reading pictures needs a model that can see them (`AI_MODEL` or the one chosen in Settings). Scanned PDFs have no text; a PDF without Unicode maps (some older Asian-script ones) may read badly. Very large or hostile PDFs are limited by the function's memory and time, which is why a file isn't tried more than 3 times. The Android app doesn't show the text yet.

### ADL #73 — Deleted means deleted (2027-01-02)
- **Status:** Accepted (story C-07).
- **Context:** Deleting a record removed its row, but copies of its words stayed: in waiting and decided AI actions, a decision's review reminder and the stored day lists, the Inbox item kept behind "To Library", and a deleted memory could be proposed again from the text it came from.
- **Decision:**
  - A delete removes or empties every copy PLOS made, in the same transaction (ARCHITECTURE §13). AI action rows stay as the log, without their words.
  - The Inbox item filed into a note is deleted with the note.
  - A deleted memory leaves only `(source, SHA-256 of the normalised words)` in `forgotten_memories` (DATABASE §9.3a), checked before a proposal from that source. No existing table could hold this without either keeping the words or expiring.
  - Chat replies that quoted the item stay (O-6).
- **Consequences:** an additive table, included in exports. A hash only catches the same words, so a different wording can be proposed again, and in chat the source is one message: "Never remember this" is the way to block a thing everywhere. AI-written prose that may paraphrase a memory (profile summaries, review drafts) is not rewritten by the delete. A new place that copies these words needs its own clean-up and an entry in `tests/integration/deletion.test.ts`.

### ADL #74 — The phone's Library shares the web's form rules (2027-01-02)
- **Status:** Accepted (story C-06); to be confirmed in the release C report.
- **Context:** "To Library" on the phone must fill the form by the same rule as the web (a saved link becomes a resource, long text is kept word for word). The rule lives in `features/library/note-form.ts`, which imports only pure code (`lib/links`, `lib/note-format`, `lib/notes`) and one type.
- **Decision:** `features/library/note-form.ts`, `lib/notes`, `lib/note-format` and `lib/links` join the ARCHITECTURE §19.3 allow-list, as values; `mobile.yml` also runs when `note-form.ts` changes. Nothing is moved or copied.
- **Consequences:** that file must stay free of web-only imports at run time.

---

| File | Status |
|---|---|
| `docs/AGENT-ARCHITECT.md` | this file |
| `AGENT-BACKEND.md` | created just-in-time |
| `AGENT-FRONTEND.md` | created just-in-time |
| `AGENT-AI.md` | created just-in-time |
| `AGENT-GIT.md` | created just-in-time |
| `AGENT-LOCALDB.md` | created just-in-time |
| `AGENT-AUDIT.md` | created just-in-time |
| `AGENT-TEST-E2E.md` | created just-in-time |
| `AGENT-TEST-MODULE.md` | created just-in-time |
| `AGENT-BUILDER.md` | created just-in-time |
