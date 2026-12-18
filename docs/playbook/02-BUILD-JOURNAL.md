# 2. Build journal

What was done, in order, with the commits that delivered it. Commit hashes are on `stage` unless noted. Full details of each phase's tasks are in [IMPLEMENTATION-PLAN.md](../IMPLEMENTATION-PLAN.md); decisions are in [03-DECISION-RECORD.md](./03-DECISION-RECORD.md).

**Contents**
1. [Sessions overview](#21-sessions-overview)
2. [Before the rebuild](#22-before-the-rebuild-20-nov--5-dec)
3. [Specification day](#23-specification-day-6-dec)
4. [Phase-by-phase build](#24-phase-by-phase-build-6--9-dec)
5. [Quality, release and launch](#25-quality-release-and-launch-10-dec)
6. [After launch](#26-after-launch-11-dec)
7. [Test suite growth](#27-test-suite-growth)
8. [Incidents and how they were fixed](#28-incidents-and-how-they-were-fixed)
9. [Owner backlog (manual configuration)](#29-owner-backlog-manual-configuration)

---

## 2.1 Sessions overview

| Date | Session focus | Main output |
|---|---|---|
| 20 Nov | Life-Board vision board | Single-file PWA on GitHub Pages, localStorage, "Copy my week for AI" |
| 5 Dec | Personal-assistant interview | `profile.md` (owner profile, kept outside the repo) |
| 5 Dec | Master Financial Planner | One-click finance report download |
| 5–8 Dec | **Main build session, part 1** | Integration plans, all 7 docs, Phases 0–6, stage environment |
| 7–8 Dec | Where is the database? | Found v1 production on Neon; decision to move v2 to Supabase |
| 8 Dec | Compare with LifeOS | `Ideas.md` (later F7–F10) |
| 8–9 Dec | **Main build session, part 2** | Dashboard merge, Phases 7–13, F1–F10, mockup redesign |
| 9 Dec | Notes and Figma | Deferred UX items (became F2–F6); DESIGN.md from mockups |
| 10 Dec | Settings crash | Shared `/api/me` cache format fix |
| 10 Dec | **QA and release** | Test strategy, security audit, code review, performance, production readiness |
| 10 Dec | First production deploy | Env vars, migration job, domain cutover |
| 10–11 Dec | Profile and planning | Tolerant profile import; wake-up and placement rules; AI re-plan limits |
| 11 Dec | Pending items | Autopilot ideas, success metrics, Phase 14 wrap-up, R2a |
| 11 Dec | Vercel pause | Hobby fair-use options; scheduler every 15 minutes |
| 17 Dec | Local run; Android app | Local test run; R3 Android plan (out of scope for this playbook) |

---

## 2.2 Before the rebuild (20 Nov – 5 Dec)

- **Life-Board (20 Nov):** a vision board with areas, scores, a daily check, notifications and an "export for AI" button. Hosted on GitHub Pages at the future production domain; data in browser storage. Its JSON backup format later became the PLOS onboarding import.
- **Profile interview (5 Dec):** the assistant prompt ([01 §A2](./01-PROMPT-LIBRARY.md#a2-personal-assistant-interview--profilemd-5-dec)) produced a profile covering routine, energy, goals, family, money priorities and communication style. It shaped the 8 pillars and the planning defaults, and was later imported through onboarding.
- **Finance tools:** Finance Clarity (daily spending, CSV export) and the Master Financial Planner (investments, loans, goals; JSON backup) already existed and stayed as data-entry tools.
- **Integration plans:**
  - *Plan v1, "file hub":* each tool exports files into one place. Rejected as too passive.
  - *Plan v2, "PLOS as the brain, Life Board as the face":* PLOS (existing Next.js app) becomes the single brain; the Life Board is rebuilt inside it as `/board`; Portkey AI; 8 pillars; hybrid AI approval; finance by import; device sync deferred.

---

## 2.3 Specification day (6 Dec)

1. PRD → DESIGN → ARCHITECTURE → DATABASE → API → AGENTS → IMPLEMENTATION-PLAN, each from the previous ones ([01 §1.3](./01-PROMPT-LIBRARY.md#13-stage-b-source-of-truth-documents)).
2. Owner answered A1–A8, D1–D14 and AD1–AD4 in two short replies; the Finance Clarity CSV contract was pasted in and written into PRD §7.9.1.
3. The first build prompt (authentication) led to an audit of v1 auth. Gaps found: open sign-up, token-less password reset outside production, account enumeration, raw session tokens in the database, no rate limiting, no CSRF check. This justified replacing NextAuth (AD3).
4. Owner set the environment rules: Supabase, `main` as production branch, `stage` for testing with its own database, production untouched until go-live (ADL #45).

---

## 2.4 Phase-by-phase build (6 – 9 Dec)

Each row is one phase; each task inside it was one commit pushed to `stage`.

| Phase | What it delivered | Key commits |
|---|---|---|
| **0** Repo guardrails | `stage` branched from `production-main`; repo-local git identity and remote; workspace MCP token moved to a VS Code prompt; docs + ADL #40–#44; override headers on the 24 old `.github/agents` files; Docker and local-DB tooling removed; RUNBOOK | `9bcdad2` `efb20e8` `216bf5b` `b1290e7` `abc60e0` `3460c53` |
| **1** Platform upgrade (D2) | Node 24, Next 16.5, React 19.3, Tailwind 4.3, ESLint 9 flat, Prettier, Vitest, Playwright (Pixel 7) + axe, new CI; zustand replaced; unused deps removed | `a6170f1` `7f9a1c3` |
| **2** Shared foundations | `lib/env` (Zod, fail-fast), `AppError`, redacting logger, `defineRoute` wrapper (auth modes, origin check, Zod parsing, rate limit, idempotency, request id), `lib/dates` (IST), `lib/money` (Decimal, en-IN), fresh `0001_baseline` with RLS + REVOKE, schema guard tests, CSRF proxy guard, route auth sweep | `eebdf16` |
| **3** In-house auth (AD3) | Sessions + reset tokens, sign-up/in/out/forgot/reset, `/api/me`, CSP nonce, NextAuth and dev routes removed; security review fixes (open redirect, rate-limit race, reset timing); Prisma 6 → 7.10 with `pg` adapter | `736a4cc` `6d87158` |
| **4** Design system + shell | Tokens, primitives, Radix overlays, `/_design` page; list rows, forms, SVG charts; app shell and client data conventions (`lib/query.ts`) | `e48e6e6` `e76f951` `3ecdc8e` |
| **5** Core model | Pillars + personal access tokens; AI action log + Approvals (risk tiers in code); nudges framework; jobs framework; people, contacts and key dates | `3d89ad1` `81b1c76` `b52f488` `5f61b0c` `d61c591` |
| *Config break* | RUNBOOK rewritten in plain language; secrets generated to clipboard; CI fix (migrate before E2E); stage live at the stage URL | `9147b90` `c2153f4` `e767b5a` |
| **6** "Do" modules | Tasks (views, subtasks, ranking feedback), Projects (stages), Habits (work-mode streaks), Inbox (replaces Ideas), Daily entries + Journal (Tiptap, autosave with `expectedUpdatedAt`), Goals, Focus + Visions + signed uploads, Learning | `00868f1` `66474b3` `f1ce3e8` `c8b2883` `356f8b4` `27d9de3` `bce9913` `f1d237e` |
| *Backlog* | B1–B10 resolved; `main` fast-forwarded to `production-main`; production builds frozen with Vercel's Ignored Build Step | `4be9e82` `d0daf28` `703c0ab` |
| **7** Planning (D6) | Spec for *Plan your day* (FR-PLN-10); pure planning engine; schema + day API + two-way completion; fill / re-plan / apply proposals; Planning UI; routine settings; `/today` full-screen first-open-of-day; E2E | `96abff0` `ea3bcd9` `28ce641` `7e211d5` `f1677eb` `1de1245` `e7bb6be` `8e1362c` |
| **8** Board + ranking | About-me spec (PRD §7.21); pure ranking engine; `daily_rankings` + 6 AM job; `GET /api/board`; Board UI; Board becomes home (v1 dashboard removed); pillar detail; inbox-waiting + evening close-out nudges; About me foundations; E2E; then today's progress + full-day rail merged from the old dashboard | `c2cb0b2` `b246a49` `0a4dedc` `df81fd7` `163057e` `97b4b36` `08a84eb` `2f9ae95` `a3cca35` `8b2797c` `10d924a` |
| **9** Finance | Import-only schema (v1 tracker removed); Finance Clarity CSV reader + classifier (card bills and savings moves = transfers); import preview/mapping/confirm; Master Planner snapshots + direct "Sync to PLOS" (planner repo got a `feat/sync-to-plos` branch); finance APIs; detectors + planner-goal measure; Finance tabs + import wizard; J5 E2E | `44c77a7` `146d5f3` `c02421d` `a9b17c1` `4fa4adc` `7d9efab` `b295f63` `4f5a65f` `cca731b` `3eba04a` |
| **10** AI brain | Gateway (Portkey + fake), `ai_usage`; guardrails + `AiText` renderer; context builder with data minimisation; memories (extraction, approval, retrieval, journal learning); chat rebuilt (SSE, tools, risk tiers); AI ranking wording + morning brief; AI re-plan with validated moves; AI nudge wording; AI-written About me; then one model only | `5cf5b7e` `0b40e4f` `4512328` `b549bd5` `111f5f7` `63354ca` `04708fc` `ad94ba0` `4dadeb6` `b53350d` `a823f28` `ff72c7a` |
| **11** Reflect + life modules | Weekly review (AI draft, history, score trends); Businesses (stages, KPIs, P&L); business coach; Health (check-in, trends, medicines, doses, checkups); health coach; domain-expert personas; onboarding wizard with Life-Board and profile imports; E2E | `a6fa951` `4ab627c` `97751bd` `bf68d94` `cb959d3` `02895c4` `2f3f3e6` `faea229` `910fd5b` `fd38980` |
| **12** Notifications | Push + email reminders, dispatcher, job alert; scheduler RUNBOOK; E2E | `04113f3` `27641bd` `e2dc950` |
| **13** Data rights + ops | Export, restore, account deletion, settings completion; manual encrypted backups; retention; E2E | `c1afa15` `9135cd8` `abe4357` `a71db02` |
| **F1–F6** Future items | Plan-your-day fixes (unticked add, minutes, skeletons); chat archive after 120 days; AI model chosen in Settings with a test call; loading state on every server action | `fa1ff1b` `28ccfcb` `d096cbb` `4782b34` `5fef145` `a612c76` |
| **F7–F10** Ideas | System health page; "Why am I seeing this?"; goal "done when" criteria; lessons from weekly reviews | `a9502f4` `f324485` `cccd58f` `766b909` `a5193bf` `098a8f9` `72c2511` |
| *Redesign* (ADL #51) | Loaders always animate; mockup tokens, motion and confetti; mockup shell, page headers, Settings layout; Board, Planning and Chat restyled | `615ef7f` `86799b8` `4ac5529` `0569910` `276a771` |

---

## 2.5 Quality, release and launch (10 Dec)

| Step | Result | Commits |
|---|---|---|
| **Test strategy** | ~1,100 test runs. Found: a failed refresh blanked the Board; E2E couldn't block CI; another user's backlog item returned 403 instead of 404; missing test env placeholders; empty "Do now" hidden. New `ownership-sweep` integration test (every `[id]` route as a second user) and `q1-board-states` E2E. All fixed. | `5e7d89c` |
| **Security audit** | No critical issues. Fixed: vulnerable deps (Tiptap/prosemirror, Zod, cross-spawn), DB TLS `channel_binding`, `/api/ping` leaking DB error text, old routes logging raw errors, upload size trusted from the browser; reset links voided after a reset/password change; CSP for direct Storage upload | `2072714` `8e5be86` |
| **Code review** | Idempotency keys scoped to method + path; dead code and 7 unused packages removed; ARCHITECTURE §2 corrected | `3d4b97a` |
| **Performance** | Server-side prefetch of first data, streaming with `loading.tsx`, 30 s back-navigation reuse, lazy command palette and journal editor. Board content on a throttled phone: 3.1 s → 1.2 s | `db91b44` |
| **Production readiness** | `vercel.json` pins functions to Mumbai (`bom1`, next to the DB); production refuses to start without required env vars; guarded, approval-gated "Migrate production database" CI job that refuses a foreign migration history; `npm run smoke` (9 checks); env template | `3badc62` `95bc918` |
| **First production deploy** | Failed: no `DATABASE_URL` in Vercel Production (fail-fast working as designed). Fixed by adding the env vars, adding `DIRECT_URL_PROD` to the GitHub `production` environment, re-running the migration job, then redeploying | — |
| **Domain cutover** | Life-Board backup exported first (its data lived in browser storage on that domain); DNS CNAME moved from GitHub Pages to Vercel; `APP_URL` updated; smoke 9/9 | — |
| **Post-deploy fixes** | Tolerant profile import (keep valid items, cap lists, larger token budget, 150 s route); Settings cache crash; flaky menu E2E; planning starts at wake-up and places tasks by kind; AI re-plan respects waking hours and plans every task | `c586f52` `f763393` `ad8f784` `2b83681` `9082bf8` |

---

## 2.6 After launch (11 Dec)

| Item | Result | Commits |
|---|---|---|
| Ideas backlog | Ideas 5–24 added to `Ideas.md` with status and suggested release (R2a/R2b/R2c) | `20e95fc` |
| Success metrics (14.8) | Settings → Success metrics: all 17 PRD §16 metrics over the 8-week window | `f170171` |
| Flaky tasks E2E | Wait for row animation, retry tick | `6bcabdf` |
| Phase 14 wrap-up | Contract migration (drop leftover v1 columns, rename backlog table), accessibility sweep of every page in both themes, darker light-theme accent | `8802214` |
| Scheduler | Tick every 15 minutes instead of 5 | `7d27252` |
| Autopilot R2a | Goal planner, routine designer, habits for every pillar; everything proposed, nothing imposed | `4edd2ac` |
| Hosting incident | Vercel Hobby paused the team for Fluid Active CPU; options were upgrade to Pro, trial team, or move host. PLOS had no scheduler in production yet, so it wasn't the cause | — |

---

## 2.7 Test suite growth

| After | Unit | Integration | E2E (passed) |
|---|---|---|---|
| Phase 6 | 330 | 135 | ~101 |
| Phase 8 | 406 | 175 | 88 |
| Phase 9 | 463 | 205 | 83 |
| Phase 10 | 555 | 242 | — |
| Phase 11 | 618 | 276 | — |
| Phase 13 | 665 | 300 | 81 (0 failed) |
| QA fixes | 679 | 327 | 91 |
| Success metrics | 710 | 335 | 89 |
| R2a | 727 | 343 | 92 |

Integration tests ran locally on a throw-away in-memory Postgres (PGlite) in `%TEMP%`, and in CI on the GitHub Actions Postgres service. E2E ran against a production build on desktop Chromium and Pixel 7.

---

## 2.8 Incidents and how they were fixed

| # | Symptom | Root cause | Fix |
|---|---|---|---|
| 1 | CI E2E web server never ready | Test DB empty; `/login` reads `users` | `prisma migrate deploy` before Playwright |
| 2 | Supabase unreachable from CI | Direct DB host is IPv6-only | Use the Session pooler URL for `DIRECT_URL_*` |
| 3 | Planner "Couldn't reach PLOS" | Vercel deployment protection on stage answered 302/401 first | Turn protection off on stage; PLOS's own token auth applies |
| 4 | Net-worth chart showed only axes | One snapshot = one point; a `<polyline>` with one point draws nothing | Draw lone points as dots |
| 5 | "AI is paused" after setting env | Either the vars were set for Production only (stage is a Preview deployment), or the suggested small-model slug didn't exist in the Portkey catalog. The banner also only clears after the next AI call | Set AI vars for Preview → `stage`; one `AI_MODEL` for every feature (owner decision); later the model is selectable in Settings |
| 6 | Top loader stuck at 50–60 %, spinners frozen | Reduced-motion override cut every animation to one frame (Windows animations off) | Motion always on (ADL #51) |
| 7 | Settings sub-pages crashed sometimes | Settings page stored `/api/me` in a different cache shape | Same unwrapped shape everywhere; E2E for the navigation path |
| 8 | First production build failed | Required env vars missing in Vercel Production | Add vars; Vercel doesn't rebuild on env change, so redeploy |
| 9 | Production migration job skipped | Secret added after the merge run | Re-run the job after adding `DIRECT_URL_PROD` |
| 10 | Profile import "AI is paused" | Model answer broke strict schema (13 goals > 10, token cap, bad dates) and one bad field failed everything | Drop bad items, cap lists, 6,000 tokens, 150 s route, accurate error message |
| 11 | Day plan always started at 6 AM | Starter template began at 6:00 and timeline drew from 6:00 | Drop blocks before wake-up; timeline starts at first block |
| 12 | Workout landed in deep work | Earliest free gap included the work block | Placement rules by task kind (exercise block, time-of-day words, personal outside work) |
| 13 | AI re-plan ignored waking hours | The model wasn't told them and nothing validated its output | Waking hours in prompt + server-side validation + every task placed |
| 14 | Old PGlite gave false failures | Old version corrupted state after a failed transaction | Newer PGlite in the session folder |
| 15 | Prisma refused `migrate reset` | Prisma blocks destructive commands run by AI agents | Owner consent, local throw-away DB only |
| 16 | Vercel team paused | Hobby fair-use (Fluid Active CPU), mostly another project | Upgrade/trial options; tick schedule 15 min |
| 17 | Flaky E2E (menus, tasks, chat) | Actions before focus/animation/stream finished | Wait for focus, settled rows, finished stream; axe waits for entrance animations |

---

## 2.9 Owner backlog (manual configuration)

Things only the owner could do, tracked as B-items in the plan so the build never waited on them.

| Id | Task | Outcome |
|---|---|---|
| B1 | Remove a plain-text integration token | Replaced by a VS Code input prompt in the repo, redacted from the backup copy; owner advised to rotate it |
| B2 | Fast-forward `main` to `production-main`, switch Vercel's production branch | Done; production builds frozen until go-live |
| B3 | Create the `plos-stage` Supabase project and stage site | Done |
| B4 | Check Preview env vars apply only to `stage` | Done |
| B5 | Create GitHub issues for v1 defects | Approved |
| B6 | Add `DIRECT_URL_STAGING` secret | Done |
| B7 | Approve PD1/PD2 | Approved |
| B8 | Supabase Data API off | Done |
| B9 | Storage bucket for vision pictures | Optional |
| B10 | Find what v1 production used (Neon) | Done; old production env vars removed |
| Go-live | Production Supabase, GitHub `production` environment with required reviewer, Vercel env vars, DNS, Resend + VAPID keys, scheduler, backups | Done for launch; scheduler and backup drill follow RUNBOOK §3–§5 |
