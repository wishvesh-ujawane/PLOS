# PLOS — Personal Life Operating System

> **PLOS v2 rebuild in progress (Dec 2026).** The source of truth is now the root documents: [PRD.md](PRD.md), [DESIGN.md](DESIGN.md), [ARCHITECTURE.md](ARCHITECTURE.md), [DATABASE.md](DATABASE.md), [API.md](API.md) and [AGENTS.md](AGENTS.md), with the plan in [docs/IMPLEMENTATION-PLAN.md](docs/IMPLEMENTATION-PLAN.md). Where this README disagrees with them, they win. Setup instructions below are being rewritten in Phase 0.4 (no Docker).

PLOS is a personal productivity & life-management web app: time-blocked daily planning, projects & tasks, habits, journaling, goals, health, learning, finance, ideas, relations, and periodic reviews — all in one workspace, with AI-assisted planning.

**Status:** Phase 1 baseline shipped to Vercel. Authentication, planning, and core modules are live; AI re-plan is wired in.

- **Production:** deployed on Vercel (auto-deploys from `main`)
- **Repo:** https://github.com/wishvesh-ujawane/PLOS
- **App code:** [plos-app/](plos-app/)

---

## Tech stack

| Layer            | Choice                                                                          |
| ---------------- | ------------------------------------------------------------------------------- |
| Framework        | Next.js 14.2 (App Router) + TypeScript                                          |
| Styling          | Tailwind CSS + custom design tokens, lucide-react icons                         |
| Auth             | NextAuth v5 (database sessions, Prisma adapter) + custom email/password routes  |
| Password hashing | bcryptjs                                                                        |
| Database         | PostgreSQL via Supabase (pooler + direct URL); Prisma 6 ORM                     |
| State / data     | TanStack Query, Zustand, React Hook Form + Zod                                  |
| Editor           | Tiptap (StarterKit) for rich-text journaling                                    |
| DnD              | @dnd-kit (sortable lists, planning board)                                       |
| Email            | Resend + Nodemailer (transactional)                                             |
| Hosting          | Vercel (prod), GitHub Codespaces (dev)                                          |

---

## Implemented modules

### Authentication
- Email/password **sign in** and **sign up** (first name, last name, email, password) on a single tabbed `/login` page.
- **Forgot password** (`/forgot`) generates a 30-minute single-use reset token; **reset password** (`/reset`) updates the hash, invalidates all existing sessions, and issues a fresh one.
- **Sign out** from Settings clears the cookie and deletes the DB session.
- Removed the magic-link mechanism end-to-end; Google sign-in deferred to a later phase.
- Session strategy is **database** (no JWT). NextAuth has zero providers — auth flows are handled by our own routes, and `auth()` only reads sessions via the Prisma adapter. (This avoids the `UnsupportedStrategy` error NextAuth v5 throws when pairing Credentials with a database strategy.)
- Session cookie name is pinned to `plos.session-token` across all environments so reads and writes always agree (Codespaces HTTPS dev, Vercel prod, local HTTP dev).
- HTTPS detection uses `x-forwarded-proto` → request protocol → `NODE_ENV` fallback, so the `Secure` flag is set correctly behind Vercel/Codespace proxies.
- Middleware checks cookie presence only (fast, Edge-safe); the app layout does the authoritative DB lookup via `auth()` and redirects to `/login?reason=...` with a structured reason banner on failure.

Key files: [plos-app/src/lib/auth.ts](plos-app/src/lib/auth.ts), [plos-app/src/lib/auth.config.ts](plos-app/src/lib/auth.config.ts), [plos-app/src/lib/auth-cookie.ts](plos-app/src/lib/auth-cookie.ts), [plos-app/src/middleware.ts](plos-app/src/middleware.ts).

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

### Design system
- Sidebar regrouped by domain, shared `PageHeader`, color tokens, readable `Select` (explicit fg/bg + caret), global top loader, skeleton states, hydration-safe date formatting (`en-US` locale pinned).

### Developer tools
- `/api/dev/whoami` — dev-only diagnostic endpoint returning cookie presence, DB session lookup, and `auth()` result. Returns 404 in production.

---

## Data model (Prisma)

Phase 1 schema in [plos-app/prisma/schema.prisma](plos-app/prisma/schema.prisma):

- **Auth**: `Account`, `Session`, `VerificationToken`
- **User** (+ `firstName`, `lastName`, `passwordHash`, `workMode`)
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
- Until Phase 3 replaces it, v1 still uses NextAuth variables (`NEXTAUTH_URL`, `NEXTAUTH_SECRET`).

The `postinstall` hook runs `prisma generate` so Vercel always builds against a fresh client.

---

## Deployment (Vercel)

- Agents commit and push to `stage`; the owner opens pull requests from `stage` into `main` (ADL #43, AGENTS.md §3).
- **`main` is the production branch** (ADL #45; the owner switches Vercel from `production-main` per [docs/RUNBOOK.md](docs/RUNBOOK.md) §2.1). Production (`plos.cloud101.in`) stays unchanged until v2 go-live.
- **`stage`** deploys to a stable stage website with its own Supabase `plos-stage` database for testing (RUNBOOK §2). Other branches get throw-away previews without a database.
- Database migrations reach shared databases only through CI (`prisma migrate deploy`), never `prisma db push`. The v1 hosted-migration script is frozen since the v2 baseline (DATABASE.md §17, RUNBOOK §2.3).

---

## Codespaces

In the Codespace `.env.local` use the forwarded HTTPS URL for `NEXTAUTH_URL`, e.g.:

```
NEXTAUTH_URL=https://<codespace-name>-3000.app.github.dev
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
   │  │                     daily-plan, subtasks, user, dev
   │  ├─ lib/               auth.ts, auth.config.ts, auth-cookie.ts, db.ts, …
   │  └─ middleware.ts
   └─ package.json
```

---

## Roadmap (next)

- Google sign-in (OAuth via NextAuth).
- AI persona / chat sessions, AI usage & cache tables.
- Finance, Relations, Reviews modules.
- Email-based password reset delivery (currently returns reset URL inline for dev).
- E2E tests + CI.
