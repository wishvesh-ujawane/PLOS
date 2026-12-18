# 4. Recreate PLOS with Claude

A step-by-step guide to rebuild PLOS v2 with Claude (Claude Code in a terminal or VS Code is assumed; claude.ai Projects work for the document stage). It follows the path that worked the first time, with the detours removed.

**Contents**
1. [Choose your route](#41-choose-your-route)
2. [What you need before starting](#42-what-you-need-before-starting)
3. [Set up Claude for this repo](#43-set-up-claude-for-this-repo)
4. [Step-by-step](#44-step-by-step)
5. [Phase-by-phase guide](#45-phase-by-phase-guide)
6. [Go-live checklist](#46-go-live-checklist)
7. [Pitfalls and lessons learned](#47-pitfalls-and-lessons-learned)
8. [Tips for working with Claude](#48-tips-for-working-with-claude)

---

## 4.1 Choose your route

| Route | When | Start at |
|---|---|---|
| **A. Rebuild from the existing documents** | You want PLOS again (new account, new machine, lost code). The root documents already describe the finished product | [Step 3](#step-3-prepare-the-repository-phase-0) |
| **B. Rerun the whole method** | You want a different product built the same way, or you want to re-think PLOS | [Step 1](#step-1-discovery) |

**Route A caveat.** The original plan was a *refactor in place* of v1 code (D1). Starting from an empty repository, replace Phases 0–1 with "scaffold the app exactly as ARCHITECTURE §2 and §4 describe". Everything from Phase 2 on applies unchanged. The finished state of each phase is described in IMPLEMENTATION-PLAN and its outcome notes.

---

## 4.2 What you need before starting

| Item | Used for | Notes |
|---|---|---|
| GitHub account + private repo | Code, CI, backups workflow, releases | Use a personal account; set identity with `git config --local` |
| Vercel account | Hosting (stage Preview + Production) | Consider a dedicated team so another project can't pause it ([02 §2.8](./02-BUILD-JOURNAL.md#28-incidents-and-how-they-were-fixed) #16) |
| Supabase: two projects | `plos-stage` and production | Same region as your Vercel functions; Data API off |
| AI gateway key | Portkey (original) or direct provider | Keep the gateway + `fake` provider design whatever you pick |
| Resend account + verified domain | Email reminders and password reset | |
| VAPID key pair | Web Push | `npx web-push generate-vapid-keys` |
| `age` key pair | Encrypted backups | Private key stays offline |
| A domain | Production URL | DNS access needed for the cutover |
| Node.js 24 LTS, npm, git, VS Code | Local development | No Docker needed |
| Your `profile.md` | Onboarding import and AI context | Keep it **out** of the repo |
| Exports from older tools | Onboarding imports | Life-Board JSON, Finance Clarity CSV, Master Planner JSON |

---

## 4.3 Set up Claude for this repo

1. **Put the documents at the repository root:** `PRD.md`, `DESIGN.md`, `ARCHITECTURE.md`, `DATABASE.md`, `API.md`, `AGENTS.md`, plus `docs/IMPLEMENTATION-PLAN.md`, `docs/RUNBOOK.md` and `docs/AGENT-ARCHITECT.md`.
2. **Create `CLAUDE.md` at the root.** Claude Code loads it automatically at the start of each session. Keep it short and point at AGENTS.md, so there's one rulebook:

   ```markdown
   # CLAUDE.md
   Read and follow AGENTS.md for every task. It is mandatory.
   Sources of truth, in precedence order: PRD.md → DESIGN.md → ARCHITECTURE.md → DATABASE.md → API.md → AGENTS.md.
   Work plan: docs/IMPLEMENTATION-PLAN.md. Decisions log: docs/AGENT-ARCHITECT.md.
   If two documents disagree or a requirement is unclear, stop and ask me.
   Reply briefly, with tables and bullets.
   ```

3. **Edit AGENTS.md §2–§3 for your machine:** account names, whether Docker or a local database is allowed, proxy settings, branch names.
4. **Never give Claude secrets.** Generate them on your PC straight to the clipboard and paste them into Vercel, Supabase or GitHub yourself.

### Session starter (paste at the start of every build session)

```text
Read CLAUDE.md, AGENTS.md and docs/IMPLEMENTATION-PLAN.md (including its outcome notes and owner
backlog). Check `git status` and `git log -5` on the working branch.
Tell me in 5 bullets: where we are, what the next task is, anything blocking, and any uncommitted
changes you didn't make. Don't change anything yet.
```

### Phase prompt (the main loop)

```text
Follow the docs and work on Phase [N] of docs/IMPLEMENTATION-PLAN.md, one task at a time.
For each task: read the relevant PRD/DESIGN/ARCHITECTURE/DATABASE/API sections, inspect the
existing code, implement, add the tests the plan lists, run lint, type check, unit tests and build,
update the docs and ADL if behaviour or schema changed, then commit with the AGENTS.md message
format and push to stage.
If a decision isn't covered by the documents, stop and ask me with options and a recommendation.
Run the E2E suite once at the end of the phase and fix what fails.
Stop when Phase [N] is complete and give me: commits, test counts, owner steps, open issues.
```

---

## 4.4 Step-by-step

### Step 1: Discovery
*(Route B only.)*

1. Describe the problem in your own words, not the solution: [01 §A1](./01-PROMPT-LIBRARY.md#a1-the-original-problem-statement-life-board-20-nov).
2. Run the interview prompt and save the result as `profile.md` outside the repo: [01 §A2](./01-PROMPT-LIBRARY.md#a2-personal-assistant-interview--profilemd-5-dec).
3. If you have existing tools, ask for an integration strategy and push back until it's "one brain, one face": [01 §A3](./01-PROMPT-LIBRARY.md#a3-integration-strategy-56-dec).

**Gate:** you can state the product in one paragraph and list its pillars or main areas.

### Step 2: Write the source-of-truth documents
*(Route B only. In Route A, the documents exist; read them and update any environment-specific decisions in [03 §3.10](./03-DECISION-RECORD.md#310-what-to-decide-again-when-recreating).)*

Run in one conversation, in order: PRD → DESIGN → ARCHITECTURE → DATABASE → API → AGENTS → IMPLEMENTATION-PLAN ([01 §1.3](./01-PROMPT-LIBRARY.md#13-stage-b-source-of-truth-documents)).

After each document:
- Read it fully. It's your contract with the agent.
- Answer its flagged assumptions and decisions by id, in one message ([01 §B8](./01-PROMPT-LIBRARY.md#b8-answering-the-flagged-decisions-example-of-the-format)).
- Paste any external contracts it depends on (file formats, existing APIs) verbatim.
- Ask it to apply your answers to the document before moving on.

Then ask for ADL entries for the decisions (ADL #40–#45 are the model).

**Gate:** all seven files saved; every decision answered; no open "TBD".

### Step 3: Prepare the repository (Phase 0)

```text
Do Phase 0 of the implementation plan: set the repo-local git identity and remote, create the
working branch, add the documents and ADL entries, remove anything the documents forbid
(e.g. Docker files), and write docs/RUNBOOK.md for the environment set-up in plain language.
One commit per concern. Push to the working branch only.
```

**Gate:** `git config --local user.email` is correct; docs are committed; CI file exists.

### Step 4: Set up the stage environment (owner)

Follow RUNBOOK §2. In short:
1. Create the `plos-stage` Supabase project (Data API off), and note the **Session pooler** URL (direct hosts are IPv6-only and fail from GitHub runners).
2. Create the Vercel project; scope Preview env vars to branch `stage`; give it a stable URL; turn **deployment protection off** on stage if an external app (the planner) must call it.
3. Add GitHub secrets (`DIRECT_URL_STAGING`) so CI migrates the stage database.
4. Generate `APP_SECRET` and `CRON_SECRET` locally:
   ```powershell
   node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))" | Set-Clipboard
   ```

You can do this after Phase 5, as the original build did; the agent keeps a B-item list meanwhile.

**Gate:** you can sign up and sign in on the stage URL.

### Step 5: Build Phases 1–14

Use the phase prompt for each phase, in order, one session per phase where possible. See [4.5](#45-phase-by-phase-guide) for what to expect and what to check.

### Step 6: Design polish

Once the features are complete, give Claude your mockups (Figma exports or images in a `design/` folder):
- [01 §D1](./01-PROMPT-LIBRARY.md#d1-figmamockups--designmd) to update DESIGN.md from them first;
- [01 §D2](./01-PROMPT-LIBRARY.md#d2-motion-and-mockup-restyle-became-adl-51) to restyle without changing behaviour.

**Gate:** all E2E still pass; the axe sweep passes in both themes.

### Step 7: Quality gates

Run in one conversation, in this order, each "on top of" the previous fixes: test strategy → security audit → code review → performance ([01 §1.6](./01-PROMPT-LIBRARY.md#16-stage-e-quality-gates-before-release)).

**Gate:** zero failing tests; no Critical/High findings open; Board content ≤ 2 s on a throttled phone profile.

### Step 8: Release

Run the DevOps prompt ([01 §F1](./01-PROMPT-LIBRARY.md#f1-production-readiness-devops)), then follow [4.6](#46-go-live-checklist).

### Step 9: After launch

- Turn on success metrics (Phase 14.8) and use the app daily for the evaluation window.
- Report bugs as the user sees them ([01 §G2](./01-PROMPT-LIBRARY.md#g2-behaviour-bugs-described-as-the-user-sees-them)), with log lines when available.
- Keep ideas in `Ideas.md` with a status, and schedule them as F-items or releases ([01 §G3](./01-PROMPT-LIBRARY.md#g3-pending-items-and-the-next-big-idea-thinking-only)).
- Use the feature template ([01 §G4](./01-PROMPT-LIBRARY.md#g4-generic-feature-implementation-template)) for each new feature.

---

## 4.5 Phase-by-phase guide

The original pace was about 4 days for Phases 0–13 with one agent session at a time. Your gates matter more than speed.

| Phase | What to tell Claude beyond the phase prompt | Check before moving on |
|---|---|---|
| 1 Platform | Route A: "scaffold the app per ARCHITECTURE §2 and §4". Pin stable versions only | Lint, type check, build pass; CI runs |
| 2 Foundations | Nothing extra | Route wrapper, env fail-fast, RLS baseline, auth sweep test, schema guard tests |
| 3 Auth | "Run a security review of the auth module and list findings before committing" | ARCHITECTURE §7.5 checklist green; no open redirect; constant-time compares |
| 4 Design system | Nothing extra | `/_design` page shows every component in both themes |
| 5 Core model | Nothing extra | Approvals work end-to-end; risk tiers decided in code |
| *Break* | Do Step 4 if you haven't | Stage sign-in works |
| 6 Do modules | One task per module | Each module's E2E and ownership tests pass |
| 7 Planning | "Understand the goal first, plan it, ask me the open choices, then build" ([01 §C5](./01-PROMPT-LIBRARY.md#c5-planning-phase-7-plan-first-test-once)) | Plan your day appears on first open; tasks land in sensible slots (see pitfalls 10–12) |
| 8 Board | Ask for the progress card and full-day rail from the start (they were merged in later) | Board loads; ranking explains itself |
| 9 Finance | Paste the CSV contract and planner JSON shape again if the session is new | Import is all-or-nothing and safe to repeat; single-point charts show a dot |
| 10 AI brain | "One AI model for every feature; fake provider in tests; fail closed when unset" | Chat replies on stage; Board's "AI is paused" clears after the next AI call |
| 11 Reflect + life | Ask for coach personas and tier-2 coach steps up front | Weekly review, businesses, health, onboarding imports work |
| 12 Notifications | Nothing extra | Push and email reach your phone and desktop |
| 13 Data + ops | Nothing extra | Export → restore round-trip; backup + restore drill on stage |
| F-items | Ask for loading states and "new tasks start unticked" as part of Phases 6–7 instead | — |
| 14 Release | Contract migration only after the new build is live | Accessibility sweep, success metrics, go-live checklist |

---

## 4.6 Go-live checklist

1. **Production Supabase** in the same region as the functions; Data API off; note the Session pooler URL.
2. **GitHub:** environment `production` with yourself as required reviewer; secret `DIRECT_URL_PROD` (exact name).
3. **Vercel Production env vars:** `DATABASE_URL` (transaction pooler, `pgbouncer=true&connection_limit=1`), `DIRECT_URL`, `APP_URL` and `NEXT_PUBLIC_APP_URL` (`https://`, no trailing slash), `APP_SECRET` (≥ 32), `CRON_SECRET` (≥ 16), `AI_PROVIDER` + key + base URL + `AI_MODEL`, Resend and VAPID keys. Different secrets from stage.
4. **Functions region** pinned next to the database (`vercel.json`).
5. **Merge `stage` → `main`** when CI is green; approve **Migrate production database**; confirm it says "Empty database: every migration will be applied" the first time.
6. **If a build failed before the env vars existed, redeploy.** Vercel doesn't rebuild on env changes.
7. **Smoke check:** `npm run smoke -- https://<your domain>` → 9/9.
8. **Before moving DNS:** export any data that lives in browser storage on that domain (the old Life-Board did).
9. **DNS cutover:** add the domain in Vercel, replace the CNAME, remove the old GitHub Pages custom domain, update `APP_URL`, redeploy, smoke again.
10. **Point external callers** at the new URL: Supabase Vault `plos_tick_url`, the planner's PLOS address, push re-subscription.
11. **Scheduler and backups:** RUNBOOK §3 (`pg_cron` job every 15 minutes) and §4 (first backup and restore drill).
12. **First-use test list:** sign up → sign out/in → System health → forgot password → onboarding imports → chat → task on the Board → picture upload.

---

## 4.7 Pitfalls and lessons learned

| # | Pitfall | Do this instead |
|---|---|---|
| 1 | Committing secrets in workspace/MCP config | Use input prompts (`${input:...}`); rotate anything that was ever committed |
| 2 | PowerShell writes a BOM with `Set-Content -Encoding utf8`; piping here-strings mangles non-ASCII | Write files with the editor tools or Python file I/O; keep LF line endings |
| 3 | npm 11 blocks install scripts (Prisma, esbuild) | Approve them in `package.json` `allowScripts`; re-approve after upgrades |
| 4 | Corporate proxy breaks Node network calls | `$env:NODE_USE_ENV_PROXY = "1"` for that shell |
| 5 | Tailwind upgrade tool renames some values wrongly | Review its diff (e.g. a variant named `outline` became `outline-solid`) |
| 6 | No local database allowed | Throw-away in-memory PGlite in `%TEMP%` for local integration runs (use a recent version), and CI Postgres as the real gate |
| 7 | Prisma refuses `migrate reset` from an AI agent | Only for a throw-away local DB, with explicit owner consent |
| 8 | CI E2E against an empty DB | `prisma migrate deploy` before Playwright |
| 9 | Vercel deployment protection blocks external callers | Turn it off on stage if another app must call it; rely on the app's own auth |
| 10 | Starter routine starts at 6 AM regardless of wake-up | Drop template blocks before wake-up; draw the timeline from the first block |
| 11 | "Earliest free slot" puts personal tasks inside work | Placement rules by task kind from the start |
| 12 | AI re-plan outside waking hours | Give the AI the hours and validate its output on the server |
| 13 | Strict AI output schema fails the whole import | Keep valid items, cap lists, set enough output tokens and route time, show the real error |
| 14 | Different cache shapes for the same query key | One shape per query key; add an `error.tsx` so crashes aren't full-screen |
| 15 | OS reduced-motion froze loaders | Decide motion policy explicitly in DESIGN.md |
| 16 | Functions in the US, DB in India | Pin the function region next to the DB from day one |
| 17 | First production build fails on missing env | Expected with fail-fast env; set Production vars before the first merge to `main` |
| 18 | Migration job skips silently when its secret is misnamed | Exact secret names; check the job log says it ran |
| 19 | Contract migration breaks the still-running old build | Approve contract migrations only after the new build is live |
| 20 | Flaky E2E from animations and streaming | Wait for focus, settled rows and finished streams; axe waits for entrance animations |
| 21 | One hosting team shared by several projects | One project's CPU use paused all of them; separate teams or a paid plan |
| 22 | The coding agent's GitHub tool couldn't see the private repo | You read CI results and paste failing logs (never secrets) |

---

## 4.8 Tips for working with Claude

- **One phase per session.** Long sessions get summarised and lose detail. End each phase with "update the plan's outcome notes" so the next session starts from the file, not memory.
- **Plan before code for anything fuzzy.** Say "plan first, ask me the open choices, don't write code yet" (or use Claude Code's plan mode).
- **Let it ask.** The best decisions in this build came from short multiple-choice questions with a recommended default. Encourage that in CLAUDE.md.
- **Keep the documents authoritative.** When a decision changes, ask Claude to update the document and add an ADL entry in the same commit. Never let code become the spec.
- **Use separate review passes.** Security review, code review and test strategy found real bugs after the features "worked". Run them as their own prompts.
- **Paste evidence, not descriptions.** CI logs, build logs and JSON log lines led to one-turn fixes every time.
- **Say "don't make any changes"** when you only want analysis or ideas.
- **Park ideas.** "Just note this down" into `Ideas.md` or the plan's future table keeps the current phase on track.
- **Never paste secrets.** Ask for the command that generates them, run it yourself, paste into the provider's settings.
