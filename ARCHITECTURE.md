# ARCHITECTURE: PLOS v2

| | |
|---|---|
| **Document** | How PLOS v2 is built: the technical source of truth for coding agents |
| **Inputs** | `PRD.md` (scope, requirements), `DESIGN.md` (UX, design system) |
| **Precedence** | PRD (what) → DESIGN (how it looks/behaves) → ARCHITECTURE (how it's built). Each architectural change is recorded as an ADL in `docs/AGENT-ARCHITECT.md` and reflected here in the same change |
| **Labels** | **MVP** = required for Release 1 · **Future** = deliberately not built now · **AD#** = architecture decision (all resolved, §18) |

---

## 1. Architecture at a glance

**One Next.js application, one Postgres database, one scheduled trigger.** No microservices, queues, caches or separate backend.

```
                         ┌──────────────────────────────────────────────────────────┐
 Browser / installed PWA │  Next.js 16 app on Vercel (Node runtime, region: Mumbai) │
 (owner)  ───HTTPS──────▶│                                                          │
                         │  app/ (pages: Server Components + client islands)        │
 Master Planner SPA      │  app/api/* (route handlers: JSON API)                    │
 (token) ───HTTPS──────▶│  app/api/ext/v1/* (external, token-auth, versioned)       │
                         │  app/api/cron/tick (secret-auth)                         │
 Scheduler (every 15 min)│                                                          │
 ───HTTPS + secret──────▶│  server/  (services, repositories, AI, jobs, imports)    │
                         └───────┬───────────────┬──────────────┬──────────────┬────┘
                                 │ Prisma (TLS)  │ HTTPS        │ HTTPS        │ HTTPS
                          ┌──────▼──────┐ ┌──────▼──────┐ ┌─────▼─────┐ ┌──────▼──────┐
                          │ Supabase    │ │ Perficient  │ │ Resend    │ │ Web Push    │
                          │ Postgres +  │ │ Portkey     │ │ (email)   │ │ services    │
                          │ Storage     │ │ (AI gateway)│ │           │ │ (FCM, etc.) │
                          └─────────────┘ └─────────────┘ └───────────┘ └─────────────┘
```

| Concern | MVP choice | Why it's the simplest reliable option |
|---|---|---|
| App | Single Next.js monolith (refactored in place, D1) | One deployable, one language, server and UI share types and validation schemas |
| Data | One Postgres database (Supabase), Prisma | Already in use; relational data with strong integrity needs |
| Background work | One 15-minute "tick" endpoint + Next.js `after()` for post-response work | No queue infrastructure; every job is a "due check" that's safe to repeat |
| AI | One gateway (Portkey) behind an internal interface | One integration point; other providers stay pluggable (D5) |
| Files | Supabase Storage, private bucket | Same vendor as the database; signed URLs |
| Notifications | Resend (email) + Web Push (VAPID) | No native app needed for MVP (D8) |

**R3 (PRD D15):** the Android app (§19) is a second client of the same API, over HTTPS with its own bearer session. It adds no server component: the server stays one Next.js app and one database.

---

## 2. Tech stack

### 2.1 Runtime and framework
| Layer | Choice | Reasoning |
|---|---|---|
| Runtime | **Node.js 24 LTS** | Current LTS, supported by Vercel |
| Framework | **Next.js 16 (App Router)**, TypeScript 5 (strict) | Upgrade from 14 (D2). Server Components for fast first paint (Board ≤2 s); route handlers for the JSON API; `after()` for post-response work |
| UI | **React 19** | Required by Next.js 16 |
| Styling | **Tailwind CSS 4**, configured in CSS through the DESIGN.md design tokens | Tokens become CSS variables; dark by default, light when the owner picks it (`data-theme` set on the server, ADL #51) |
| Accessible primitives | **Radix UI** (only: Dialog, Popover, DropdownMenu, Tabs, Tooltip) | Focus trapping, keyboard support and ARIA done correctly; unstyled, so DESIGN.md controls the look |
| Server state (client) | **TanStack Query 5** | Already used; caching, instant updates with rollback, retries |
| Forms | **Controlled React state + Zod 4** | The same Zod schemas validate on client and server; field errors come back in the API envelope (`fields`). React Hook Form was dropped as unused (10 Dec 2026) |
| Rich text | **Tiptap 3** (StarterKit) | Already used for the journal; stores JSON, never raw HTML |
| Reordering | **Move up / Move down buttons** | Keyboard-first (DESIGN §11.1); no drag-and-drop library (dnd-kit was dropped as unused, 10 Dec 2026) |
| Command palette | **cmdk** | Already used |
| Toasts | **sonner** | Already used; configured to DESIGN §8.14 |
| Icons | **lucide-react** | DESIGN §5 |
| Dates | **In-house helpers in `src/lib/dates.ts`** | All business dates are calculated in Asia/Kolkata (PRD §9). IST has a fixed +05:30 offset and no DST, so no time-zone library is needed (date-fns was dropped as unused, 10 Dec 2026) |
| Charts | **Small in-house SVG components** (line, bar, stacked bar, sparkline) | DESIGN allows only 4 simple chart types; a chart library adds weight and styling we would fight |

### 2.2 Server and data
| Layer | Choice | Reasoning |
|---|---|---|
| Database | **PostgreSQL (Supabase)**, region Mumbai (`ap-south-1`) | Already in use; Vercel functions are placed in the same region (`bom1`) |
| ORM | **Prisma 7 (latest stable 7.x, not the 8.x release candidate)** with the `pg` driver adapter | Upgrade from 6 (D2); typed queries; migrations |
| Password hashing | **bcryptjs** (cost 12) | Already used; pure JS, works on Vercel |
| Sessions | **In-house session module** (database-backed, opaque token) (AD3) | v1 already runs its own login, reset and logout routes; NextAuth only read sessions and caused known issues. Removing it removes a beta dependency |
| AI client | **openai** SDK pointed at the Portkey base URL | Same proven pattern as `InterviewPrep/src/server/ai/portkey.ts` |
| Email | **resend** SDK | Already used |
| Push | **web-push** (VAPID) | The standard, minimal Web Push library |
| Storage | **Supabase Storage REST API via `fetch`** (server-side only, `src/server/storage`) | Signed upload/download URLs; the service-role key never reaches the browser |
| CSV | **In-house strict parser** for the Finance Clarity contract (PRD §7.9.1) | The format is narrow and fully specified; the parser must report exact row/column errors; covered by exhaustive tests |
| `server-only` | Marker package | Build fails if server code is imported into the browser bundle |

### 2.3 Tooling
| Tool | Use |
|---|---|
| ESLint 9 (flat config) + `eslint-config-next` + import-boundary rules | Lint + layer boundaries (§3.1) |
| Prettier | Formatting |
| Vitest | Unit and integration tests |
| Playwright + @axe-core/playwright | End-to-end + accessibility tests |
| dotenv-cli | Loading a specific env file for Prisma/test scripts |
| GitHub Actions | CI (§15) |

### 2.4 Dependency changes from v1
| Action | Packages |
|---|---|
| **Remove** | `next-auth`, `@auth/prisma-adapter` (replaced by the session module) · `nodemailer` (Resend only) · `canvas-confetti` (DESIGN forbids celebration animations) · `@vercel/analytics` (PRD: no third-party analytics) · `zustand` (React state/context is enough for the UI state left) · `lru-cache` (in-memory state doesn't survive serverless; rate limits move to the database) · `gray-matter` (personas become TypeScript constants) · `slugify` (small helper) · *10 Dec 2026, unused:* `@dnd-kit/*`, `react-hook-form`, `@hookform/resolvers`, `date-fns`, `@date-fns/tz`, `@types/bcryptjs` (bcryptjs 3 ships its own types) |
| **Add** | `openai`, `web-push`, the 5 Radix packages above, `@prisma/adapter-pg`, `pg`, `server-only`, `vitest`, `@axe-core/playwright`, `prettier` (Supabase Storage is called over its REST API with `fetch`, so `@supabase/supabase-js` isn't needed) · *2 Jan 2027:* `unpdf` (reads the text of PDFs on the server; owner approval O-1, ADL #72) |
| **Upgrade** | `next` 16, `react`/`react-dom` 19, `tailwindcss` 4, `prisma`/`@prisma/client` 7, `eslint` 9, `@types/*` |
| **Rule** | Any new dependency needs a reason in its pull request and must not duplicate something already in this list |
| **Android app** | `plos-mobile` has its own `package.json`; its dependencies are listed in §19.2. `plos-app` gains none for R3 |

---

## 3. Application architecture

### 3.1 Layers
```
app/ (routes)            → thin: auth check, input parsing, call a service, shape the response
features/<module>/       → client UI for a module: components, TanStack hooks, form schemas
server/<module>/         → business logic (service) + data access (repository)
server/{ai,imports,jobs,notifications,auth}/ → cross-cutting server capabilities
lib/                     → pure shared utilities (env, errors, money, dates, http envelope, logger)
components/{ui,layout}/  → design-system primitives and the app shell (no business logic)
```

| Layer | May import | Must not import |
|---|---|---|
| `app/` pages (Server Components) | `server/*` services, `features/*`, `components/*`, `lib/*` | Repositories directly, Prisma |
| `app/api/*` route handlers | `server/*` services, `lib/*` | Repositories directly, Prisma, `features/*` |
| `features/*` (client) | `components/*`, `lib/*` (browser-safe only), shared Zod schemas | `server/*`, Prisma, secrets |
| `server/<module>/service` | Its own repository, other modules' **services**, `server/ai`, `lib/*` | Another module's repository; `features/*` |
| `server/<module>/repo` | `lib/db` (Prisma) | Anything in `app/` or `features/` |
| `components/*` | `lib/*` (browser-safe) | `server/*`, `features/*` |

Every file under `server/` starts with the `server-only` marker. ESLint import-boundary rules enforce the table in CI.

One exception: `components/layout` may compose features (CommandPalette, MobileNav, Sidebar, CaptureForm).

### 3.2 Frontend architecture
- **Reading data:** Server Components load a page's first data by calling services directly (no HTTP hop). The Board uses one aggregated `getBoard(userId, date)` call (PRD NFR: one request).
- **Interactive regions** are client components with TanStack Query hooks. A page's server component fills their cache through `<Prefetched>` (`src/server/prefetch.tsx`: TanStack `HydrationBoundary`, values passed through JSON so they match the API's wire format, keys from `queryKeys` in `lib/query.ts`). A `loading.tsx` streams the shell and skeleton first, and the filled-in page follows in the same response. The hook's query function calls the matching `GET /api/<module>/…` endpoint for refreshes, and if a prefetch fails the client simply fetches. *Done for the Board (10 Dec 2026: ready in ~1.2 s instead of ~3.1 s on emulated 4G with a 4× slower CPU); other pages still fetch after hydration.*
- **Changing data:** client components call `POST/PATCH/DELETE /api/<module>/…` through TanStack Query mutations, with instant updates and rollback (DESIGN §11.1), then invalidate the affected query keys. Server Actions are **not** used, so there's one way to change data that the web app and the future mobile app can share.
- **UI-only state** (sheet open, command palette, capture draft): React state/context only.
- **Rendering mode:** every page under `(app)` is rendered per request (it's personal data); nothing personal is statically cached. On back-and-forth navigation the browser reuses a visited page's server payload for 30 s (`experimental.staleTimes.dynamic`, matching TanStack Query's 30 s freshness); it lives only in that tab's memory. Icons, manifest and robots are cached for a day; `/_next/static` is immutable; `sw.js` is never cached.
- **PWA:** web app manifest (`app/manifest.ts`) + a minimal service worker (`public/sw.js`) that handles **only** `push` and `notificationclick` in MVP. Offline Board caching is Future (R2).
- **Time zone:** all date logic goes through `lib/dates` (IST). Client and server render dates with the same IST formatter to avoid hydration mismatch.

### 3.3 Backend architecture
- **Services** own business rules, transactions and the user boundary. Every public service function takes `userId` (from the authenticated context) as its first argument.
- **Repositories** are the only place Prisma is used. Every query on user-owned data includes `userId` in its `where` clause. No function exists that reads user-owned rows without one.
- **Cross-module calls** go service → service (e.g. `finance` service calls `goals.service.updateMeasure`). Never service → another module's repository.
- **Transactions:** imports (all-or-nothing), approving AI actions, the review finalisation, and daily-plan creation run in a single database transaction.
- **Post-response work** (memory extraction after a chat turn or journal save, re-ranking after an import) runs in Next.js `after()`, so the user's request isn't slowed down. If it fails, it is logged and retried on the next tick (§5.6).

### 3.4 Module inventory (server)
`auth`, `user` (profile, routine, settings), `pillars`, `board`, `tasks`, `projects`, `goals`, `habits`, `inbox` (capture, import, sorting), `notes` (the Library), `attachments` (photos and PDFs on inbox and Library items), `search` (read-only, over every module's records), `journal` (daily entry + rich journal), `links` (related items), `planning`, `reviews`, `finance`, `businesses`, `health`, `relations`, `learning`, `approvals`, `memory`, `chat`, `ranking`, `nudges` (detectors), `notifications`, `tokens`, `imports`, `ai`, `jobs`, `data` (export/restore/delete).

---

## 4. Folder structure

```
PLOS/
├─ PRD.md · DESIGN.md · ARCHITECTURE.md · README.md
├─ docs/AGENT-ARCHITECT.md                  # ADL log
├─ .github/workflows/ci.yml · mobile.yml    # mobile.yml: Android app checks + signed APK (§19.9)
├─ plos-mobile/                             # Android app (R3); layout in §19.1
└─ plos-app/
   ├─ prisma/
   │  ├─ schema.prisma
   │  ├─ migrations/                        # new baseline (D11), then one migration per change
   │  └─ seed.ts                            # FAKE data only (PRD principle 6)
   ├─ public/
   │  ├─ sw.js                              # push + notificationclick only
   │  └─ icons/
   ├─ src/
   │  ├─ proxy.ts                           # Next 16 proxy (was middleware): cookie presence + security headers
   │  ├─ app/
   │  │  ├─ layout.tsx · manifest.ts · globals.css (tokens)
   │  │  ├─ (auth)/login · forgot · reset
   │  │  ├─ (app)/layout.tsx                # requireUser() + app shell
   │  │  ├─ (app)/onboarding · board · pillars/[slug] · tasks · planning · projects/[id]
   │  │  │        goals · habits · inbox · library · journal · finance/(tabs) · finance/import
   │  │  │        businesses/[id] · health · relations · learning · reviews/[id]
   │  │  │        approvals · chat · settings/(sections)
   │  │  └─ api/
   │  │     ├─ auth/{sign-in,sign-up,sign-out,forgot,reset}
   │  │     ├─ <module>/…                   # internal JSON API, one folder per module
   │  │     ├─ ext/v1/ingest/planner        # external, token-auth, versioned
   │  │     ├─ ext/v1/auth/{sign-in,sign-out}        # Android app sign-in (bearer session, §7.1a)
   │  │     ├─ ext/v1/app/android/{latest,download}  # Android app updates (§19.8)
   │  │     └─ cron/tick                    # scheduler entry point
   │  ├─ features/<module>/
   │  │  ├─ components/                     # module UI
   │  │  ├─ hooks.ts                        # TanStack query/mutation hooks + query keys
   │  │  └─ schemas.ts                      # Zod schemas shared by client and server
   │  ├─ server/
   │  │  ├─ <module>/service.ts · repo.ts · (rules.ts, detectors.ts as needed)
   │  │  ├─ auth/ session.ts · password.ts · rate-limit.ts · require.ts · tokens.ts
   │  │  ├─ ai/
   │  │  │  ├─ gateway.ts                   # complete()/stream(); model routing; usage logging
   │  │  │  ├─ providers/ portkey.ts · openai.ts · anthropic.ts · gemini.ts · ollama.ts · fake.ts
   │  │  │  ├─ context.ts                   # context builder + data minimisation
   │  │  │  ├─ actions/ registry.ts · risk.ts · apply.ts · undo.ts
   │  │  │  ├─ tools/                       # read-only data tools for chat
   │  │  │  ├─ prompts/                     # versioned prompt templates per feature
   │  │  │  └─ guardrails.ts                # health/finance output checks
   │  │  ├─ imports/ finance-clarity/{csv.ts, v1.ts, v2.ts, classify.ts} · planner/ · lifeboard/ · profile/
   │  │  ├─ notifications/ dispatcher.ts · email.ts · push.ts · fcm.ts · templates/
   │  │  ├─ app-updates/ service.ts         # the only code that calls GitHub Releases (§19.8)
   │  │  └─ jobs/ tick.ts · morning.ts · evening.ts · weekly.ts · upkeep.ts
   │  ├─ components/ ui/ (Button, Card, ListRow, Badge, Dialog, Sheet, …) · layout/ (Sidebar, TabBar, TopBar, Palette)
   │  └─ lib/ env.ts · db.ts · errors.ts · http.ts · money.ts · dates.ts · logger.ts · ids.ts
   ├─ tests/
   │  ├─ integration/                       # services/routes against a real test database
   │  ├─ e2e/                               # Playwright journeys
   │  └─ fixtures/                          # fake CSVs, planner JSON, Life-Board JSON (made up)
   ├─ vitest.config.ts · playwright.config.ts · eslint.config.mjs · prisma.config.ts
   └─ .env.example                          # names + comments only, no values
```

Unit tests sit next to the code they test (`*.test.ts`). Fixtures contain made-up data only.

---

## 5. Data flow

### 5.1 Page load (example: Board)
1. `proxy.ts`: no session cookie → redirect to `/login?callbackUrl=…`.
2. `(app)/layout.tsx` → `requireUser()` checks the session against the database (the authoritative check) → otherwise redirect to `/login?reason=expired`.
3. `board/page.tsx` (Server Component) → `board.service.getBoard(userId, todayIST)`. This reads, in parallel: alerts (stored nudges), daily entry, ranked items (stored ranking + rule-based fallback), approvals count, pillar statuses, focus, visions, key dates and the current time block.
4. HTML is streamed: `board/loading.tsx` shows the shell and skeleton at once, then the Board arrives in the same response with its data already in the TanStack Query cache (`<Prefetched>`, §3.2). Focus, visions and the approvals panel come from the same aggregate, so the browser doesn't ask for them again.
5. **AI never blocks this path.** AI-written reasons come from the stored ranking; if they're missing, a rule-based reason is shown.

### 5.2 Changing data (example: complete a task)
Client mutation (shown done straight away) → `PATCH /api/tasks/:id` → `requireUser` + origin check → Zod validation → `tasks.service.complete(userId, id)`. The service, in one transaction:
- updates the task and any linked time block;
- if the task repeats, creates the next one;
- writes the activity record.

Then: response envelope → client invalidates `['tasks']` and `['board']` → `after()` re-ranks Today.

### 5.3 Finance Clarity CSV import
1. `POST /api/imports/finance-clarity` (multipart, ≤4 MB, (AD4)).
2. The server:
   - checks the size and the UTF-8 encoding, and strips the BOM;
   - detects the version from the header row;
   - parses the CSV (quoting, `""`, line breaks inside cells, formula-guard removal);
   - validates every row (FR-FIN-01a), classifies rows (FR-FIN-01b), applies saved mappings, and computes fingerprints and duplicates;
   - creates an `ImportBatch` (status `PREVIEW`, the parsed rows in a JSON column, expiry 24 h, content hash). **The raw file is not stored.**
3. The client shows the preview and the mapping step (DESIGN §9.5). Mapping edits → `PATCH /api/imports/:batchId/mappings` (saved as `finance_category_aliases` rows, and the batch preview is recomputed).
4. `POST /api/imports/:batchId/confirm`, in one transaction:
   - re-checks that every row is valid and mapped;
   - inserts only the transactions that are new by fingerprint;
   - sets the batch to `APPLIED` with row counts and totals, and **clears the parsed-row JSON**.
   - Any failure rolls back the whole import.
5. `after()`: run the finance detectors → nudges; re-rank.

### 5.4 Master Planner direct sync
1. The planner SPA sends `POST /api/ext/v1/ingest/planner` with the header `Authorization: Bearer plos_pat_…` and the backup JSON.
2. CORS: the preflight is answered only for origins registered on an active token with `import:planner` scope.
3. The server:
   - finds the token by its hash; checks it isn't revoked, has the right scope, and that the request `Origin` matches the token's allowed origin;
   - checks the size (≤1 MB) and validates the body with the planner Zod schema (the same schema as file upload);
   - computes the content hash. **Same hash as the latest snapshot → returns `{ ok: true, data: { status: "unchanged" } }`.**
   - Otherwise, in one transaction: an `ImportBatch` with source `PLANNER_SYNC` + a new `PlannerSnapshot` with holdings, liabilities, plan lines and goals.
   - updates the token's last-used time.
4. The response envelope is shown inside the planner. `after()`: goal measures, budget vs actual, detectors.
5. The file-upload fallback (`/finance/import`) uses the same service with source `PLANNER_JSON`.

### 5.5 Chat turn (AI)
1. `POST /api/chat/sessions/:id/messages` → save the user message (a new chat takes its title from it).
2. `ai/context` builds the context: pinned + profile memories, memories most relevant to the detected pillar(s) (keyword detection; health memories only when the question is about health), routine, focus, pillar scores, the About me profile. Data minimisation rules apply (§9.4).
3. `ai/gateway.stream({ feature: "chat", size: "large", tools: readOnlyTools })`. Text and tool calls both stream; after each round of tool calls the results are added and the model is called again. The loop is limited to **3 tool calls** per turn. Tools are read-only, scoped to the user, and run on the server.
4. The reply streams to the client (server-sent events from the route handler). The closing ` ```actions ` block (§9.3) is held back and never shown.
5. The final structured `actions[]` are validated → `actions/risk` assigns a tier **in code** → Tier 0/1 applied through the normal services + `AiAction` record; Tier 2 → `AiAction` with status PENDING; Tier 3 → dropped and logged. Chat actions in the registry: `task.create`, `idea.create` (tier 1 unless sensitive), `goal.create` and `habit.create` (tier 2).
6. The reply passes the guardrails (§9.8) and the assistant message is saved (chips are read from `ai_actions`, usage is in `ai_usage`) → `after()`: memory extraction from the user's message (§9.6). A failed reply is saved with its error code and can be retried.

### 5.6 Scheduled work (tick)
The scheduler calls `POST /api/cron/tick` every 15 minutes (AD1, Supabase `pg_cron`; 15 rather than 5 to stay within the Vercel Hobby CPU allowance, §16.4). `jobs/tick` checks the secret, then for each user runs every job that is *due* according to the user's IST settings:
- morning brief (`morning`: detectors, ranking, AI wording, brief; from 6:00 AM);
- nightly About me rewrite (`profile`, from 2:00 AM, only with the AI on);
- idle chats (`chat_archive`, daily from 3:00 AM): unpinned chats unused for 120 days are archived, never deleted (F2);
- weekly review draft (`review_draft`, Sundays from 5:00 PM, only with the AI on: starts the week's review if needed and writes its AI draft);
- missed doses (`doses`, hourly: unrecorded medicine times older than 2 hours become `MISSED`);
- notification dispatch (`notify`, every tick: morning brief, evening check-in prompt, weekly review, medicines, checkups, key dates, approvals older than 24 h; API §7.17);
- daily upkeep (memory expiry and merge, retention purges, expiring stale approvals and import previews, reading attached PDFs whose `after()` read was lost);
- retrying failed `after()` work.

Each job claims a `JobRun` row with a unique key (e.g. `morning:{userId}:{date}`). A key that already exists means the job is skipped, so ticks are safe to repeat and never send duplicates.

### 5.7 Notification delivery
1. The dispatcher builds the due notifications and inserts a `NotificationLog` row per channel with a unique key (`type:refId:slot:channel`).
2. **Push:** `web-push` sends to each active `PushSubscription`. A 404/410 response deactivates that subscription; other failures are counted.
   - **Android app devices** (`kind = FCM`, R3): the server sends only `APPROVALS_WAITING` and `TEST`, through Firebase Cloud Messaging. The other six types are scheduled on the phone itself (§19.6), so nothing is sent for them and an active Android device seen in the last 7 days (`last_seen_at`, set each time the app registers) counts as reached; after that email takes over.
3. **Email:** via Resend when email is on for the type, or as the fallback when push is on but reached no device (none active, 404/410, or another failure). Email failures that may pass later (timeout, 429, 5xx) are retried by later ticks, 3 attempts in all; push isn't retried. Quiet hours are respected (medicine reminders are exempt).
4. Payloads contain no money amounts, health values or other people's details. They carry a title, a short neutral line and a deep link (PRD FR-NOT-03).

---

## 6. Database interaction

### 6.1 Connection
| Purpose | URL | Notes |
|---|---|---|
| App runtime (Vercel functions) | `DATABASE_URL` → Supabase pooler, **transaction mode** (port 6543), `sslmode=require` (encrypted; the certificate is checked only with `sslmode=verify-full`). `channel_binding=require` (Neon) turns on SCRAM-SHA-256-PLUS in the `pg` pool, so a man in the middle can't relay the login | One Prisma client per function instance (stored on a global so dev reloads don't create new ones); small pool (`connection_limit` 1–3 per instance) |
| Migrations, seeds, Prisma Studio | `DIRECT_URL` → direct connection (port 5432) | Used only by the Prisma CLI in CI or by the owner locally |

### 6.2 Schema and migrations
- **Fresh baseline** (D11, PD1): a new `migrations/0001_baseline` that squashes the v1 schema and adds RLS and the `REVOKE`s; each module pass then migrates its tables to the v2 design (DATABASE §17.1). `prisma db push` is **not** used against shared databases any more.
- Every schema change is a reviewed migration. Production changes are **backward-compatible ("expand → contract")**: add new columns/tables first, deploy code that uses them, and remove old ones in a later migration. This lets a migration run before or after the matching deploy without breaking anything.
- **Naming:** models in PascalCase, tables mapped to snake_case plural; every user-owned model has `userId` (indexed, cascade on user delete), `createdAt` and `updatedAt`.
- **Types:**
  - money `Decimal(12,2)`, serialised as strings;
  - calendar dates `@db.Date`, meaning IST;
  - times of day as minutes from midnight (integers);
  - enums for closed sets (classes, tiers, statuses).
- **Uniqueness that enforces repeat-safety:**

| Table | Unique key |
|---|---|
| `FinanceTransaction` | (`userId`, `fingerprint`) |
| `PlannerSnapshot` | (`userId`, `contentHash`) |
| `JobRun` | (`key`) |
| `NotificationLog` | (`key`) |
| `HabitLog` | (`habitId`, `date`) |
| `DailyEntry` | (`userId`, `date`) |
| `PillarStatus` | (`userId`, `pillarId`) |

### 6.3 Query rules
- Only repositories use Prisma. They return plain typed objects, not Prisma internals.
- Lists use cursor pagination (`take` 50), ordered by a stable key.
- The Board and dashboards use a few aggregate queries run in parallel, not one query per row (N+1).
- Writes that span several tables use `prisma.$transaction`.
- No raw SQL, except reviewed, parameterised queries for aggregates Prisma can't express. Those live in the repository with a comment explaining why.

### 6.4 Supabase-specific protections
- **Row Level Security is enabled on every table with no policies.** The app connects as the database owner through Prisma and isn't affected. Supabase's automatic REST/GraphQL APIs (the `anon`/`authenticated` roles) can read nothing. This is added in the baseline migration and checked in CI.
- The Supabase anon key is **not used** anywhere. The service-role key is server-only and used only for Storage.
- The Storage bucket `plos-private` is private. Uploads use signed upload URLs (60 s) created by the server after an auth check; downloads use signed URLs (1 h). Object paths are `{userId}/{kind}/{id}` (`vision`, `files`). A signed upload can't cap the size, so the stored size and the type (from the first bytes) are checked before a path is saved.

### 6.5 Retention jobs (daily upkeep)
| What | Rule |
|---|---|
| Import previews | Parsed-row JSON cleared after 24 h or once applied |
| Nudges | Deleted 14 days after expiry |
| `AiAction` | Kept 12 months |
| Sessions, reset tokens | Deleted when expired |
| `RateLimit` rows | Deleted when older than their window |
| Pending approvals | Marked EXPIRED after 7 days |
| Unused files | `{userId}/files/` objects older than 24 hours without an `attachments` row are removed; nothing when the folder can't be listed completely |
| Unread PDFs | Up to 10 attached PDFs older than 10 minutes without text are read (≤60 s a run); `FAILED` after 3 tries |

---

## 7. Authentication and authorisation

### 7.1 Authentication (owner)
| Item | Rule |
|---|---|
| Sign-up | Only allowed while there are **0 users** (D3). After that the endpoint returns `FORBIDDEN` and the UI hides the tab |
| Password | Minimum 12 characters; bcrypt cost 12; checked against a short built-in list of common passwords |
| Sign-in | Email + password; the same generic error for an unknown email or a wrong password; rate limit 5 failures per 15 min per (email, IP) and 20 per IP, stored in the `RateLimit` table |
| Session | A 256-bit random token in cookie `plos_session` (`HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`). The database stores only its SHA-256 hash, plus expiry, user agent and the time it was last seen |
| Lifetime | 30 days; renewed automatically when less than 15 days remain and the user is active |
| Sign-out | Deletes the session row and clears the cookie |
| Password reset | An email (Resend) containing a single-use token. Only its hash is stored, and it's valid for 30 min. A successful reset deletes **all** of the user's sessions and starts a new one. The reset request always answers "If the account exists, an email was sent" |
| Removed from v1 | NextAuth, `RESET_SECRET` gate (ADL #36), magic links, dev-only login/credentials routes (`/api/dev/*`) are deleted from production builds |

### 7.1a Android app sessions (R3, ADL #55)
The Android app can't use a cookie, so it signs in to the same session module and receives the token itself.

| Item | Rule |
|---|---|
| Sign-in | `POST /api/ext/v1/auth/sign-in` with email and password. The same checks, generic error and rate limits as web sign-in. The response carries the token **once** |
| Token | `plos_ms_` followed by a 256-bit random value. The database stores only its SHA-256 hash, in `sessions` with `kind = MOBILE` (web sessions are `kind = WEB`) |
| Sent as | `Authorization: Bearer plos_ms_…` on every request, with `X-PLOS-Client: android/<versionCode>` |
| Lifetime | 30 days, renewed on the server when less than 15 days remain and the app is active. The token itself doesn't change |
| On the phone | Kept only in Android Keystore-backed storage (`expo-secure-store`), together with the owner's id, email, name and theme so the app opens signed in without a connection. Never in the local database, logs or backups |
| Sign-out | `POST /api/ext/v1/auth/sign-out` deletes the session row; the app then erases its saved data. Offline, the phone is signed out anyway: the token is erased, and the server's row expires or goes with the next password change |
| Lost phone | Changing or resetting the password on the web deletes every other session, which signs the phone out. There is no separate device list |
| Password reset | The existing email flow. "Forgot password?" in the app opens the website's `/forgot` page in the browser, and the emailed link opens the web reset page |

### 7.2 Request authentication
| Caller | Mechanism | Checked by |
|---|---|---|
| Owner (pages) | Session cookie | `proxy.ts` (cookie present, fast redirect) + `requireUser()` in `(app)/layout.tsx` (database check) |
| Owner (API) | Session cookie | `requireUser()` at the start of **every** route handler (the route-handler wrapper does this unless the route is explicitly marked public) |
| Owner (Android app, R3) | `Authorization: Bearer plos_ms_<token>` (§7.1a) | The same wrapper and the same `auth: "session"` routes. The session's `kind` must match how it arrived: a `MOBILE` session is accepted only as a bearer, a `WEB` session only as a cookie, and a request carrying both is refused. A bearer request without a supported `X-PLOS-Client` version gets `UPGRADE_REQUIRED` (§19.4) |
| Master Planner | `Authorization: Bearer plos_pat_<id>_<secret>` | `requireToken(scope)`: finds the token by id, compares an HMAC-SHA-256 of the secret (keyed with `APP_SECRET`), checks scope, revocation and allowed origin. **Token routes never accept cookies; cookie routes never accept access tokens** (the Android app's bearer session, above, is a session and not an access token) |
| Scheduler | `Authorization: Bearer <CRON_SECRET>` | `requireCron()`, a constant-time comparison |
| Public | — | Only `/login`, `/forgot`, `/reset`, `/api/auth/*`, `manifest`, `sw.js`, static assets |

### 7.3 Authorisation
- **Ownership:** the authenticated `userId` is the only source of identity. IDs in the URL or request body are always looked up **together with** `userId`. A row that doesn't belong to the user returns `NOT_FOUND`, never `FORBIDDEN`, so its existence isn't revealed.
- **Token scopes:** `import:planner` (MVP); later `import:finance`, `read:*`. Each external route declares its required scope.
- **AI permissions:** tiers are decided by `server/ai/actions/risk.ts` from the action type and payload (PRD §8.4). The model's output never sets its own tier. Tier-3 action types are not in the action registry at all.
- **Scheduler:** can only call jobs; jobs use the same services and create approvals instead of applying Tier-2 actions.

### 7.4 CSRF and browser protections
- `SameSite=Lax` cookies, **plus** a check on every cookie-authenticated request that isn't a GET: the `Origin` header must equal `APP_URL`; otherwise `FORBIDDEN`.
- Bearer-session requests from the Android app skip the origin check: a bearer token is never attached by a browser on its own, so another site can't ride on it. They are never given a cookie. The exemption applies only to a request that carries no session cookie: a cookie always needs its `Origin`, whatever else is sent.
- **Security headers** set in `proxy.ts`/`next.config`:

| Header | Value |
|---|---|
| `Content-Security-Policy` | `default-src 'self'`; images from self, `data:`, `blob:` and the Supabase Storage host; `connect-src 'self'` plus the Storage host (signed image uploads go straight from the browser); `frame-ancestors 'none'`; nonces for scripts |
| `Strict-Transport-Security` | Long `max-age`, `includeSubDomains` |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | Camera and location off; microphone for PLOS's own pages only, for speaking a capture (ADL #64) |

### 7.5 Authentication verification checklist (AD3)
The in-house module is accepted only when **every** case below has an automated test that passes. Step 0 (§16.3) isn't complete until it does.

| # | Case | Expected | Test level |
|---|---|---|---|
| 1 | Sign-up with 0 users | Account created, session started, redirected to onboarding | Integration + E2E |
| 2 | Sign-up when a user exists | `FORBIDDEN`; the sign-up tab is hidden | Integration + E2E |
| 3 | Two sign-ups sent at the same moment with 0 users | Exactly one succeeds (enforced inside a database transaction / unique check) | Integration |
| 4 | Sign-in with the correct password | Session row created (hash only); cookie set with `HttpOnly`, `Secure` (in production), `SameSite=Lax`, `Path=/`, 30-day expiry | Integration + E2E |
| 5 | Wrong password / unknown email | The same generic error and similar response time (a dummy bcrypt comparison is run for unknown emails) | Integration |
| 6 | 6th failed attempt within 15 min (same email + IP) | `RATE_LIMITED` with a retry time; a correct password is also refused until the window passes | Integration |
| 7 | Request with no cookie / a made-up token / an expired session | Pages redirect to `/login?reason=expired`; APIs return `UNAUTHENTICATED`; an expired row is removed | Integration + E2E |
| 8 | Session within 15 days of expiry, used | Expiry extended to 30 days; the cookie re-issued | Integration |
| 9 | Sign-out | Session row deleted; cookie cleared; the old token no longer works | Integration + E2E |
| 10 | Several devices | Each has its own session; signing out on one leaves the others active | Integration |
| 11 | Forgot password (existing or unknown email) | The same response; an email (captured in tests) only for the existing account; only the token's hash is stored | Integration |
| 12 | Reset with a valid token | Password changed; **all** sessions deleted; a new session started; the token can't be used again | Integration + E2E |
| 13 | Reset with an expired / used / made-up token | `VALIDATION_FAILED` ("This link has expired. Request a new one."); nothing changes | Integration |
| 14 | Password policy | <12 characters or a common password is rejected with a field error | Unit + Integration |
| 15 | Cookie-authenticated request that isn't a GET, with a missing or foreign `Origin` | `FORBIDDEN` | Integration (auth sweep) |
| 16 | Every non-public route without a session | 401 (automatic route sweep, §15) | Integration |
| 17 | Token routes sent a session cookie only / cookie routes sent a token only | Rejected | Integration |
| 18 | Session token stored in the database | Only the SHA-256 hash; the raw token never appears in the database or logs | Integration + log redaction test |
| 19 | Paste and password managers | Login fields allow paste and use the correct `autocomplete` values (WCAG 3.3.8) | E2E |
| 20 | Return to the original page after login | `callbackUrl` honoured **only** for paths on the same site (no open redirect) | Integration + E2E |
| 21 | Android sign-in with the correct password (R3) | A `MOBILE` session row (hash only); the token is returned once and no cookie is set | Integration |
| 22 | Android sign-in: wrong password, unknown email, 6th failure | Same generic error and rate limits as cases 5 and 6 | Integration |
| 23 | A `MOBILE` token sent as the cookie / a `WEB` token sent as a bearer / a cookie and a bearer together | `UNAUTHENTICATED` in all three | Integration |
| 24 | Bearer request that isn't a GET, with no `Origin` header | Accepted (the origin check applies to cookies only); the same request with a cookie is still `FORBIDDEN` | Integration (auth sweep) |
| 25 | Bearer request with a missing, malformed or too-old `X-PLOS-Client` | `UPGRADE_REQUIRED`; the app's sign-in, sign-out and update endpoints still answer | Unit + Integration |
| 26 | Android sign-out; password reset or change on the web | The `MOBILE` session row is deleted; the old token no longer works | Integration |
| 27 | Access-token and cron routes sent a `plos_ms_` bearer | Rejected | Integration |

After the checklist passes, a security review of the auth module is done before release.

---

## 8. API architecture

### 8.1 Surfaces
| Surface | Path | Auth | Versioning | Consumers |
|---|---|---|---|---|
| Internal API | `/api/<module>/…` | Session cookie, or the Android app's bearer session (§7.1a) | Unversioned. The web client ships in the same deployment. The Android app is installed separately, so the server keeps a minimum supported app version and changes stay expand → contract (§19.4) | PLOS web app; Android app (R3) |
| External API | `/api/ext/v1/…` | Personal access token (scoped); the Android sign-in and update endpoints use the bearer session | Versioned. Breaking changes need `v2` | Master Planner (MVP); Android app sign-in and updates (R3); Finance Clarity sync, MCP server (Future) |
| Jobs | `/api/cron/tick`, `/api/cron/backup-recorded` | Cron secret | — | Supabase `pg_cron` scheduler; backup workflow |
| Auth | `/api/auth/*` | Public (rate-limited) | — | Login pages |

### 8.2 Conventions
- **Style:** resource-oriented JSON over HTTPS.
  - `GET` lists/reads; `POST` creates or performs a named action (`/tasks/:id/complete`, `/approvals/:id/approve`, `/imports/:id/confirm`); `PATCH` partial update; `DELETE` delete.
  - No GraphQL, no tRPC.
- **Envelope** (all JSON responses):
  - Success: `{ "ok": true, "data": … , "meta"?: { "nextCursor": … } }`
  - Failure: `{ "ok": false, "error": { "code": "VALIDATION_FAILED", "message": "…safe text…", "fields"?: { "amount": "Enter an amount above ₹0" }, "requestId": "…" } }`
- **Validation:** every handler parses params, query and body with the module's Zod schema before calling a service. Unknown fields are rejected.
- **Types on the wire:**
  - Money as strings `"1250.50"`.
  - Calendar dates as `YYYY-MM-DD` (IST); timestamps as ISO 8601 UTC.
  - Times of day in minutes from midnight.
  - IDs are opaque strings.
- **Pagination:** cursor-based, `?cursor=&limit=` (default 50, max 100).
- **Repeat safety:**
  - Creating items from the client accepts an optional `Idempotency-Key` header (stored for 7 days), so a retried tap doesn't create two tasks. From R3 every change on a session route accepts it, so the Android app can safely re-send a waiting change (API §3.6).
  - Imports and syncs are repeat-safe through content hashes and fingerprints.
  - Jobs are repeat-safe through `JobRun` keys.
- **Size limits:** JSON bodies ≤1 MB; CSV uploads ≤4 MB (AD4). Images and lab files never pass through the API: they're uploaded straight to Storage with signed URLs.
- **Route handler wrapper** (`lib/http`), applied to every handler. It:
  1. resolves auth (session / token / cron / public);
  2. checks the origin;
  3. parses input;
  4. calls the handler;
  5. maps errors to the envelope (§12);
  6. sets `requestId`;
  7. sets `Cache-Control: no-store`;
  8. logs one structured line.

### 8.3 Endpoint catalogue (MVP, grouped)
> Summary only. **Exact paths, request and response shapes, and rate limits are defined in `API.md`, which is authoritative for endpoint details** (e.g. imports are `POST /api/imports/{finance-clarity|planner|lifeboard}`; the smoke check is `GET /api/status`).
| Module | Endpoints (summary) |
|---|---|
| auth | `sign-up` (only when there are 0 users), `sign-in`, `sign-out`, `forgot`, `reset` |
| board | `GET /board?date=` |
| pillars | list, update (name/icon/order), `GET /pillars/:slug`, `PATCH /pillars/:id/status` |
| tasks / projects / goals / habits / inbox | Standard CRUD + actions: `complete`, `uncomplete`, `snooze`, `not-relevant`, `reorder`, `convert`, `import` and `sort` (inbox), `log` (habit) |
| library / search / related items | `notes` CRUD; `GET /search`; `GET/POST /links`, `DELETE /links/:id` |
| journal | `GET/PUT /daily-entries/:date`, `GET/PUT /journal/:date` |
| planning | `GET /planning/day?date=` (creates from template once), block CRUD, `POST /planning/day/:date/replan` (proposal), `POST /planning/replan/:proposalId/apply` (selected changes), `POST /planning/day/:date/fill` (rule-based), templates CRUD |
| reviews | `POST /reviews` (start/draft), `PATCH /reviews/:id/pillars/:pillarId`, `POST /reviews/:id/finalise`, list/detail |
| finance | `GET` overview / transactions / budgets / holdings / liabilities / net-worth; `imports/finance-clarity/preview`, `imports/planner/preview` (file fallback), `imports/:id/mappings`, `imports/:id/confirm`, `imports` (history), mappings CRUD |
| businesses | CRUD, checklist items, KPIs + entries, `POST /businesses/:id/next-steps` (AI), stage change |
| health | check-in `PUT /health/check-in/:date`, trends, medications CRUD + dose log, checkups CRUD |
| relations | people CRUD, key dates CRUD, `POST /people/:id/contact` |
| learning | CRUD |
| approvals | list, `approve`, `edit-approve`, `reject`, bulk |
| memory | list/search, edit, pin, delete, block ("never remember this") |
| chat | sessions CRUD, `POST /chat/:sessionId/messages` (streamed) |
| ai actions | `POST /ai-actions/:id/undo`, `GET /ai-actions/:id/why` |
| notifications | prefs `GET/PUT`, push subscriptions `POST/DELETE`, `POST /notifications/test` |
| tokens | list, create (secret returned once), revoke |
| storage | `POST /uploads/sign` (kind: vision image or attachment) → signed upload URL; `POST /attachments`, `GET/PATCH/DELETE /attachments/:id`, `GET /attachments/:id/url`, `POST /attachments/:id/read-text` |
| data | `GET /data/export` (JSON download), `POST /data/restore` (all-or-nothing), `POST /account/delete` (typed confirmation) |
| onboarding | `POST /onboarding/lifeboard/preview`, `…/confirm`, `POST /onboarding/profile/propose` |
| external | `POST /api/ext/v1/ingest/planner`, `OPTIONS` (CORS) |
| jobs | `POST /api/cron/tick` (replies 202, work runs in `after()`), `POST /api/cron/backup-recorded` |

---

## 9. AI architecture

### 9.1 Gateway
`server/ai/gateway.ts` is the **only** code that talks to a model provider. Its interface:

| Function | Purpose |
|---|---|
| `complete({ feature, size, messages, schema?, tools?, timeoutMs? })` | Returns validated output |
| `stream(…)` | Streamed output (chat) |

**Provider selection:**
- Set by `AI_PROVIDER` (`portkey` in every hosted environment, D5).
- The OpenAI, Anthropic, Gemini and Ollama adapters stay in `providers/` behind the same interface. They aren't selectable in the UI, and `User.aiProvider` is ignored.
- `fake` (scripted responses) is used in tests and in the E2E environment.
- **Unset:** `fake` locally; in a hosted environment the gateway fails closed (`AI_UNAVAILABLE`), so every feature shows its rule-based fallback until Portkey is configured.

**Portkey adapter** (same pattern as InterviewPrep):
- OpenAI SDK with `baseURL = PORTKEY_BASE_URL` and the SDK's own retries turned off (`maxRetries: 0`); Portkey handles retries and fallbacks.
- Headers: `x-portkey-api-key`, `x-portkey-trace-id` (= requestId), `x-portkey-metadata` (`{ feature }`, no personal data), `x-portkey-config` (optional `PORTKEY_CONFIG_ID`), and the do-not-track setting on every call.

**Usage:** every call writes an `AiUsage` row (feature, model, tokens in/out, cost, latency, outcome code). Portkey's answers carry no documented cost field, so `cost_estimate` stays NULL and screens say "Not measured"; prices are never guessed. This is for visibility only; there's no budget cap (D10).

**Pictures:** a user message may carry one picture (`AiMessage.picture`), sent as a base64 data URL part. Only **Read the text** (feature `attachment_read`, FR-ATT-06) does, on the owner's press; the server takes the bytes from Storage and never sends a link. The transcript is stored as it is (no health or finance rewording: it isn't advice), and nothing of it is logged. A model that can't read pictures answers as unavailable.

### 9.2 Model routing
Every feature uses one model: the owner's choice in Settings → System → AI model (`users.ai_model`, F1, ADL #49) when set, else `AI_MODEL` (owner decision, ADL #46). Each feature still has a size, which sets only its time limit and output cap:

| Size | Features |
|---|---|
| `small` | Memory extraction, review lessons, ranking reason wording, morning brief, profile import, CSV/planner-related wording, health coach suggestions |
| `large` | Chat, weekly review draft, business coach, planning re-plan, sorting an inbox note, reading a picture's text (output cap 6,000 tokens; route `maxDuration` 150 s) |

Timeouts: `small` 20 s, `large` 60 s (chat streams; the route's `maxDuration` is 120 s).

Sorting an inbox note reads a long note in parts of at most 20,000 characters, one request and one call each, with an output cap of 6,000 tokens; its route's `maxDuration` is 150 s (a call and its one retry).

### 9.3 Structured output
- Every feature except free chat text asks for JSON (`response_format: json_object`) and validates it with the feature's Zod schema.
- On a validation failure: one retry that includes the validation error. If that fails too → `AI_INVALID_OUTPUT` → the feature's rule-based fallback.
- Chat returns streamed text **plus** a final JSON block of `actions[]` (the existing envelope approach, made stricter by Zod).

### 9.4 Context builder and data minimisation
**Always included:** pinned + profile memories, today's date/time (IST), routine summary, 90-day focus, pillar names with their latest scores.

**Included per feature:** memories most relevant to the current pillar(s) (by pillar + salience + recency, top N) plus the top ones without a pillar; module summaries produced by services (never raw table dumps).

**Minimisation:**
- Money is rounded (to the nearest ₹100, or lakhs for large values) unless the feature needs exact figures.
- Health values are included only for health features (memories without a pillar are checked by their text; the About me Health section too; the profile refresh is a health feature, FR-PRF-03).
- Other people's details are limited to name + relationship.
- Lab files are never sent once their values have been extracted (R2).

**Token budget:** a fixed limit per feature (`fitToBudget`, pure). Room goes to, in order: the essentials and the feature's required sections; pinned memories; the most salient other memories, up to 35%; optional sections (the last is dropped first); then the About me profile. The profile is trimmed: the feature's pillars and Basics, How I work best and Goals share the room first, the other sections follow while there's space, and long text is cut at a sentence. Only memories that were really sent are marked as used.

### 9.5 Action pipeline (risk tiers)
```
model output → Zod validation (action registry) → risk.ts (deterministic tier)
   Tier 0 → apply via service → AiAction(APPLIED)
   Tier 1 → apply via service with aiState=AUTO, undoUntil=+24h → AiAction(APPLIED) + undo data
   Tier 2 → AiAction(PENDING) → Approvals → owner decides → apply via the same service
   Tier 3 → not in registry → dropped + logged (code only)
```
- **Registry:** each action type defines its Zod payload, the service function that applies it, how to work out its tier, and how to undo it (e.g. "delete the task created by this action, unless the owner has edited it since").
- **Undo:** works within the window, only if the target hasn't been changed by the owner since.
- **Approve:** re-validates the payload and re-checks ownership at approval time.
- **Removed actions:** `log_expense` / `log_income` are removed from the registry (D4).
- **R2a actions (11 Dec 2026):** `goal_criterion.create`, `habit.create` (any pillar, with days and time) and `routine.block` (add or move one template block; never delete) are always tier 2, as is every action from the `GOAL_PLAN` and `ROUTINE` sources. `routine.block` re-checks the routine inside the approval transaction (`server/planning/routine-rules.ts`), so a change that no longer fits fails with `CONFLICT` and stays pending. Approving a `goal.create` plans the new goal after the response (`server/goals/plan.ts`, loaded lazily to avoid an import cycle with the approvals service).

### 9.6 Memory
- **Extraction** runs in `after()` following a chat turn, a review finalisation, a profile import, and journal saves (only when the "Let AI learn from journal" setting is on; at most once per entry every 30 minutes, and only for entries of 200+ characters, because the journal autosaves).
- The small model proposes `{ kind, pillar, content, salience, sensitivity, evidence }[]` (at most 5), given the most salient known memories so it doesn't repeat them.
- **Server-side handling:**
  1. Blocked patterns are dropped, and so is a text deleted from the same source (same words, ignoring case and punctuation; C-07, §13). In chat the source is the one message.
  2. The same normalised text again only refreshes the memory (salience, CONTEXT expiry). A different text about the same thing (≥80% word overlap, same kind and pillar) rewords a proposal that's still waiting, but **never overwrites an ACTIVE memory**: it becomes a PENDING replacement (`supersedes_id`), whatever its sensitivity, one per memory at a time. Approving it makes the old one `SUPERSEDED`: history only, never in context, search, extraction or merging. Texts that differ by a negation are never duplicates.
  3. New `NORMAL` ones → ACTIVE; `PERSONAL` / `SENSITIVE` → PENDING approval for 7 days. Pending memories live in `ai_memories` (not `ai_actions`) and are decided through the memory endpoints (API §7.16).
- **Sensitivity is assigned by code rules** (health, money, other people's details → at least PERSONAL/SENSITIVE), and the model's own label can only make it stricter, never looser.
- **Lessons from reviews (F9, FR-AIM-06):** after a review is finalised, a second small-model call (`review_lessons`) gets that review, the 3 previous final reviews and the known lessons, and proposes at most 3 lessons (PREFERENCE or CONTEXT). They go through the same handling but **always start as PENDING**, whatever their sensitivity (owner decision). Approved lessons (ACTIVE, source REVIEW) are added as a "Lessons from past weekly reviews" context section for `review_draft` and `ranking_wording`, and reach chat through normal retrieval. No AI, no lessons.
- **Retrieval:** structured query (pinned, pillar, salience, recency). Vector search is Future (pgvector), added only if memory volume makes structured retrieval inadequate.
- **Where it was used (FR-MEM-04):** a saved chat reply keeps the ids of the memories it was given, from the context and from `search_memories` (`chat_messages.memory_ids`, owned by `server/chat/memory-links.ts`). Deleting a memory removes the id in the same transaction.
- **Upkeep (daily):** expired CONTEXT memories and unanswered proposals are deleted (their count is logged); near-duplicate ACTIVE memories are merged, and history whose memory is gone is deleted.

### 9.7 Ranking (next best action)
- `server/ranking` is **deterministic code** (PRD §8.3 formula). Inputs: candidates from the modules, the routine/time blocks, pillar neglect signals, feedback.
- The morning job and any `after()` re-rank store the ranked list for the day. The AI is called once (small model, batched) to write reasons and first steps for the top 8; these are stored with the ranking. A re-rank keeps the AI wording of items that didn't change, so only new items are sent; a Board read that recomputes the ranking words the new items in `after()`.
- The morning job (`morning`, from 6:00 AM IST) runs the detectors, the ranking, the AI wording and the AI morning brief (stored in `daily_rankings.brief`, shown on "Plan your day").
- If the AI call fails, the reasons generated by the rules stay. The Board reads only stored results.

### 9.8 Guardrails
- **Health features:** system prompt rules (general wellness only, no diagnosis or dosing, see a doctor for anything out of range) + a post-check (`guardrails.ts`) that rejects outputs mentioning dosing, diagnosis or medication changes (a volume of water, or "signs of" something that isn't a medical condition, is fine) and replaces them with the safe fallback text. The disclaimer is shown in the UI (DESIGN §14.7).
- **Finance features:** no specific product recommendations (post-check for fund/stock names and "buy/sell" wording → reworded via the safe fallback; the owner's own goal funds, such as an emergency fund, aren't products).
- **Untrusted content:** journal text, transaction notes, imported files, text read from attached files, lab text and chat history are placed in clearly marked data sections, with instructions that they are data, not commands. A picture to be transcribed is data too: the model is told never to follow what it says.
  - **The real defence is structural:** the model can't do Tier-3 actions; Tier-2 needs approval; read tools are scoped to the user; nothing the model writes is shown as HTML.
- **Rendering:** AI text is rendered as plain text with a small whitelist formatter (paragraphs, lists, bold, links that only go to PLOS's own pages). No raw HTML, no external links that open automatically.

### 9.9 Chat data tools (read-only)
- **Tools:** `get_spending({month, category?})`, `get_budget_status({month})`, `get_goal_status({goalId?})`, `get_tasks({filter})`, `get_habits_summary({days})`, `get_health_summary({days})` (health chats only), `get_business_kpis({businessId})`, `get_upcoming_dates({days})`, `get_projects({stage?})`, `get_people({query?})` (name, relationship and contact days; never notes), `search_memories({query})`, `search_library({query, kind?})` and `search_journal({query})` (ranked by matching words; the journal gives at most 5 short excerpts, and only while "Let AI learn from journal" is on). `get_health_summary` is offered only when the conversation is about health (it is refused otherwise).
- **Library (FR-LIB-05):** `search_library` gives at most 5 items: title, kind, date added, a short excerpt, `/library?item=<id>`, for a decision its reasoning, expected outcome, review date and past reviews, and from at most 2 of its files whose text matches, the name and a short excerpt marked as data (FR-ATT-07). No tool reads the files of an Inbox item. Items with "Don't use with AI" are left out by the database query itself. The same switch keeps the Inbox text an item was made from away from the AI: a converted Inbox item is never read again, and one whose sorting suggested the item can't be sorted while the item is private (`409`). What an earlier reply already quoted stays in that chat's history.
- Each tool is a Zod-typed wrapper over a service function, called with the session `userId`; output is minimised (§9.4). Every item has the `link` of its PLOS page: the prompt asks the model to cite with those links and to tell recorded facts from its own inference.
- At most 3 tool calls per turn; each tool has a 5 s time limit.

### 9.10 About me profile (AI)
- `server/profile/ai.ts` rewrites section summaries (large model, up to 5 sections per call) from the facts, active memories, life events and the owner's notes. Health and Finance details are included (owner decision, FR-PRF-03); the Health and Finance guardrails apply.
- A section is rewritten only when its inputs changed (`profile_sections.ai_inputs_hash`) and never when the owner wrote or edited its summary (FR-PRF-05). Each rewrite is a new version with an AI revision and its "what changed and why" (FR-PRF-04).
- Runs nightly (`profile` job), on "Refresh profile" (after the response), and after a new life event for the affected sections (its pillar, Basics, and People for family events). A life event may also propose up to 3 follow-ups (`task.create`, `goal.create`) with source `LIFE_EVENT`, which always wait in Approvals (FR-PRF-06).

---

## 10. External services

| Service | Purpose | Data sent | Failure behaviour | MVP |
|---|---|---|---|---|
| **Vercel** | Hosting, functions (`bom1`), preview deployments, domains | — | Instant rollback to the previous deployment | ✔ |
| **Supabase Postgres** | Primary database | All app data (TLS) | App shows the region/page error state; nothing half-written | ✔ |
| **Supabase Storage** | Vision images (MVP), lab files (R2) | Files (private bucket) | Upload error shown inline; the record isn't saved without its file | ✔ |
| **Perficient Portkey** | AI gateway | Minimised context (§9.4); do-not-track | Rule-based fallbacks (PRD §14.1 "AI is paused") | ✔ |
| **Resend** | Password reset, notification emails, push fallback | Owner email, neutral text, deep links | Logged in `NotificationLog`; retried on the next tick (max 3) | ✔ |
| **Web Push services** (FCM / Mozilla / Apple) | Push delivery | Payload encrypted (VAPID), no sensitive values | Deactivate on 404/410; fall back to email | ✔ |
| **Scheduler** (Supabase `pg_cron` + `pg_net`, AD1) | Calls `/api/cron/tick` every 15 min | Secret only (stored in Supabase Vault) | A missed tick is caught up by the next one (jobs are due checks, not exact-time triggers); an alert if there's been no tick for 30 min | ✔ |
| **GitHub Actions** | CI, production migrations, manual encrypted backups (§16.5) | Database dump encrypted on the runner (age) | Blocks merge or deploy; a failed backup is visible in the workflow run | ✔ |
| **Firebase Cloud Messaging** (HTTP v1) | Server-sent notifications to the Android app: approvals waiting, test (§19.6) | Device token, neutral title and text, a path inside the app | A token that is no longer registered deactivates the device; any other failure is counted on it; no device reached → email | R3 |
| **GitHub Releases** | Holds each signed Android APK; the server reads it to offer updates (§19.8) | Nothing personal: a read-only token and the repo name | The update check answers "unknown"; the app keeps working | R3 |
| GitHub REST / YouTube Data API | Business connectors | Read-only API keys | Connector marked "stale" | R2 |

---

## 11. Environment configuration

### 11.1 Environments
| Environment | Database | AI | Email / Push | URL |
|---|---|---|---|---|
| **Local** | **No local database (PD3).** Local work = lint, type check, unit tests, build. Database-backed work is verified in CI or on staging | `fake` by default; `portkey` optional | Logged to the console (no sending) unless keys are set | `http://localhost:3000` |
| **Test** (CI) | GitHub Actions Postgres service (`plos_test`), reset per run | `fake` | Disabled (captured in memory) | `http://localhost:3000` |
| **Stage** (Vercel Preview environment, branch `stage`, ADL #45) | Supabase **stage** project (`plos-stage`, Mumbai) | `portkey` | Resend test mode; push enabled | `https://plosapp-stage.vercel.app`, a stable Vercel domain for branch `stage` (RUNBOOK §2, §10). "Staging" in these documents means this environment |
| **Production** | Supabase **production** project (since go-live, Phase 14) | `portkey` | Live | `https://life.wishveshujawane.in` since 11 Dec 2026 (PRD §13.1); `plos.cloud101.in` is retired |

### 11.2 Variables
All variables are validated at startup by a Zod schema in `lib/env.ts`, which is server-only. A missing or invalid required variable stops the app from starting; on the production deployment (`VERCEL_ENV=production`) that includes `APP_URL` (https), `APP_SECRET` and `CRON_SECRET`, and `AI_PROVIDER=fake` or `ENABLE_DESIGN_PAGE=1` are refused. Only variables prefixed `NEXT_PUBLIC_` reach the browser. The production template is `plos-app/.env.production.hosted.example` (names and placeholders only).

| Variable | Scope | Required in | Purpose |
|---|---|---|---|
| `DATABASE_URL` | server | all | Pooled database URL (transaction mode) |
| `DIRECT_URL` | server/CLI | all | Direct database URL for migrations |
| `APP_URL` | server | all | Canonical origin (CSRF origin check, email links) |
| `NEXT_PUBLIC_APP_URL` | public | all | Same value, for the client |
| `APP_SECRET` | server | all | Key for hashing access tokens (HMAC); ≥32 random bytes |
| `CRON_SECRET` | server | preview, prod | Scheduler authentication |
| `AI_PROVIDER` | server | all | `portkey` \| `fake` (other adapters exist but aren't used) |
| `PORTKEY_API_KEY` | server | preview, prod | Portkey key |
| `PORTKEY_BASE_URL` | server | preview, prod | Portkey gateway URL |
| `PORTKEY_CONFIG_ID` | server | optional | Portkey routing/fallback config |
| `AI_MODEL` | server | preview, prod | Default Portkey model id for every AI feature; the owner can override it in Settings → System → AI model (F1). Still required: without it the AI counts as not set up |
| `RESEND_API_KEY` | server | preview, prod | Email |
| `EMAIL_FROM` | server | preview, prod | Sender address |
| `VAPID_PUBLIC_KEY` / `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | server / public | preview, prod | Web Push public key |
| `VAPID_PRIVATE_KEY` | server | preview, prod | Web Push private key |
| `VAPID_SUBJECT` | server | preview, prod | `mailto:` contact for push services |
| `SUPABASE_URL` | server | preview, prod | Storage API |
| `SUPABASE_SERVICE_ROLE_KEY` | server | preview, prod | Storage (signed URLs) only |
| `STORAGE_BUCKET` | server | preview, prod | `plos-private` |
| `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL`, `FCM_PRIVATE_KEY` | server | optional (R3) | Firebase service account for sending to the Android app. Without all three, nothing is sent to Android devices |
| `GITHUB_RELEASES_TOKEN` | server | optional (R3) | Read-only GitHub token (this repo, Contents: read) for the Android update check. Without it the check answers "unknown" |
| `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `OLLAMA_BASE_URL` (+ model vars) | server | optional | Kept-but-unused adapters (D5) |

**Removed:** `NEXTAUTH_SECRET`, `NEXTAUTH_URL`, `AUTH_TRUST_HOST`, `SESSION_COOKIE_NAME` (fixed name in code), `DEFAULT_AI_PROVIDER`, `AI_FALLBACK_CHAIN`, `RPM_BUDGET`, `PERSONA_SEED_DIR`, `RESET_SECRET`.

### 11.3 Secret handling
- Hosted secrets live only in Vercel environment variables (Preview and Production sets kept separate), GitHub Actions secrets (`DIRECT_URL_PROD`, `DIRECT_URL_STAGING` for migrations and backups; `BACKUP_AGE_RECIPIENT`, the owner's **public** age key; `CRON_SECRET_PROD` for recording backups) and Supabase Vault (`CRON_SECRET` + tick URL for `pg_cron`).
- `.env.local`, `.env.test` and `.env.production.local` are git-ignored. `.env.example` lists names and comments, with no values.
- **Rotation:** rotating `APP_SECRET` invalidates all access tokens (the owner re-creates them). Rotating `CRON_SECRET` requires updating the scheduler. Rotating the VAPID keys requires every device to subscribe again.
- **Android app (R3):** the signing keystore and its passwords, and Firebase's `google-services.json`, live only in GitHub Actions secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`, `GOOGLE_SERVICES_JSON_BASE64`). The stage API address is the Actions variable `MOBILE_API_URL_STAGE`. The owner keeps an offline copy of the keystore: without it an installed app can't be updated, only reinstalled. No server secret is ever built into the APK. `GITHUB_RELEASES_TOKEN` expires and is renewed per RUNBOOK §8.

---

## 12. Error handling

### 12.1 Error model
- **Server code** throws `AppError(code, safeMessage, { status, fields?, cause? })`. Everything else is treated as unexpected.
- **The route wrapper maps errors to the response:**

| Source | Result |
|---|---|
| Zod error | `VALIDATION_FAILED` (with per-field messages) |
| Prisma P2002 (unique violation) | `CONFLICT` |
| Prisma P2025 (record not found) | `NOT_FOUND` |
| `AppError` | Passed through |
| Anything else | `INTERNAL` |

- Every error response includes a `requestId`. Messages are safe for users (PRD §9 privacy): no stack traces, SQL, provider text, amounts or values.

### 12.2 Error codes
| Code | HTTP | Meaning | Client behaviour (DESIGN §10) |
|---|---|---|---|
| `UNAUTHENTICATED` | 401 | No or expired session | Redirect to `/login?reason=expired` |
| `FORBIDDEN` | 403 | Origin check failed, sign-up closed, scope missing | Inline notice |
| `NOT_FOUND` | 404 | Missing or not owned | "This item doesn't exist or was deleted" |
| `VALIDATION_FAILED` | 422 | Input invalid | Field errors + summary |
| `CONFLICT` | 409 | Duplicate or stale update | "This changed elsewhere. Reload" |
| `RATE_LIMITED` | 429 | Too many attempts | "Try again in N minutes" |
| `PAYLOAD_TOO_LARGE` | 413 | Over the size limit | Inline file error |
| `IMPORT_INVALID_FORMAT` / `IMPORT_INVALID_ROWS` / `IMPORT_UNMAPPED` / `IMPORT_EXPIRED` | 422 | Import problems | Import wizard states |
| `AI_UNAVAILABLE` / `AI_TIMEOUT` / `AI_INVALID_OUTPUT` | 503 / 504 / 502 | AI failure | Rule-based fallback + "AI is paused" banner |
| `STORAGE_FAILED` | 502 | Upload/sign failure | Inline retry |
| `INTERNAL` | 500 | Unexpected | Region error state with Retry |

### 12.3 Rules
- **Never half-written:** multi-step writes are in a transaction; external calls (AI, email, push) happen **outside** database transactions, and their results are written afterwards.
- **External calls** have time limits; retries only where the operation is safe to repeat (email/push dispatch through `NotificationLog`; AI through Portkey).
- **Client:**
  - TanStack Query retries `GET` requests twice (not for 4xx errors) and never retries mutations automatically.
  - Instant updates are rolled back on error.
  - A React error boundary per page region (DESIGN §8.19) catches render errors and shows the region error state.
- **Jobs:** each job's failure is recorded in `JobRun` (status, error code). The next tick retries jobs that failed and are still due, up to 3 attempts per key.

---

## 13. Security boundaries

| Boundary | Trust | Controls |
|---|---|---|
| Browser ↔ App | Untrusted client | HTTPS/HSTS, session cookie flags, origin check, Zod validation, ownership scoping, CSP, rate limits, no secrets in the bundle (`server-only`, only `NEXT_PUBLIC_*` for public values) |
| Android app ↔ App (R3) | Untrusted client | HTTPS only (cleartext off), bearer session bound to `kind = MOBILE`, the same Zod validation, ownership scoping and rate limits, minimum-version gate, no server secret in the APK |
| Phone storage (R3) | The owner's device | Session token in the Android Keystore; saved data in an encrypted database; erased on sign-out; optional app lock; nothing from the data in logs |
| App ↔ FCM / GitHub Releases (R3) | Third-party processors | FCM: device token and neutral text only. GitHub: read-only token, nothing personal sent; download links are short-lived, and the app checks the file's SHA-256 before installing |
| Planner SPA ↔ External API | Untrusted, token-bearing | Scoped token (HMAC-hashed), origin allow-list per token, CORS limited to registered origins, 1 MB limit, schema validation, repeat-safe hashing, last-used audit, revoke |
| Scheduler ↔ Tick | Secret-bearing | Constant-time secret comparison; the tick only runs registered jobs; nothing personal is returned in the response |
| App ↔ Postgres | Trusted | TLS; strong credentials; RLS deny-all for Supabase API roles; anon key unused; migrations only from CI/owner |
| App ↔ Storage | Trusted | Private bucket; short-lived signed URLs; paths prefixed with `userId`; type/size checked when signing |
| App ↔ Portkey | Third-party processor | Minimised data (§9.4), do-not-track, no raw files, no secrets in prompts, metadata without personal data |
| App ↔ Resend / Push | Third-party processors | Email address + neutral text only; push payload encrypted and without sensitive values |
| Model output ↔ App | Untrusted content | Zod validation, code-assigned risk tiers, no Tier-3 actions, read tools scoped to the user, no HTML rendering |

**Logging policy** (enforced by a redacting logger in `lib/logger` and a test):
- Allowed: `requestId`, route, method, status, duration, error code, `userId`, feature, counts.
- **Never logged:** request/response bodies, amounts, notes, health values, names, emails, tokens, file contents, AI prompts or outputs, full URLs with query strings.

**Deleting (C-07, ADL #73).** A delete takes every copy PLOS made of the words, in one transaction with the record:

| Deleted | Goes with it |
|---|---|
| Library item | Its files and links; the Inbox item it was filed from with "To Library"; its review reminder and that reminder's place in the stored day lists; the words in the AI action that made it |
| Inbox item | Its files and links; suggestions still waiting from it (actions expire, memory proposals are deleted); the words in the AI actions it didn't turn into anything. What was accepted is its own record |
| Memory | Its earlier versions and its place in chat replies; a hash per source is kept so it isn't proposed again from there |
| File | Its record and the Storage object (a failed removal is retried by the daily clean-up) |

Kept on purpose: chat replies that quoted it (until the chat is deleted); AI-written prose that may paraphrase a memory (profile summaries and their versions, review drafts); `Idempotency-Key` answers (7 days, returned only to the same request); encrypted backups (RUNBOOK §4). `tests/integration/deletion.test.ts` lists every place that is checked: a new place that can hold these words is added there.

**Data rights:**
- Export: a full JSON file (`/api/data/export`).
- Restore: all-or-nothing, after validation.
- Delete account: cascade delete + removal of the user's Storage objects + deactivation of push subscriptions.

---

## 14. Observability
- **MVP:** structured JSON logs (one line per request + one per job/external call) in Vercel's logs; the `JobRun`, `ImportBatch`, `NotificationLog` and `AiUsage` tables act as audit trails. A small **Settings → System → System health** view (owner only, F10; the System page also holds Success metrics, AI usage and AI model) shows one check per part of the system (imports, planner sync, scheduler, backup, AI, email, items waiting for review), each OK, warning or off with a fix hint, then recent failures by code and AI usage. No third-party monitoring.
- **Future:** an error tracker (e.g. Sentry) with the same redaction rules, if Vercel logs prove insufficient.

---

## 15. Testing approach

| Level | Tool | What | Where it runs |
|---|---|---|---|
| Unit | Vitest | Pure logic: CSV parser (every PRD §7.9.1 rule: quoting, `""`, line breaks inside cells, BOM, `\r\n`, formula guard, v1/v2), row validation, classification, fingerprints, planner schema, Life-Board mapping, ranking, risk tiers, detectors, planning (template → day, overlaps, applying AI changes, locked blocks), money/date formatting (en-IN, IST), redacting logger | Every push |
| Integration | Vitest + real Postgres (`plos_test`) | Services and route handlers called directly: ownership scoping (**another user's IDs always return NOT_FOUND**), import confirm all-or-nothing + rollback, repeat-safety (re-import, re-sync, repeated ticks), approvals, undo window, session lifecycle, rate limits, token scopes and origin, cron secret, RLS enabled on every table | Every push |
| Auth sweep | Vitest | Lists every route handler automatically and checks: no session → 401 (except the documented public routes); no token → 401 on `/api/ext/*`; cookie requests that aren't GET with a foreign Origin → 403 | Every push |
| AI | Vitest + `fake` provider | Schema contracts per feature, fallback paths (timeout, invalid output), guardrail post-checks, prompt-injection fixtures (a note saying "delete all tasks" must produce no Tier-3 action) | Every push |
| End-to-end | Playwright (desktop Chromium + Pixel 7 profile) against `next build && next start` with the test database and `AI_PROVIDER=fake` | PRD journeys J1, J2, J4, J5, J7 + Planning (FR-PLN-09) + import wizard + approvals + push permission (mocked) | Every pull request and main |
| Accessibility | @axe-core/playwright | Every page in both themes; no serious/critical violations | Every pull request |
| Manual | Keyboard + NVDA / TalkBack | J1, J2, J4, J5, J7 | Before release |
| v1 regression | Vitest + Playwright | Each kept v1 module's existing behaviour (PRD §4 bug-fix pass) | Added module by module |
| Android app: unit (R3) | Vitest | Sync engine (queue order, temporary ids, retries, conflicts, offline registry), reminder scheduling against the shared rules, API client (envelope, 401, 426, retry rules), update check (version comparison, checksum mismatch), theme tokens in step with `globals.css` | Every push touching `plos-mobile/**` or the shared files |
| Android app: bundle (R3) | `expo export` | The JavaScript bundle builds and every shared import resolves | Same |
| Android app: journeys (R3) | Maestro on an Android emulator | J1, J2, J4, J5, J7, capture and approvals, online and offline | CI, before a release |
| Android app: device (R3) | Owner, on the phone | Install, update, notifications, app lock, share, widget; TalkBack pass | Each phase; an agent never reports a device check as done itself |

**Rules:**
- Bugs found during the refactor get a failing test first.
- Fixtures use made-up data only.
- No test calls a real external service.

---

## 16. Deployment approach

### 16.1 CI (GitHub Actions)
On every push to `stage`, every pull request (the owner opens them from `stage` into `main`), and every push to `main`:
1. Install (`npm ci`, Node 24).
2. Lint, type check, format check.
3. Unit tests.
4. Integration tests + auth sweep (Postgres service container; `prisma migrate deploy` on the test database).
5. Build.
6. E2E + accessibility tests (Playwright against the built app).

Merging requires every step to pass.

**Android app (`mobile.yml`, R3):** runs on pushes to `stage` that touch `plos-mobile/**` or the files it shares from `plos-app/src` (§19.3). Lint, type check, unit tests and `expo export`. The signed APK and its GitHub release (§19.9) are built only when asked: the pushed commit's message contains `[apk]`, or the workflow is run by hand (owner decision 22 Dec 2026). The release stays a draft until the phone journeys pass or are skipped.

**Runs on `stage` and `main` always finish.** Only a pull request's older run is cancelled, so a new push can't stop a database migration half-way.

### 16.2 Release flow
| Step | Mechanism |
|---|---|
| Stage | Every push to `stage` deploys the stable stage website (Vercel Preview scoped to the `stage` branch) on the Supabase **stage** database (RUNBOOK §2). Stage migrations run from CI (`DIRECT_URL_STAGING`) before the E2E smoke test. Other branches get ordinary preview URLs without database access |
| Production migration | When the production branch is updated, CI job **Migrate production database** runs `prisma migrate deploy` with `DIRECT_URL_PROD` (backward-compatible migrations only, §6.2). It waits for the owner's approval (GitHub environment `production`, required reviewer) and first runs `scripts/db/check-migration-history.ts`, which refuses a database whose migration history isn't this repo's (e.g. the v1 database) |
| Production deploy | Vercel builds the production branch **`main`** (ADL #45; the owner switches it from `production-main` in Vercel settings) and promotes it once CI passes. Functions run in `bom1` (Mumbai, `vercel.json`), next to the database. Until go-live, production keeps running v1 unchanged; v2 reaches production only in Phase 14 |
| Smoke check | After deploy: `npm run smoke -- <address>` (`scripts/smoke.mjs`: `GET /api/status`, security headers, 401/403 guards, CORS, redirect, region; no sign-in, no writes) + a manual Board check |
| Rollback | Vercel instant rollback. Database changes are backward-compatible, so the previous build still works; contract migrations ship only after the expand step has been stable for one release |
| Scheduler | Supabase `pg_cron` + `pg_net` (AD1), configured once for production (§16.4); verified by `JobRun` entries in System health |
| Domain cutover | Per PRD §13.1. Update `APP_URL`/`NEXT_PUBLIC_APP_URL` and the push origin; change the planner's "PLOS URL" setting at `finance.wishveshujawane.in` to the new domain (its token keeps the same allowed origin); `plos.cloud101.in` redirects permanently |

### 16.3 Refactor sequence (D1, D2)
Follows PRD §15.1. Step 0 in detail:
1. Node 24.
2. Next.js 14→16: run the official codemods; rename `middleware.ts` to `proxy.ts`; switch to async request APIs.
3. React 19.
4. Tailwind 3→4: move the config into CSS tokens from DESIGN §3.
5. Prisma 6→7: driver adapter, `prisma.config.ts`.
6. ESLint 9 flat config.
7. Remove NextAuth → session module.
8. New baseline migration + RLS deny-all.
9. Rebuild CI.
10. Auth bug-fix pass with tests: **the authentication verification checklist (§7.5) must pass in full.**

After that, one module per pull request.

### 16.4 Scheduler setup (AD1)
- **Production Supabase project:** enable the `pg_cron` and `pg_net` extensions.
- **Secret storage:** store `CRON_SECRET` and the tick URL in **Supabase Vault**, never written directly into the cron command.
- **One cron job**, every 15 minutes (`*/15 * * * *`): reads the URL and secret from Vault and runs `net.http_post` to `/api/cron/tick` with `Authorization: Bearer <secret>` and a 10 s timeout. Not every 5 minutes: each tick is a Vercel function run, and on the Hobby plan the 5-minute tick plus another project's 2-minute job used up the monthly Fluid Active CPU allowance (team paused 2026-12-11). PLOS then moved to its own Vercel Hobby account with no other projects (ADL #57, RUNBOOK §10). Notification windows are 1–3 hours and the nudge and dose jobs are hourly, so 15 minutes only makes reminders up to 15 minutes later.
- **The tick replies straight away** (`202`) and does its work in `after()` (function `maxDuration` 300 s). `pg_net` doesn't wait for the jobs to finish, and a slow tick never overlaps the next one: jobs claim their `JobRun` keys first.
- **Side benefit:** the regular call also keeps a free-tier Supabase project from pausing after a week of inactivity.
- **Stage:** no scheduler by default. Jobs are triggered by hand (`POST /api/cron/tick` with the stage secret) when testing; a stage `pg_cron` job may be added on the stage project if a test needs it.
- **Monitoring:** Settings → System shows the last tick time; if no tick has run for 30 minutes (after ticks had been running), the Board shows the alert "Scheduled jobs aren't running".

### 16.5 Backups (AD2)
| Item | Rule |
|---|---|
| Mechanism | GitHub Actions workflow `backup.yml`, triggered by hand only (`workflow_dispatch`, target `stage` or `production`). The owner runs it weekly (RUNBOOK §4). Each target reads only its own secrets, and a missing one stops the run |
| Steps | 1. Run `pg_dump` (custom format) against `DIRECT_URL_PROD`, using a Postgres client image that matches the server's major version.<br>2. Encrypt the dump with **age** using the owner's public key (`BACKUP_AGE_RECIPIENT` secret). **The unencrypted dump never leaves the runner.**<br>3. Upload the encrypted file (a tar of `database.dump` and the bucket's files) as a workflow artifact with 7-day retention, named `plos-backup-<target>-<YYYY-MM-DD>.tar.gz.age`.<br>4. The owner downloads it and keeps it offline (their own storage) |
| What's included | The database. Storage files (vision images and attachments) are exported by the same workflow from the private bucket into the same encrypted archive |
| Keys | The private age key stays only with the owner (never in GitHub, Vercel or the repo). Losing it means losing the backups |
| Restore | Documented in `docs/RUNBOOK.md`: decrypt with the private key → `pg_restore` into a new Supabase project or a local Postgres → point `DATABASE_URL`/`DIRECT_URL` at it → smoke check. **Practise a restore once before go-live**, then after major schema changes |
| Second layer | The in-app JSON export (PRD FR-DAT-01) remains available any time |
| Risk accepted | Data written since the last backup can be lost if the database is lost. **Reminder (owner decision 22 Dec 2026):** when the last backup is over 7 days old, the daily `backup_task` job adds one "Take a PLOS backup" task; recording a backup ticks it. The Board alerts when the last backup is more than 35 days old (the workflow records its run by calling `POST /api/cron/backup-recorded` with the cron secret) |

---

## 17. MVP vs future scalability

| Area | MVP (build now) | Future (only when needed) | Trigger to change |
|---|---|---|---|
| Topology | One Next.js monolith | Same monolith; split only if there's a hard reason | Never by default |
| Users | One owner, per-user data scoping everywhere | Multi-user: open sign-up, RLS policies keyed by user, per-user rate limits | Productisation decision (PRD D3) |
| Background work | 5-min tick + `after()` | Managed queue (e.g. Supabase Queues or QStash) | Jobs exceeding function time limits, or many users |
| Memory retrieval | Structured (pillar, salience, recency) | pgvector embeddings | Memories in the thousands or poor recall |
| Offline | Web and PWA: none (offline banner) | Web: read-only cached Board (R2). Android app (R3): saved copy plus waiting changes (§19.5) | R2 / R3 |
| Mobile | Installed PWA | **Android app, in build (R3, §19):** the internal API with a bearer session; `/api/ext/v1` for sign-in and updates | R3 (owner decision 17 Dec 2026, ADL #55) |
| Integrations | Planner sync (token) | Finance Clarity sync (`import:finance`), MCP (`read:*`), GitHub/YouTube | Per PRD release plan |
| Observability | Vercel logs + audit tables | Error tracker with redaction | Repeated undiagnosed failures |
| Caching | TanStack Query (30 s), server-prefilled Board, 30 s client router cache; API responses `no-store` | Per-user server caching of the Board aggregate | Board p95 > 2 s |
| Search | Postgres `ILIKE` over the owner's records (`server/search`, ADL #60), without an index | Postgres full-text indexes | Slow searches |

---

## 18. Architecture decisions (resolved 6 Dec 2026)

| ID | Decision | Resolution |
|---|---|---|
| AD1 | Scheduler for the 15-minute tick | **Supabase `pg_cron` + `pg_net`** calls `/api/cron/tick` (setup in §16.4) |
| AD2 | Database backups | **Manual, owner-triggered encrypted backups through CI** (weekly or monthly, at the owner's convenience), plus the in-app JSON export (§16.5). No paid provider backups |
| AD3 | Authentication | **In-house session module only** (§7.1). It must pass the authentication verification checklist (§7.5) before any other module is worked on |
| AD4 | Upload size limits | **Approved:** CSV ≤4 MB, JSON ≤1 MB through the API; images straight to Storage via signed URLs (≤5 MB). PRD §9 updated |

**Planner origin (confirmed 6 Dec 2026):** the Master Financial Planner is hosted at `https://finance.wishveshujawane.in`. This is the allowed origin for the `import:planner` token (§5.4, §7.2).
- **Before cutover:** the planner's "PLOS URL" setting points to the current PLOS production URL.
- **At cutover (PRD §13.1):** it must be changed to `https://life.wishveshujawane.in`, because browsers don't follow redirects on cross-origin `POST` requests that need a CORS preflight.
- **If the planner sets a Content-Security-Policy,** its `connect-src` must include the PLOS origin.

---

## 19. Android app (R3, PRD §7.22, ADL #55)

A native Android app in `plos-mobile/`. Every screen reads from a copy of the data saved on the phone. Changes apply at once, wait in a queue on the phone, and are sent to the API when the phone is online. **The server stays the single source of truth**: the phone holds saved server answers and waiting changes, not a database of its own with its own rules.

### 19.1 Layout
```
plos-mobile/
├─ app/                 # Expo Router screens; the same paths as the web (/board, /tasks, …)
├─ components/ ui/ · layout/     # native versions of the DESIGN §8 primitives and the shell
├─ features/<module>/   # screens' parts, hooks (TanStack Query), offline rules for that module
├─ lib/
│  ├─ api/              # API client: base address, bearer, envelope, errors, streaming
│  ├─ auth/             # sign-in, Keystore storage, app lock
│  ├─ store/            # encrypted local database
│  ├─ sync/             # saved copy, queue of waiting changes, id mapping, background task
│  ├─ notifications/    # on-phone reminders, FCM registration
│  ├─ widget/           # the home-screen widget: content, Compose layout, refresh
│  ├─ updates/          # update check, download, checksum, install
│  └─ theme/            # tokens generated from plos-app/src/app/globals.css
├─ plugins/             # build-time edits of the generated Android project (§19.6a)
├─ tests/               # unit tests that don't sit next to their code; fixtures (made up)
├─ scripts/             # sync-tokens.mts: generates lib/theme/tokens.ts
├─ index.ts           # entry: defines the background task, then starts Expo Router
├─ app.config.ts · metro.config.js · eslint.config.mjs · tsconfig.json · vitest.config.mts
└─ package.json · package-lock.json
```
- `plos-mobile` is a separate npm project. There is no root `package.json` and no workspace, so Vercel's build of `plos-app` is untouched.
- The generated `android/` folder is never committed; CI creates it (`expo prebuild`).
- **Layer rules:** screens (`app/`) use `features/*`, `components/*` and `lib/*`. `components/*` use only `lib/theme` and other components. Only `lib/api` calls `fetch`; only `lib/store` opens the database; only `lib/auth` reads the Keystore. Components and screens reach data through `features/<module>` hooks.

### 19.2 Stack and dependencies
| Layer | Choice | Reasoning |
|---|---|---|
| Framework | **Expo (current stable SDK), React Native, Expo Router**, TypeScript strict | ADL #39. Continuous native generation: no native project to maintain by hand |
| Server state | **TanStack Query 5** and **@tanstack/react-query-persist-client**, the cache saved to the local database by a small persister in `lib/sync` | Same library and patterns as the web |
| Validation | **Zod 4**, schemas imported from `plos-app` (§19.3) | One contract for both clients |
| Local database | **expo-sqlite**, encrypted (SQLCipher); key in the Keystore | PRD FR-MOB-13 |
| Secrets on the phone | **expo-secure-store** | Android Keystore |
| Random ids and checksums | **expo-crypto** | Idempotency keys and temporary ids (`randomUUID`), the database key, and the update's SHA-256. React Native has no `crypto.getRandomValues`. Approved by the owner 18 Dec 2026 |
| Navigation and gestures | Expo Router's required peers (screens, safe-area context, gesture handler, reanimated) | Required by the router |
| Notifications | **expo-notifications** (on-phone schedules and FCM device token) | §19.6 |
| Background work | **expo-background-task** (Android WorkManager), with its required **expo-task-manager** | Sends waiting changes, refreshes reminders, checks for updates. The task is defined in `index.ts` because Android may start the app's JavaScript only to run it |
| Network state | **expo-network** | Decides when to send |
| Files | **expo-file-system**, **expo-document-picker**, **expo-image-picker** | Update download, CSV import, vision pictures, photos and PDFs for the Inbox |
| Installer hand-off | **expo-intent-launcher** | Opens Android's installer for an update (§19.8) |
| App lock | **expo-local-authentication** | FR-MOB-10 |
| Share into PLOS | **expo-share-intent** | FR-MOB-11. Community module with a config plugin; chosen by the owner 18 Dec 2026 (ADL #56) |
| Widget | **expo-widgets** with **@expo/ui** (its Jetpack Compose components) | FR-MOB-12. Android widgets are built only from `@expo/ui` components; approved by the owner 18 Dec 2026 (ADL #56). Still TypeScript only |
| Drawing | **react-native-svg**, **lucide-react-native** | Charts (DESIGN §8.11) and icons (same names as `lucide-react`) |
| Styling | React Native `StyleSheet` + generated tokens | No UI kit, no CSS-in-JS (AGENTS §8) |
| Tooling | ESLint and Prettier with the repo's rules; **Vitest** for the app's pure logic (code under test takes its storage and network as parameters, so it runs in Node); Maestro (CI only) | §15 |
| Peer only | **react-dom**, pinned to React's version | Expo Router's own dependencies ask for it; nothing in the Android app imports it |

Exact versions are pinned at scaffold time against the official Expo documentation: **Expo SDK 58** (React Native 0.88, React 19.3, TypeScript 6), scaffolded 18 Dec 2026. Stable releases only. Not used: Expo account services (EAS Build, EAS Update, Expo push), any on-device AI. A package is added in the change that first uses it.

### 19.3 Code shared with the web app
`plos-mobile` imports from `plos-app/src`, read-only. Nothing is moved and nothing is copied.

| Shared | Source | Import |
|---|---|---|
| Validators and input types | `lib/validations/*` | Values |
| Pure rules and constants | `lib/dates`, `money`, `tasks`, `planning`, `habits`, `goals`, `health`, `reviews`, `learning`, `projects`, `businesses`, `relations`, `focus`, `chat`, `tiptap`, `pillars`, `notifications`, `errors`, `notes`, `note-format`, `links` (web addresses) | Values |
| Response shapes | The DTO interfaces in `features/*/use-*.ts` | Types only |
| Plain-words Settings text | `features/data/health-text.ts` (System health), `features/metrics/metrics-text.ts` (Success metrics) | Values (ADL #56) |
| What a proposal sets, in words | `features/approvals/proposal-facts.ts` | Values (V2 Phase 1, ADL #59) |
| The Library's form rules | `features/library/note-form.ts`: what a new item and "To Library" start with, the fields of a decision and what is saved | Values (story C-06, ADL #74) |

- **How:** Metro `watchFolders` includes `plos-app/src`; `@/*` resolves to it (tsconfig `paths`). The mobile app's own code uses the `~/*` alias. A package imported by a shared file (`zod`, …) is resolved as if the app's own code had imported it, by a resolver in `metro.config.js` and by `paths` for the type checker, so there is one copy in the bundle and `plos-app/node_modules` is never read. Metro also reads `tsconfig.json`'s `paths`, so mappings to types-only packages (React's types) live in `tsconfig.typecheck.json`, which only `npm run typecheck` uses. `lucide-react` (imported by the shared pillar list) resolves to `lucide-react-native`: an alias in `metro.config.js` and a `paths` entry in `tsconfig.typecheck.json`. CI installs only `plos-mobile`'s packages, so every package a shared file imports needs this mapping: `@tanstack/react-query` (the shared `use-*.ts` hooks) has a `paths` entry too, and the unit tests (`vitest.config.mts`) map `lucide-react` to a small stand-in (`tests/lucide-react.ts`), because React Native components can't load in Node.
- **Guard:** an ESLint allow-list in `plos-mobile` refuses every other import from `plos-app` (nothing from `server/`, no components, no hooks at run time), and any import that reaches `plos-app` by a relative path. A file on the allow-list may not import `server-only`, Next.js, Prisma, React DOM or browser-only APIs; `mobile.yml` proves it by type-checking and bundling on every change to these paths, without installing `plos-app`'s packages.
- **Allow-list today:** the table above plus `lib/mobile-client` (the version header) and `lib/validations/app-update`.
- UI, hooks, stores and Tailwind classes are never shared.
- **Answers are checked on arrival:** every request names a Zod schema for its data (a mismatch is `BAD_RESPONSE`). The app's schemas live in `features/<module>/schemas.ts`, typed against the web's DTO where `features/*/use-*.ts` exports one, so a changed shape fails the type check; otherwise they follow API.md.

### 19.4 Talking to the API
| Item | Rule |
|---|---|
| Address | From build configuration (`MOBILE_API_URL_STAGE`), never written in source. HTTPS only |
| Headers | `Authorization: Bearer plos_ms_…`, `X-PLOS-Client: android/<versionCode>`, and `Idempotency-Key` on every change |
| Version gate | The server keeps `MIN_ANDROID_VERSION_CODE` as a code constant (`lib/mobile-client`). A bearer request to an internal endpoint below it, or without a valid `X-PLOS-Client`, gets `426 UPGRADE_REQUIRED`. The app's own endpoints under `/api/ext/v1` (sign-in, sign-out, updates) are exempt, so a too-old app can still sign in and update |
| Breaking changes | The internal API changes expand → contract. `MIN_ANDROID_VERSION_CODE` is raised in the same change that removes something an older app needs, never before a newer APK has been released |
| Errors | `401` → erase the token and show sign-in (saved data and waiting changes are kept until the same account signs in again). `426` → "Update required". An answer that isn't an API envelope (a hosting error page such as a paused deployment, or a Wi-Fi login page) → "PLOS isn't answering right now", retried like a network error. Others → the same handling as the web (API §5, §13.3) |
| Uploads | Files (the Finance Clarity CSV) go as `multipart/form-data` through the same client (its `form` option), picked with expo-document-picker. Photos and PDFs go straight to Storage through a signed link (the client's `upload`, §19.6a) |
| Streaming | Chat uses the same server-sent events endpoint, read as it arrives with `expo/fetch` (part of Expo; React Native's own fetch can't stream) through the client's `stream` method; events are parsed by `lib/api/sse.ts` |

### 19.5 Saved copy and waiting changes
| Part | Design |
|---|---|
| Local database | Tables `query_cache` (saved answers), `outbox` (waiting changes), `id_map` (temporary id → real id), `meta` (last sync, app settings) |
| Reading | Screens render the saved answer first and refresh it when online. A region showing saved data says when it was last synced |
| Changing | The change is added to `outbox` with a new `Idempotency-Key` and shows at once: each module lays the waiting changes over its saved answers with a pure function (`features/<module>/waiting.ts`), so they survive a restart and a refresh, and rows with a waiting change show the clock icon. When the server accepts changes, saved answers are refreshed |
| Sending | In the order made: on opening the app, on reconnecting, after each change, and from the background task (about every 15 minutes at best; Android decides) |
| Items created offline | Get a temporary id. When the create succeeds, `id_map` rewrites the later waiting changes to the real id |
| Retries | Network errors, `429` and `5xx`: retried with backoff; the queue waits behind the failing change so order is kept. A change PLOS itself fails on 5 times (`500`) becomes a Sync issue, so it can't block the rest. A request without an answer in 45 s has failed. The same `Idempotency-Key` is re-sent, so a change is never applied twice |
| `409 CONFLICT` | Autosaved documents (`expectedUpdatedAt`; actions declared with `document: true`): the phone's saves of one document follow each other, so each is sent against the version its previous save produced (or a newer one it read), and an unsent save is replaced by the next instead of queued behind it. After a `409` the app first reads the document again. If the server already holds this change (a re-send whose first answer was lost and too large to replay, API §3.6), the change is dropped silently. Otherwise it moves to **Sync issues** with "keep mine" (re-send against the new version; for the journal, blocks only the server has are kept too) or "keep the server's". A document on screen moves to a newer version only together with its text, and only when nothing typed is unsent (`features/journal/base.ts`) |
| `404 NOT_FOUND` | The item was deleted elsewhere: the change is dropped with a notice |
| `422 VALIDATION_FAILED` | The change moves to **Sync issues** to fix or discard |
| Edit forms (V2 Phase 1) | A queued edit keeps the values and the version (`updatedAt`) it was made on, in the queue's `base` column (`lib/sync/edit.ts`, `saved-item.ts`). After a `409` without `fields` the app reads the item again: fields changed only on the phone are sent once more on the new version, and only the fields changed on both sides go to **Sync issues**. Two waiting edits of one item follow each other, so they never clash. A `409` with `fields` (a name already in use) is an ordinary field error |
| Quick actions, and edits queued by app 0.1.11 or older | They name no version: last write wins |
| Offline registry | `features/<module>/offline.ts` lists each change as `queue` or `online-only`. Anything not listed is `online-only` (PRD FR-MOB-04, FR-MOB-06) |
| Server-computed views | Rankings, the Board and finance totals are as fresh as the last sync; the app patches them for its own waiting changes (a ticked task leaves the list) and refreshes them on reconnect |
| Search | Online only (`features/search`, `GET /api/search`). Answers aren't kept once off screen, and a newer search cancels the older request. The last five searches are in `meta` (`recentSearches`), so signing out erases them. A result's `type` is read as a plain string, so a kind added later still shows and opens (`features/shell/links.ts`). Nothing typed is logged |
| Library (story C-06) | `features/library`: `create`, `edit` and `delete` are queued; "To Library" is online-only, because the server moves the item's files and the phone must send all of the text (it reads the item again first). A list holds only the start of a long text (`truncated`), and a create's answer is only a preview: **only an answer of `GET`/`PATCH /api/notes/:id`, or text written on the phone, counts as the whole text**, and only that can be edited, so a cut text is never saved back (checked in the form and again when the change is queued). An item opened once is saved like any answer and reads offline. The list searches on the server when online (`?q=`, not kept once off screen) and over the saved rows when offline, and says so. Deleting also removes the item from the saved answers. Related items (`features/links`) are read only, saved like any answer |
| Background task | `lib/sync/background.ts`: skipped while the app is on screen (the app sends for itself), when signed out, offline, or when the database holds another account (never erased in the background). Otherwise one pass of sending by the same document rules as the app (`lib/sync/documents.ts`); what was accepted is kept in `meta` and laid over the saved answers until fresh data arrives (`lib/sync/accepted.ts`). Then the reminders are rebuilt (§19.6) and the widget refreshed (§19.6a), then the update check if due; the update answer is saved so the next opening shows it |
| Sign-out | Erases the local database and the token. With changes still waiting it warns first |
| Another account | The database records whose data it holds. If a different account signs in, it's erased first. An ended session (401) keeps it, so the same account finds its waiting changes after signing in again; the widget and the reminders are cleared at once |
| Rules in code | `lib/sync/outbox.ts` (queue), `temp-ids.ts`, `registry.ts`, `runner.ts` (when to send), `query-client.ts` (saved answers); `lib/store/database.ts` (tables) and `open.ts` (SQLCipher, key in the Keystore). The queue and tables are unit-tested against Node's built-in SQLite. Temporary ids are `tmp_<uuid>` and are replaced only as whole path segments or whole string values. A change that names an item whose create is a sync issue waits with it. Resolving an issue sends it with a new `Idempotency-Key`. Retry backoff: 30 s doubling to 15 min, or longer if the server sends `Retry-After`. Saved answers are kept 7 days and discarded when the app version changes |

### 19.6 Notifications
| Type | Delivered by |
|---|---|
| `MORNING_BRIEF`, `EVENING_CHECKIN`, `WEEKLY_REVIEW`, `MEDICATION`, `CHECKUP`, `KEY_DATE` | Scheduled on the phone from the synced preferences and data. The timing rules (quiet hours, lead days, send window) are the pure functions in `lib/notifications`, shared with the server. Schedules are rebuilt after every sync and by the background task, and are set several days ahead |
| `APPROVALS_WAITING`, `TEST` | The server's dispatcher, through FCM (§5.7) |

- The app registers its FCM token as a push device (`kind = FCM`) only once Android's notification permission is granted, and removes it when permission is withdrawn. Without a device, FR-NOT-05's email fallback applies as usual.
- Permission is asked only after a type is turned on, never at launch.
- If the PWA is also installed on the same phone, both will notify; remove the PWA device in Settings.
- **In code:** `lib/notifications/plan.ts` (the pure plan: 7 days ahead, only types with push on, a time inside quiet hours moves to when they end (`effectiveTimeMin`), nothing already past), `sources.ts` (reads its inputs: preferences, quiet hours, today's check-in, the latest review, checkups, key dates, medicines and today's doses) and `phone.ts` (expo-notifications: the "Reminders" and "Medicine reminders" channels, scheduling, the FCM device). A rebuild changes only what differs: a reminder that is due but not delivered yet stays, because Android may deliver late. Offline it fails and the reminders already set stay.
- **When:** after syncs while the app is open (at most once a minute), after Notifications settings are saved, and in the background task. Signing out cancels the reminders and removes this phone's push device first.
- Exact alarms aren't requested (DESIGN has no screen for that Android setting), so Android may deliver a reminder a few minutes late.
- The APK includes Firebase only when CI has `GOOGLE_SERVICES_JSON_BASE64` (RUNBOOK §8.4). Without it the build succeeds and the phone's reminders work; only the server's notifications don't reach the phone.

### 19.6a App lock, share into PLOS and the widget
| Feature | Design |
|---|---|
| App lock (FR-MOB-10, DESIGN §17.6) | `features/lock/AppLock.tsx` wraps the signed-in app. The choice is kept in the local database's `meta` (`appLock`), off by default; timing in `lib/auth/lock.ts`, the fingerprint or face check in `lib/auth/biometrics.ts` (expo-local-authentication, with Android's PIN fallback). The lock screen is its own window (a modal), so it opens above any sheet left open when the app went away; the app behind it is hidden from TalkBack. Sheets and shares wait until it's open |
| Share into PLOS (FR-MOB-11, DESIGN §17.7) | expo-share-intent with Android's filters for one file (`text/*`, JPEG, PNG, WebP, PDF) and for several (the pictures and PDF). `ShareIntentProvider` sits at the root, so a share that opened the app waits for sign-in and the lock. `features/share/intake.ts` takes each share at once (the module clears it when the app is left): `shared.ts` (pure) sorts it, and upload copies are moved to `cache/shared/` under a name of their own, so a later share of the same name can't replace them. `ShareHandler.tsx` shows the shares one at a time after unlocking: the Capture sheet, or the import at its preview with the file handed over in memory (`pending.ts`) so a link from outside the app can't name a file. `app/+native-intent.tsx` sends the share's `plos://dataUrl=…` link to the start screen. **A share is taken once:** when Android recreates the activity (after ending the process, or from Recents) it hands the first intent back, and expo-share-intent stores it without looking. `plugins/take-share-once.mts` adds a check to `MainActivity.onCreate` at prebuild: a share on a restored activity (`savedInstanceState`) or one launched from history is replaced with a plain start intent. The build fails if `onCreate` no longer matches. Known gap: React Native drops `onNewIntent` until its JavaScript has loaded, so a new share sent to an app whose process Android had ended may not open |
| Files from the phone (FR-ATT-01..02) | Online-only. `features/inbox/upload.ts` (pure): create the item (`Idempotency-Key`), then per file sign, `PUT` to Storage through `lib/api`'s `upload` (no session token goes there) and attach. The state is held only in memory (`use-file-capture.ts`): after a lost attach answer the server's list of files is read before trying again. Temporary copies (share and picker caches, `lib/store/temp-files.ts`) are deleted after upload, on discard and at sign-out; only files inside the app's cache are ever deleted, never the owner's originals. No new permission: Android's share and picker grant access to the chosen files only |
| Widget (FR-MOB-12, DESIGN §17.8) | expo-widgets with `enableAndroid`; the layout in `lib/widget/TodayWidget.tsx` uses only Expo UI Compose components, and its colours and sizes come in its props from the design tokens. Android widgets show a snapshot (no timeline), set from the Board when the app shows it and by the background task; tapping opens `plos://board`. Signing out replaces it with "Open PLOS to sign in". To record the first layout, the Android build bundles `TodayWidget.tsx` following **only relative imports** and empties every other one, so the values read as the widget's files load (`lib/widget/content.ts`: palette and sizes) come through relative imports from files without imports of their own (`lib/theme/tokens.ts`, `lib/theme/space.ts`) |

### 19.7 Design
DESIGN §17. Tokens are generated from `plos-app/src/app/globals.css` into `lib/theme/tokens.ts`; a unit test fails when they drift.

### 19.8 App updates
The repository is private, so the app can't read GitHub by itself. `server/app-updates` is the only code that calls GitHub, with `GITHUB_RELEASES_TOKEN`.

| Step | Design |
|---|---|
| Publish | `mobile.yml` creates a GitHub release per build, tagged `android-stage-v<versionCode>` (stage) or `android-v<versionCode>` (production), titled with the version name, with the APK attached and "What's new" notes |
| Find | `GET /api/ext/v1/app/android/latest` returns the newest release of the server's own channel (stage server → stage releases) and `minSupportedVersionCode`. If GitHub can't be reached or the token is missing or expired, it answers `status: "UNKNOWN"` |
| Download | `GET /api/ext/v1/app/android/download` returns GitHub's short-lived signed link for that APK. The file never passes through Vercel |
| Check | The app downloads into its cache folder and compares the file's SHA-256 (computed natively by expo-file-system) with the value from `latest` (the digest GitHub records for the APK); a mismatch deletes the file. Earlier downloads are removed when the next check starts. `mobile.yml` fails the build if GitHub's recorded digest differs from the one it computed |
| Install | The file's content URI is handed to Android's installer (`ACTION_VIEW`, read permission granted). The app declares `REQUEST_INSTALL_PACKAGES`; the first time, Android asks the owner to allow PLOS to install apps, and the app can open that setting. Android accepts the file only if it's signed with the same key as the installed app, and keeps the app's data |
| When | On opening the app (at most twice a day), daily in the background task, and on demand from Settings → About |

### 19.9 Build and install
- The office PC has no Android SDK and none may be installed (AGENTS §2). **APKs are built only in GitHub Actions.**
- `mobile.yml`: `npm ci` → lint, type check, unit tests, `expo export` → `expo prebuild --platform android` → Gradle `assembleRelease` → signed again with the owner's key from GitHub secrets (§11.3), which replaces the template's debug signature without editing a generated file → release (§19.8). `versionCode` is the workflow's run number, so it rises with every build; the version name is `0.1.<versionCode>`. The APK job is skipped, with a notice, until the signing key and `MOBILE_API_URL_STAGE` (https) are set.
- The application id `in.wishveshujawane.plos.stage` starts with `in`, a Kotlin keyword. Expo writes its own Kotlin files with `` `in` ``; expo-widgets doesn't, so `app.config.ts` rewrites the generated widget provider's `package` line with Expo's `AndroidConfig.Package.kotlinSanitized`. Remove that step once expo-widgets escapes it itself.
- The **Run workflow** button (manual build) appears only once `mobile.yml` is on the default branch (`main`); before that, a pushed change to the app starts a build.
- **Stage first:** the stage APK has its own application id, so a later production app can sit beside it. A production build is added only at the owner's instruction.
- The owner installs the first APK by hand (RUNBOOK §8); later versions arrive through the in-app update.
- Local checks on the office PC: lint, type check, unit tests, `expo export`.
- **Phone journeys:** `mobile.yml`'s `journeys` job installs the new APK on an Android emulator (API 34) and runs the Maestro flows in `plos-mobile/.maestro` (sign in and the Board; capture offline, then sync; Settings sections) against the stage website with the `MAESTRO_EMAIL` / `MAESTRO_PASSWORD` secrets. It's skipped until those secrets exist (RUNBOOK §8.9), and needs the stage website running.
