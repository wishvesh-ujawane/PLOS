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
| #35 | **Managed remote Postgres permitted for hosted environments only (Vercel `plos.bytetobrain.com`); localhost remains the rule for dev / prod-mirror on the home PC** |
| #36 | **Password-reset endpoint requires `RESET_SECRET` bearer token when `NODE_ENV=production`; UI shows "contact admin"; admin runs `scripts/auth/admin-reset.ps1` from the home PC** |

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

**Context.** ADL #32 (2026-06-15) collapsed the AI chain to Ollama-only, which is correct for local home-PC use but makes the product **un-deployable** to Vercel — Vercel functions cannot reach `http://localhost:11434` on the user's home PC. The user has now decided to publish PLOS at `https://plos.bytetobrain.com` (Vercel) for mobile / out-of-home access while continuing to use Ollama for free local dev. Cloud providers must come back, but only where Ollama can't reach.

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

**Context.** ADL #20 (2026-06) mandated zero remote DBs after the Supabase removal — `plos_dev` on `localhost:5432`, `plos_prod` on `localhost:5433` in Docker. The new Vercel deployment at `https://plos.bytetobrain.com` cannot reach either; Vercel functions resolve `localhost` to the function sandbox, not the user's home PC. A hosted database is therefore a hard requirement for the public deploy.

**Decision.**

- **Localhost rule survives for dev / prod-mirror.** All home-PC development continues to point at `localhost:5432` (`plos_dev`) and `localhost:5433` (`plos_prod` Docker). No change to `db:dev:*` / `db:prod:*` / `db:test:*` scripts. The `AGENT-LOCALDB.md` contract stands for local work.
- **A new third tier — `plos_hosted` — is permitted exclusively for the Vercel deployment.** Provider: **managed Postgres** (Neon, Vercel Postgres, Supabase, or Railway — see open question below). Pooled `DATABASE_URL` for Vercel functions; direct `DIRECT_URL` for Prisma migrations.
- **Connection string lives in Vercel env vars only**, never committed. `.env.example` gets a commented `# DATABASE_URL=postgres://...neon.tech/... (Vercel only — see ADL #35)` block.
- **Migration path is push-based**: Vercel's build step runs `prisma generate` (already standard) but **not** `prisma migrate deploy` automatically — migrations are applied manually from the home PC with `DATABASE_URL=<hosted>` `npx prisma migrate deploy`. This keeps the home PC as the authoritative migration runner and avoids surprise schema drift on every deploy.
- **Seed is opt-in.** `prisma/seed.ts` is not run against `plos_hosted` automatically; first-time seeding is a one-shot manual command. No demo data is shipped to the public host.
- **Tenant isolation unchanged.** `requireUserId()` in `src/lib/api.ts` continues to be the only isolation layer. **No Postgres RLS is enabled on the hosted DB** — same application-layer rule as local. This is explicitly accepted: the hosted instance is single-tenant for the foreseeable future (just the owner / family on a public URL).
- **Backups.** The chosen managed provider's automatic daily backups are sufficient for v1; a periodic `pg_dump` from the home PC into the existing `scripts/db/restore-local.ps1` flow gives a local copy for disaster recovery.
- **NextAuth session table.** No changes — `Account`, `Session`, `User`, `VerificationToken` tables already work on any Postgres. `NEXTAUTH_URL=https://plos.bytetobrain.com` and `AUTH_TRUST_HOST=true` are set on Vercel.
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
  .\scripts\auth\admin-reset.ps1 -Email "you@bytetobrain.com" -NewPassword "<plaintext>"
  ```
  The script reads `RESET_SECRET` and the target host (`PLOS_PROD_URL`, default `https://plos.bytetobrain.com`) from `.env.production.hosted.local` — a file that lives ONLY on the home PC, mirrors the Vercel env values, and is `.gitignore`'d.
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

| File | Status |
|---|---|
| `AGENT-ARCHITECT.md` | this file |
| `AGENT-BACKEND.md` | created just-in-time |
| `AGENT-FRONTEND.md` | created just-in-time |
| `AGENT-AI.md` | created just-in-time |
| `AGENT-GIT.md` | created just-in-time |
| `AGENT-LOCALDB.md` | created just-in-time |
| `AGENT-AUDIT.md` | created just-in-time |
| `AGENT-TEST-E2E.md` | created just-in-time |
| `AGENT-TEST-MODULE.md` | created just-in-time |
| `AGENT-BUILDER.md` | created just-in-time |
