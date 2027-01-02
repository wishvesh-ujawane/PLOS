# PLOS — Personal Life Operating System

> **PLOS v2 is live; Enhancement V2 is in progress (Jan 2027).** The source of truth is the root documents: [PRD.md](PRD.md), [DESIGN.md](DESIGN.md), [ARCHITECTURE.md](ARCHITECTURE.md), [DATABASE.md](DATABASE.md), [API.md](API.md) and [AGENTS.md](AGENTS.md), with the plan in [docs/plos_enhancement_V2.md](docs/plos_enhancement_V2.md) and the next work in [docs/USER-STORIES-V2.md](docs/USER-STORIES-V2.md). [docs/IMPLEMENTATION-PLAN.md](docs/IMPLEMENTATION-PLAN.md) is the finished plan of the v2 rebuild. Where this README disagrees with them, they win.

PLOS is a personal productivity & life-management web app: time-blocked daily planning, projects & tasks, habits, journaling, goals, health, learning, finance, ideas, relations, and periodic reviews — all in one workspace, with AI-assisted planning.

**Status (2 Jan 2027):** production has V2 Phases 0 and 1. `stage` also has most of Phase 2 on the web and the first step of Phase 3 (the Library).

- **Production:** deployed on Vercel (auto-deploys from `main`)
- **Repo:** https://github.com/wishvesh-ujawane/PLOS
- **App code:** [plos-app/](plos-app/)
- **Android app (R3, in build):** `plos-mobile/`, a native app that works offline and syncs with the same API. Plan: [docs/MOBILE-APP-PLAN.md](docs/MOBILE-APP-PLAN.md); design: ARCHITECTURE §19; owner setup: [docs/RUNBOOK.md](docs/RUNBOOK.md) §8. It is built only in GitHub Actions (no Android SDK on the development PC)
- **Playbook:** [docs/playbook/](docs/playbook/README.md) records the prompts, activities and decisions behind the v2 web app, and how to rebuild it with Claude

---

## Tech stack

| Layer            | Choice                                                                          |
| ---------------- | ------------------------------------------------------------------------------- |
| Framework        | Next.js 16 (App Router), React 19, TypeScript                                   |
| Styling          | Tailwind CSS + custom design tokens, lucide-react icons                         |
| Auth             | In-house sessions (hashed 256-bit cookie token, ARCHITECTURE §7)                 |
| Password hashing | bcryptjs                                                                        |
| Database         | PostgreSQL via Supabase (pooler + direct URL); Prisma 7 ORM                     |
| State / data     | TanStack Query, Zod                                                             |
| Editor           | Tiptap (StarterKit) for rich-text journaling                                    |
| Email            | Resend (transactional)                                                          |
| Hosting          | Vercel (production and stage)                                                   |

---

## Implemented modules

### Authentication (v2, ARCHITECTURE §7)
- Single owner: `/login` shows "Create account" only while there are no users; after that sign-up returns `FORBIDDEN`.
- Passwords: at least 12 characters, a short common-password list, bcrypt cost 12.
- Sessions: a 256-bit random token in the `plos_session` cookie (`HttpOnly`, `SameSite=Lax`, `Secure` over HTTPS). Only its SHA-256 is stored; 30 days, renewed when under 15 days remain.
- Forgot password emails a single-use, 30-minute link through Resend; a reset ends every session. Rate limits are stored in the `rate_limits` table.
- The proxy blocks cross-origin `POST`/`PATCH`/`DELETE` to `/api/*`, redirects signed-out page visits to `/login`, and sets a nonce-based Content-Security-Policy. `(app)/layout.tsx` does the real session check.

Key files: [plos-app/src/server/auth/](plos-app/src/server/auth/), [plos-app/src/lib/http.ts](plos-app/src/lib/http.ts), [plos-app/src/proxy.ts](plos-app/src/proxy.ts).

### Planning (time-blocked day)
- WorkMode-aware day templates (WFH / WFO / Saturday / Sunday) seed a default schedule per day.
- Drag-and-drop time-blocks with kinds: DEEP_WORK, MEETING, BREAK, EXERCISE, MEAL, COMMUTE, PERSONAL, RITUAL, ADMIN, LEARNING, SLEEP, FLEX.
- Block sources tracked: TEMPLATE / MANUAL / AI / CALENDAR.
- AI **re-plan** endpoint generates a fresh schedule from open tasks + WorkMode preferences.

### Tasks
- Full CRUD with **Today / Week / Overdue / Inbox / All / Done** views.
- P1–P4 priority, due dates, today flag, optional project linkage, subtasks.

### Projects
- Personal & Official projects with status (ACTIVE / PAUSED / ARCHIVED / ABANDONED), inline status changer, milestones, notes, color/emoji.

### Habits, Journal, Dashboard, Daily Plan
- Habits with daily logs, Tiptap-powered Journal entries, Daily Plan API, and a Dashboard with the day's overview.

### Goals, Ideas, Health, Learning
- Goals with horizon (SHORT/MEDIUM/LONG) and category (CAREER/HEALTH/LEARNING/FINANCE/RELATIONS/PERSONAL).
- Ideas inbox.
- Health logs (STEPS, SLEEP, WATER, WORKOUT, WEIGHT, MOOD).
- Learning items (COURSE, BOOK, SKILL, CERTIFICATION) with status tracking.

### AI (Phase 10, PRD §8, ARCHITECTURE §9)
- One gateway (`src/server/ai/gateway.ts`) talks to Perficient Portkey through the OpenAI SDK; tests and local runs use the scripted `fake` provider (`AI_PROVIDER`). Every call is logged in `ai_usage` (counts only).
- Chat at `/chat`: streamed replies, read-only data tools, personas (Coach, Mentor, Tactician). Proposed actions go through the risk tiers: tasks and ideas are saved with Undo, goals wait in Approvals, anything else is dropped.
- Memory: learned from chats (and the journal when "Let AI learn from journal" is on); health, money and family details wait for approval. Managed in Settings → Memory.
- Guardrails: no diagnosis or dosing, no product recommendations; AI text is rendered as plain text.

### Design system
- Sidebar regrouped by domain, shared `PageHeader`, color tokens, readable `Select` (explicit fg/bg + caret), global top loader, skeleton states, hydration-safe date formatting (`en-US` locale pinned).

---

## Data model (Prisma)

Phase 1 schema in [plos-app/prisma/schema.prisma](plos-app/prisma/schema.prisma):

- **Identity**: `users`, `sessions`, `password_reset_tokens` (DATABASE §5); platform: `rate_limits`, `idempotency_keys`
- **Projects → Tasks → SubTasks**
- **Habits → HabitLogs**
- **Journal**, **DailyPlan**
- **Goals**, **Ideas**, **HealthLogs**, **LearningItems**
- **TimeBlock**, **TimeBlockTemplate**

Future phases extend with Persona/ChatSession/ChatMessage, AiUsage/AiCache, Finance, Relations, Reviews.

---

## Local development

**No Docker and no local database** (AGENTS.md §2, ADL #43). On the development PC you run lint, type check, unit tests and builds; everything that needs Postgres (integration and E2E tests, migrations) runs in CI. See [docs/RUNBOOK.md](docs/RUNBOOK.md).

```powershell
cd plos-app
npm ci
npm run lint
npm run typecheck
npm test            # unit tests (no database)
npm run build
```

- Behind the corporate proxy, set `$env:NODE_USE_ENV_PROXY = "1"` before commands that make Node network calls (e.g. `next build` fetching fonts, Playwright browser installs).
- Environment variable **names** are listed in `plos-app/.env.example` (no values). Never point a local `.env*` file at staging or production.

The `postinstall` hook runs `prisma generate` so Vercel always builds against a fresh client.

---

## Deployment (Vercel)

- Agents commit and push to `stage`; the owner opens pull requests from `stage` into `main` (ADL #43, AGENTS.md §3).
- **`main` is the production branch** (ADL #45). Production is `https://life.wishveshujawane.in`, live since 11 Dec 2026, on PLOS's own Vercel account (ADL #57, [docs/RUNBOOK.md](docs/RUNBOOK.md) §10).
- **`stage`** deploys to the stable stage website `https://plosapp-stage.vercel.app`, with its own Supabase `plos-stage` database for testing (RUNBOOK §2). Other branches get throw-away previews without a database.
- Database migrations reach shared databases only through CI (`prisma migrate deploy`), never `prisma db push`. The v1 hosted-migration script is frozen since the v2 baseline (DATABASE.md §17, RUNBOOK §2.3).

---

## Codespaces

In the Codespace `.env.local` use the forwarded HTTPS URL for `APP_URL`, e.g.:

```
APP_URL=https://<codespace-name>-3000.app.github.dev
```

**Stop the Codespace from https://github.com/codespaces (… menu → Stop)** when not in use — closing the browser tab does not stop billing.

---

## Project structure (top level)

```
PLOS/
├─ README.md
├─ PLOS.code-workspace
└─ plos-app/
   ├─ prisma/schema.prisma
   ├─ src/
   │  ├─ app/
   │  │  ├─ (auth)/         login, forgot, reset
   │  │  ├─ (app)/          dashboard, planning, tasks, projects, habits,
   │  │  │                  journal, goals, ideas, health, learning,
   │  │  │                  finance, relations, reviews, chat, settings
   │  │  └─ api/            auth, tasks, projects, habits, journal, ideas,
   │  │                     goals, health, learning, time-blocks,
   │  │                     daily-plan, subtasks, user, me, status
   │  ├─ lib/               http.ts, env.ts, db.ts, dates.ts, money.ts, …
   │  ├─ server/            auth, user, notifications (server-only services)
   │  └─ proxy.ts
   └─ package.json
```

---

## Roadmap (next)

- AI persona / chat sessions, AI usage & cache tables.
- Finance, Relations, Reviews modules.
- E2E tests + CI.
