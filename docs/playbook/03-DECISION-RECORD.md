# 3. Decision record

Every decision that shaped PLOS v2, with the reason. The authoritative wording lives in the root documents and the [Architecture Decisions Log](../AGENT-ARCHITECT.md) (ADL); this file is the one-page index.

**Contents**
1. [How decisions were made](#31-how-decisions-were-made)
2. [Assumptions A1–A8](#32-assumptions-a1a8)
3. [Product decisions D1–D15](#33-product-decisions-d1d15)
4. [Architecture decisions AD1–AD4](#34-architecture-decisions-ad1ad4)
5. [Planning and environment decisions](#35-planning-and-environment-decisions)
6. [Working agreements](#36-working-agreements)
7. [Owner decisions taken during the build](#37-owner-decisions-taken-during-the-build)
8. [Alternatives considered and rejected](#38-alternatives-considered-and-rejected)
9. [ADL index](#39-adl-index-v2)
10. [What to decide again when recreating](#310-what-to-decide-again-when-recreating)

---

## 3.1 How decisions were made

1. Every document prompt ended with *"Clearly label assumptions and flag decisions requiring my approval."*
2. The agent listed them with ids (A*, D*, AD*, PD*) and a recommendation for each.
3. The owner replied in one message, one line per id ([01 §B8](./01-PROMPT-LIBRARY.md#b8-answering-the-flagged-decisions-example-of-the-format)).
4. During the build, any gap or conflict between documents stopped the agent, which asked a short form (multiple choice with a recommended default).
5. Every accepted decision was written into the relevant document and an ADL entry **in the same commit**.

This kept the build fast: the owner never had to read code to steer it.

---

## 3.2 Assumptions A1–A8

| Id | Assumption | Status |
|---|---|---|
| A1 | One real user (the owner), Asia/Kolkata time zone, INR | Confirmed |
| A2 | Mind/Self and Home need no special modules; goals, habits, tasks and journal are enough | Confirmed |
| A3 | The v1 production database holds only test data | Confirmed |
| A4 | The Finance Clarity CSV format | Confirmed; contract in PRD §7.9.1 |
| A5 | The Master Planner backup JSON is stable | Confirmed; fed directly through "Sync to PLOS", file upload as fallback |
| A6 | Vercel + Supabase plans are enough for one user | Confirmed (but see the Hobby pause in [02 §2.8](./02-BUILD-JOURNAL.md#28-incidents-and-how-they-were-fixed)) |
| A7 | Main devices: Android (Chrome, installed PWA) and a Windows desktop browser | Confirmed |
| A8 | The employer's Portkey gateway may be used for personal use | Confirmed |

---

## 3.3 Product decisions D1–D15

| Id | Decision | Why |
|---|---|---|
| D1 | Refactor `C:\PLOS` in place, module by module, with a bug-fix pass and tests | Keep working parts; avoid a big-bang rewrite |
| D2 | Upgrade the stack first (Node 24, Next 16, React 19, Tailwind 4, Prisma 7) | Every later module is written once, on the new stack |
| D3 | Sign-up closed once the owner account exists | Single-user app; smaller attack surface |
| D4 | No manual transactions in PLOS; finance is import-only | Finance Clarity stays the place to log spending; no double entry |
| D5 | Portkey is the only active AI provider; other adapters kept but off | One governed gateway; simpler testing |
| D6 | Planning refactored, tested and rebuilt in the MVP | v1 planner didn't work; planning the day is the core daily habit |
| D7 | Backlog + Builder persona: developer only | Not a user feature |
| D8 | Notifications: in-app + email + Web Push | Reminders must reach the phone without a native app |
| D9 | Production domain is the owner's `life.` subdomain | Replaces the old Life-Board address |
| D10 | No AI budget cap; usage tracked | Single user; visibility is enough |
| D11 | Start fresh; no v1 data migrated | v1 held only test data (A3) |
| D12 | AI risk tiers as written in PRD §8.4 | Low-risk actions auto-apply with undo; money/health/people need approval |
| D13 | Lab report extraction in R2 | Not needed for the MVP |
| D14 | Retire the old Life-Board after feature match and a verified import | No data loss |
| D15 | Android app (R3) built next, native and local-first (17 Dec) | Out of scope for this playbook; see ADL #55 |

---

## 3.4 Architecture decisions AD1–AD4

| Id | Decision | Why |
|---|---|---|
| AD1 | Scheduler = Supabase `pg_cron` + `pg_net` calling `/api/cron/tick` (secret in Supabase Vault), every 15 minutes | No extra service or paid scheduler; lives next to the database. The RUNBOOK SQL was changed from every 5 to every 15 minutes on 11 Dec to save function time |
| AD2 | Backups = manual, owner-triggered, age-encrypted `pg_dump` + Storage export in GitHub Actions | Owner preference: weekly or monthly, on demand |
| AD3 | In-house database sessions replace NextAuth (hashed opaque tokens) | v1 auth audit found serious gaps; NextAuth only read sessions and was a beta dependency |
| AD4 | Upload limits: CSV ≤ 4 MB, JSON ≤ 1 MB via the API; images straight to Storage with signed URLs | Keep large files off serverless functions |

---

## 3.5 Planning and environment decisions

| Id | Decision |
|---|---|
| PD1 | Fresh `0001_baseline` migration = squashed v1 schema + RLS/REVOKE; each module reshapes its own tables; a final contract migration removes leftovers (done in Phase 14) |
| PD2 | Build order: Do modules + Planning before the Board, because the Board reads their data |
| PD3 | No database on the development PC; DB tests run in CI. In practice the agent also used a throw-away in-memory PGlite server in `%TEMP%` for local integration runs |
| PD4 / ADL #45 | Supabase for v2 (v1 production was Neon); `main` is the production branch; production untouched until go-live; `stage` is the test environment with its own Supabase project and stable URL |
| Release | Production migrations run only from CI, on `main`, after every check passes, with the owner's approval, and refuse a database whose migration history isn't this repo's |
| Region | Vercel functions pinned to `bom1` (Mumbai), next to the database; measured ~1 s → ~0.3 s on the health check |
| Fail-fast env | Production refuses to start without required variables or with test-only settings on |

---

## 3.6 Working agreements

| Agreement | Detail |
|---|---|
| Git identity | Personal account only, set with `--local`; remote URL names the account; corporate global config never touched |
| Branches | Agents commit and push to `stage` only; the owner opens `stage` → `main` pull requests |
| No Docker | Never installed or required; CI service containers only |
| Commits | `type(scope): summary`; one task per commit; body explains why and cites FR/D/ADL ids; Co-authored-by trailer |
| Phases | One phase at a time; stop points when the owner asks |
| E2E cadence | From Phase 7: E2E once per phase, at the end |
| Owner backlog | Manual configuration collected as B-items, never blocking the build |
| Docs in the same change | PRD/DESIGN/ARCHITECTURE/DATABASE/API updated with the code; ADL entry for every architectural change |
| Secrets | Generated on the owner's PC straight to the clipboard; never printed, pasted into chat or committed |
| Reply style | Short, direct, tables and bullets |

---

## 3.7 Owner decisions taken during the build

| When | Decision |
|---|---|
| Phase 3 | Fix all security review findings before committing |
| Phase 7 | *Plan your day* is a full-screen takeover on the first open each day until finished or skipped; tasks go into free gaps and focus blocks; 5 minutes when no estimate; starter routines; morning brief lives on this screen |
| Phase 8 | AI-generated *About me* profile: all sections incl. Health and Finance; nightly refresh + button; changes applied automatically with history and undo; owner can edit and add life events; rule-based in Phase 8, AI-written in Phase 10 |
| Phase 8 | Merge the old dashboard's progress card and full-day timeline rail into the Board |
| Phase 9 | Planner sync code on a planner-repo branch (owner opens the PR); emergency fund = cash & deposits vs 6× monthly expenses; a goal's monthly need = the planner goal's SIP; Vercel deployment protection off on stage |
| Phase 10 | Morning brief stored in `daily_rankings.brief`; business/health chat tools moved to Phase 11; **one AI model for everything** |
| Phase 11 | Coach steps are tier-2 proposals the owner accepts; add Business, Fitness, Finance coach and PLOS manager personas; profile import never proposes settings; vision photos not imported from Life-Board |
| F1 | Owner types a Portkey model slug in Settings; a test call checks it before saving |
| F2 | Archive chats unused for 120 days, skip pinned, nothing deleted |
| F4 | Optional minutes field on Plan your day (duration only) |
| F7–F10 | Build order F10, F8, F7, F9; milestones migrate as open criteria; review lessons always wait in Approvals |
| ADL #51 | Motion always on (ignore OS reduced-motion), dark theme by default, mockup look, no feature changes |
| 14.8 | Success metrics on their own Settings page; 8-week window from the production account's creation day |
| 14.7 | Old domain disconnected rather than redirected |
| R2a | Autopilot: everything proposed, nothing imposed; routine is the one setting the AI may propose changes to (add/move only) |

---

## 3.8 Alternatives considered and rejected

| Rejected | Chosen instead | Reason |
|---|---|---|
| File hub (plan v1) | PLOS as brain, Life Board as face (plan v2) | A hub stores files; it doesn't tell you what to do next |
| Keeping Life-Board as a separate HTML app | Rebuilt inside PLOS as `/board` | One login, one database, one AI context |
| NextAuth | In-house sessions | Security gaps, beta dependency, little value |
| Neon (v1 production) | Supabase | Storage, `pg_cron`, Vault and Postgres in one place |
| Docker / local Postgres | CI Postgres + throw-away PGlite | Corporate PC rule |
| Multi-provider AI selector | Portkey only, fake provider for tests | One gateway to secure and test |
| Small + large models | One `AI_MODEL`, selectable in Settings | Owner preference; simpler configuration |
| Server Actions | JSON API + TanStack Query | One API for web, planner sync and the future mobile app |
| Chart, date, drag-and-drop, form libraries | Small in-house SVG charts, `lib/dates`, move up/down buttons, controlled state + Zod | Fewer dependencies; DESIGN allows only 4 simple chart types; IST has no DST |
| Manual transactions in PLOS | Finance Clarity CSV + planner sync | No double entry (D4) |
| Respecting OS reduced-motion | Motion always on | Owner's Windows had animations off, which froze loaders (ADL #51) |

---

## 3.9 ADL index (v2)

| ADL | Title |
|---|---|
| #40 | PLOS v2 rebuild: source-of-truth documents and precedence |
| #41 | Product decisions D1–D14 |
| #42 | Architecture decisions AD1–AD4 |
| #43 | Working agreements for the rebuild |
| #44 | Proposed planning decisions PD1, PD2, PD4 |
| #45 | Supabase, `main` as production branch, stage environment |
| #46 | AI brain on Portkey (Phase 10) |
| #47 | Reflect, life modules and onboarding (Phase 11) |
| #48 | Notifications, data rights and operations (Phases 12–13) |
| #49 | Future items F1–F6 |
| #50 | Ideas F7–F10: criteria, evidence, lessons, System health |
| #51 | Mockup redesign, dark by default, always-on motion |
| #52 | Success-criteria tracking (14.8) |
| #53 | Phase 14 wrap-up: contract migration, accessibility sweep, light accent |
| #54 | Autopilot R2a: goal planner, routine designer, habits for every pillar |
| #55 | Android app: native, local-first (R3) — next stage, not covered here |

---

## 3.10 What to decide again when recreating

These decisions depended on the circumstances at the time. Revisit them before a rebuild:

| Decision | Depends on | Question to ask |
|---|---|---|
| Portkey as the AI gateway | Employer permission (A8) | Is it still allowed? If not, which provider and gateway? Keep the gateway + fake-provider design either way |
| No Docker, no local DB | Corporate PC rules | Can the new machine run Docker or Postgres locally? If yes, integration tests can run locally |
| Vercel Hobby | Free tier; one team shared with other projects | Use a separate team per project, or Pro, to avoid a shared pause |
| Scheduler every 15 min | Function-time budget | Is 15 minutes fine-grained enough for reminders? |
| Mumbai region | Owner location | Put the database and functions in the same region near the user |
| Import-only finance | The two existing finance apps | Do those apps still exist, or should PLOS own transactions? |
| Dark by default, motion always on | Owner's taste and OS settings | Keep, or respect OS settings for other users |
| Single user, sign-up closed | Personal use | Any plan to share it? Then roles, billing and multi-tenancy need design |
