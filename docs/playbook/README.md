# PLOS v2 Playbook

This folder records how PLOS v2 (the web application) was planned, built, tested and released, so the same result can be reproduced later with Claude or another coding agent.

It was compiled on 18 Dec 2026 from every Copilot session about PLOS (20 Nov – 17 Dec 2026), the commit history on `stage`, and the Architecture Decisions Log.

> **Privacy.** The prompts are quoted as they were used, except that personal details (money amounts, health facts, family names, trip plans) are replaced by `[placeholders]`. Keep it that way: AGENTS.md §11 and §15 forbid real personal data in docs.

## What's in the playbook

| # | File | Use it to |
|---|---|---|
| 1 | [01-PROMPT-LIBRARY.md](./01-PROMPT-LIBRARY.md) | Copy the exact prompts used at each stage: idea, documents, build, QA, security, release, follow-ups |
| 2 | [02-BUILD-JOURNAL.md](./02-BUILD-JOURNAL.md) | See what was done, in order: sessions, phases, commits, test counts, incidents and their fixes |
| 3 | [03-DECISION-RECORD.md](./03-DECISION-RECORD.md) | See every decision and why it was made: assumptions, product, architecture, planning and in-build owner decisions |
| 4 | [04-RECREATE-WITH-CLAUDE.md](./04-RECREATE-WITH-CLAUDE.md) | Rebuild PLOS from zero with Claude, step by step, with gates, owner tasks and known pitfalls |

## PLOS in one paragraph

PLOS (Personal Life Operating System) is a single-user, AI-assisted "one board, one brain" web app. It combines three earlier personal tools (the Life-Board vision board, the Finance Clarity expense app and the Master Financial Planner) into one system organised around **8 life pillars**: Health, Finance, Career, Business, Relationships, Learning, Mind/Self and Home. The **Board** is home: it shows *Do now*, *Today*, the *One Thing*, pillar cards, alerts and approvals. A **Plan your day** screen opens on the first visit each day. The AI (through Portkey) writes the morning brief, re-plans the day, extracts memories, drafts the weekly review and coaches business and health. Anything risky waits in **Approvals**.

## Stack at a glance

| Layer | Choice |
|---|---|
| App | Next.js 16 (App Router), React 19, TypeScript strict, Tailwind 4, Radix, TanStack Query 5, Zod 4 |
| Data | Supabase Postgres (Mumbai), Prisma 7 with the `pg` adapter, RLS on every table |
| Auth | In-house database sessions (opaque hashed tokens), bcryptjs |
| AI | Portkey through the `openai` SDK, one gateway, a `fake` provider for tests |
| Jobs | Supabase `pg_cron` + `pg_net` calling `/api/cron/tick` every 15 minutes |
| Notifications | Web Push (VAPID) + Resend email |
| Hosting | Vercel (functions pinned to `bom1`), GitHub Actions CI |
| Tests | Vitest (unit + integration), Playwright + axe (desktop + Pixel 7) |

The full reasoning is in [ARCHITECTURE.md](../../ARCHITECTURE.md) §2.

## Timeline at a glance

| Dates (2026) | Stage | Outcome |
|---|---|---|
| 20 Nov | Idea | Life-Board vision board (single HTML file, GitHub Pages) |
| 5 Dec | Discovery | Personal-assistant interview → `profile.md`; finance report export |
| 5–6 Dec | Strategy | Integration plan v1 (file hub) → v2 (PLOS as brain, Life Board as face) |
| 6 Dec | Specification | PRD, DESIGN, ARCHITECTURE, DATABASE, API, AGENTS, IMPLEMENTATION-PLAN; ADL #40–#45 |
| 6–7 Dec | Foundations | Phases 0–5: repo guardrails, platform upgrade, shared foundations, auth, design system, core model |
| 8 Dec | Environments + modules | Stage on Supabase + Vercel; Phases 6–8 (Do modules, Planning, Board) |
| 8–9 Dec | Domain + AI | Phases 9–13 (Finance, AI brain, Reflect/life modules, Notifications, Data rights); F1–F10; UI redesign |
| 10 Dec | Quality + release | Test strategy, security audit, code review, performance, production readiness, first production deploy, domain cutover |
| 11 Dec | Post-launch | Success metrics, Phase 14 wrap-up, Autopilot R2a, hosting-quota incident |
| 17 Dec | Next | Local test run; Android app (R3) planning starts (out of scope here) |

## How to use this playbook

- **To rebuild:** follow [04-RECREATE-WITH-CLAUDE.md](./04-RECREATE-WITH-CLAUDE.md). It points to the prompt to use at each step.
- **To understand a choice:** look it up in [03-DECISION-RECORD.md](./03-DECISION-RECORD.md), then the full ADL entry in [AGENT-ARCHITECT.md](../AGENT-ARCHITECT.md).
- **To reuse the method on a different product:** the document prompts in [01-PROMPT-LIBRARY.md](./01-PROMPT-LIBRARY.md) §3 are product-neutral.

The source-of-truth documents at the repository root still win over this playbook. If they disagree, the root documents are right, and this playbook should be updated.
