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

## Active sub-agents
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
