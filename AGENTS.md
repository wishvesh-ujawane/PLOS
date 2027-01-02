# AGENTS.md: Rules for coding agents working on PLOS v2

These rules apply to **every coding agent, every task**, in this repository. They are mandatory unless the owner (Wishvesh Ujawane) explicitly overrides one in the current conversation. If a rule and a request conflict, stop and ask.

---

## 1. Sources of truth

### 1.1 Documents
| Document | Governs |
|---|---|
| `PRD.md` | **What** is built: scope, requirements (FR-*), decisions (D1–D14), MVP vs later |
| `DESIGN.md` | **How it looks and behaves**: tokens, components, states, accessibility, page layouts |
| `ARCHITECTURE.md` | **How it's built**: stack, layers, folder structure, auth, AI, jobs, environments, deployment |
| `DATABASE.md` | **Schema**: tables, columns, constraints, indexes, RLS, retention, migrations |
| `API.md` | **Endpoints**: paths, shapes, auth, errors, rate limits, integrations |
| `AGENTS.md` (this file) | **Process**: how agents work, verify and commit |
| `docs/AGENT-ARCHITECT.md` | Architecture Decisions Log (ADL). Every architectural change gets an entry |
| `docs/plos_enhancement_V2.md` | The V2 plan: owner decisions, phases and what is done. Explains *why*; the files above still define *what* |
| `docs/USER-STORIES-V2.md` | The work that comes next, as user stories with acceptance criteria. Take work from here, in its order, and update its status table |
| `.github/agents/*.agent.md` | Module/role agent instructions. **Subordinate to all files above.** Where one contradicts them, the files above win; flag the contradiction |

### 1.2 Precedence and conflicts
- For rules: **PRD → DESIGN → ARCHITECTURE → DATABASE → API → AGENTS**. API.md is authoritative for endpoint details; DATABASE.md for schema details.
- **Existing code is not precedent.** If the code and a document disagree, the document wins. Don't copy a pattern from v1 code that a document replaces (e.g. NextAuth, Server Actions, the multi-provider selector, `db push`).
- **If two documents disagree, or a requirement is unclear: stop and ask the owner.** Don't guess. Don't "fix" a document silently.
- **Don't build anything that isn't specified.** No extra features, endpoints, tables, settings or screens. Items marked *Later*, *R2*, *R3* or *Future* are out of scope until the owner says otherwise.

---

## 2. Environment constraints (corporate Windows PC)

| Constraint | Rule |
|---|---|
| **No Docker** | Docker isn't installed and **must not be installed or required**. Don't add `docker-compose` files, Dockerfiles, devcontainers or scripts that need Docker. v1's `docker-compose.prod-db.yml` and Docker references in `.github/agents/LocalDBAgent.agent.md` are obsolete: remove or rewrite them during Step 0 (PRD §15.1). GitHub Actions service containers run on GitHub's servers and are allowed **in CI only** |
| **Local database** | **Owner decision (PD3): no database on this PC.** Unit tests (pure logic, no database) run locally. **Every test that needs Postgres runs in CI** on GitHub Actions' Postgres service. Never point a local `.env*` at staging or production to "test quickly". A dedicated Supabase test project may be added later by the owner only |
| **Shell** | Windows PowerShell. Scripts must work in Windows PowerShell 5.1 and PowerShell 7 (no `&&`, `||`, `??`). Use Windows paths in instructions |
| **Node** | Node.js 24 LTS, npm (`package-lock.json` is committed). Don't switch package managers |
| **Proxy** | Node network calls (fetch, `next/font`, Playwright browser install, AI calls from local scripts) need `$env:NODE_USE_ENV_PROXY = "1"` on this machine. npm itself works without it |
| **System changes** | Don't install system software, change global settings, edit the global git config, or change environment variables at machine/user level. Ask the owner instead |
| **Production access** | Agents never connect to the production database or production Supabase project, and never read production data. Production migrations run only from CI (ARCHITECTURE §16) |
| **Android builds** | No Android SDK, emulator or Android Studio on this PC, and none may be installed. The Android app's APK is built only in GitHub Actions (ARCHITECTURE §19.9). Locally: lint, type check, unit tests and `expo export`. What happens on a real phone is checked by the owner; never report a device check as done yourself |

---

## 3. Git and GitHub account discipline

### 3.1 Account and identity (mandatory)
- **Only the personal GitHub account is used for this repository:** `wishvesh-ujawane` (email `wishvesh.ujawane@gmail.com`). The machine's global git identity and credentials belong to the corporate account; **never use them for this repo and never change them.**
- **Identity is set at repo level only.** Before the first commit in a session, check:
  - `git config --local user.email` → `wishvesh.ujawane@gmail.com`
  - `git config --local user.name` → `Wishvesh Ujawane`
  - If either is wrong or missing, set it with `--local`. **Never use `--global`.**
- **Remote URL must name the account**, so the credential manager uses the personal login: `https://wishvesh-ujawane@github.com/wishvesh-ujawane/PLOS.git`. Check with `git remote get-url origin`; fix with `git remote set-url origin <that URL>`.
- **Non-interactive git:** run fetch/pull/push with `$env:GIT_TERMINAL_PROMPT = "0"` and `$env:GCM_INTERACTIVE = "never"`. If authentication fails, **stop and ask the owner** to sign in through the browser. Don't try other accounts, tokens or credential tricks.
- **Never** put tokens or passwords in remote URLs, config files, scripts, commit messages or logs.

### 3.2 Branches
- **`stage`** is the working branch (owner decision, 6 Dec 2026). Agents commit to `stage` and push `stage`. **The owner opens pull requests from `stage` into `main` by hand.** Agents never open, merge or approve pull requests into `main`.
- **`main` is the production branch** (owner decision, ADL #45). The owner switches Vercel's production branch from `production-main` to `main` in the Vercel project settings; until that switch is made, production keeps deploying from `production-main` exactly as today. After the switch, `production-main` is frozen (history only).
- **Production is live** on `life.wishveshujawane.in` (v2, its own Supabase production project, since 11 Dec 2026; ADL #57 for its Vercel account). Agents never touch production, its database or its environment variables. Code reaches production only through the owner's pull request from `stage` into `main`.
- **`stage` is the testing environment:** a stable stage website on Vercel with its own Supabase **stage** database (setup in `docs/RUNBOOK.md` §2). "Staging" in ARCHITECTURE.md, DATABASE.md and API.md means this `stage` environment.
- **Agents never push to `main` or `production-main`.**
- Short-lived topic branches (`feat/<module>-<short>`, `fix/…`) are allowed locally for experiments, but the result lands on `stage` as clean commits.
- Before starting work: `git fetch` and make sure `stage` is up to date with `origin/stage`. Never rebase or force-push `stage`.

### 3.3 Commits and pull requests
- **Commit message format** (matches the existing history): `type(scope): summary`. Types: `feat`, `fix`, `refactor`, `test`, `docs`, `chore`, `perf`. Scope = the module (`tasks`, `finance`, `auth`, `db`, …). Summary in the imperative, ≤72 characters. A body explains *why* when it isn't obvious, and references the FR/D/ADL ids it implements.
- AI-made commits end with a `Co-authored-by:` trailer identifying the agent.
- **One concern per commit; one module per pull request** (PRD §4 bug-fix pass, ARCHITECTURE §16.3). On `stage`, "one pull request" means one coherent group of commits for one task. A schema change ships in the same group as the code and docs that need it.
- **Pull request description** (written by the owner from the commit bodies): what changed, why (FR/D ids), how it was tested, screenshots for UI changes, migration notes, doc updates. Commit bodies must therefore carry this information.
- **Before committing:** `git status` and `git diff --staged` must show **only** files related to the task.
  - Don't stage or commit pre-existing uncommitted changes you didn't make (e.g. modified `.github/agents/*` files): ask the owner what to do with them.
  - Never commit `.env*` files (except `.env.example`), build output, `test-results/`, `node_modules/` or real data.
  - Never commit the Android signing keystore, `google-services.json`, or the generated `plos-mobile/android/` folder.
- **Forbidden without explicit owner approval:** force-push, rebase or amend of pushed commits, deleting branches, rewriting history, `git reset --hard` on shared branches, and changing the git hooks or CI to skip checks.
- **Push only to `stage`**, only when the owner asks (pushing the work of the current task is part of the agreed workflow), and only after the local checks in §14.4 pass.

---

## 4. Working method (every task)

1. **Read before writing.** Open the relevant sections of PRD, DESIGN, ARCHITECTURE, DATABASE and API for the task. Note the requirement ids.
2. **Inspect existing code.** Find the module's current service, repository, routes, components, hooks, schemas and tests. Search for similar existing code before creating anything new. Read the code you're going to change in full.
3. **Plan the smallest complete change.** List the files to touch. If the change needs something the documents don't define, stop and ask.
4. **Change only what the task needs.** No drive-by refactors, renames, reformatting of untouched code, or "while I'm here" fixes. Note unrelated problems in the pull request description (or tell the owner) instead.
5. **Reuse existing patterns** (§7). If an existing pattern conflicts with the documents, follow the documents and mention it.
6. **Write or update tests** for the behaviour you add or fix (§14). A bug fix starts with a failing test.
7. **Verify** with lint, type check, the tests that cover the change, and a build (§14.4). Check UI changes in the browser at mobile and desktop widths and in both themes.
8. **Update docs** in the same change when behaviour, schema, endpoints or decisions change (§15).
9. **Report** what changed, how it was verified, and anything left open.

**Rewrites:** the rebuild is a refactor in place (PRD D1). Rewrite a file only when the documents require a different structure *and* a smaller change can't get there. Say so in the pull request.

---

## 5. Code quality and naming

### 5.1 General
- **Language:** TypeScript only (strict), for app code, scripts and tests. No `.js` files except `public/sw.js` and config files that must be JS.
- **Small, single-purpose functions and files.** A file over ~300 lines or a function over ~50 lines is a signal to split, along the existing layer boundaries.
- **Pure where possible:** business rules (ranking, risk tiers, CSV parsing, classification, planning maths, detectors) are pure functions with no I/O, tested directly.
- **No dead code:** no commented-out code, unused exports, `console.log`, `debugger` or TODOs without an owner-approved issue reference.
- **Comments explain *why*, not *what*.** Reference requirement ids for non-obvious rules (`// FR-FIN-01b: card bill payments never count as spending`).
- **Formatting:** Prettier and ESLint (flat config) are the only style authorities. Don't fight them, don't disable rules in-line without a comment explaining why, and never disable `security`, `react-hooks` or the import-boundary rules.
- **Dates and money** go only through `lib/dates` (IST) and `lib/money` (Decimal, en-IN formatting). No ad-hoc `new Date()` arithmetic for calendar days, and no floating-point money maths.

### 5.2 Naming
| Thing | Convention | Example |
|---|---|---|
| Files (components) | PascalCase `.tsx` | `TaskRow.tsx` |
| Files (other) | kebab-case or the role name used in ARCHITECTURE §4 | `service.ts`, `repo.ts`, `rate-limit.ts` |
| React components, types, interfaces, Zod schemas | PascalCase | `TaskRow`, `RankedItem`, `CreateTaskInput` |
| Functions, variables | camelCase, verb-first for functions | `completeTask`, `isOverdue` |
| Constants | UPPER_SNAKE for true constants | `MAX_DO_NOW_ITEMS` |
| Booleans | `is/has/can/should` prefix | `hasOverlap` |
| Prisma models / fields | As DATABASE.md (PascalCase models, camelCase fields mapped to snake_case) | `FinanceTransaction.occurredOn` → `occurred_on` |
| API paths | As API.md (kebab-case plural nouns, action sub-paths) | `/api/daily-entries/:date`, `/api/tasks/:id/complete` |
| Error codes | UPPER_SNAKE from API.md §5 | `IMPORT_UNMAPPED` |
| AI action types / nudge kinds / job names | dotted or snake names from the registries | `task.create`, `budget_line`, `morning` |
| Query keys (TanStack) | Arrays starting with the module | `['tasks', view, filters]` |

Use the **product vocabulary** from PRD/DESIGN in code and UI text: *pillar*, *One Thing*, *Do now*, *Today*, *inbox*, *approval*, *snapshot*. Don't invent synonyms.

---

## 6. Project and folder structure

- **Follow ARCHITECTURE §4 exactly.** New files go where that tree says. Don't create new top-level folders or alternative structures (`utils/`, `helpers/`, `services/` at the root, etc.).
- **Layer rules (ARCHITECTURE §3.1), enforced by ESLint:**

| Layer | May use | Must never use |
|---|---|---|
| `app/` pages | Services, `features/*`, `components/*`, `lib/*` | Prisma, repositories |
| `app/api/*` handlers | Services, `lib/*` (incl. the route wrapper) | Prisma, repositories, `features/*` |
| `features/<module>` (client) | `components/*`, browser-safe `lib/*`, shared Zod schemas | `server/*`, Prisma, secrets, `process.env` (except `NEXT_PUBLIC_*` through `lib/env` client exports) |
| `server/<module>/service` | Its own repository, other modules' **services**, `server/ai`, `lib/*` | Another module's repository, `features/*` |
| `server/<module>/repo` | `lib/db` | Anything outside `server/` and `lib/` |
| `components/*` | Browser-safe `lib/*` | `server/*`, `features/*` |

- Every file under `server/` starts with the `server-only` import.
- **One module = one folder in each layer** (`features/tasks`, `server/tasks`, `app/api/tasks`). Cross-module logic goes through services, never shared repositories.
- **Shared Zod schemas** live in `features/<module>/schemas.ts` and are imported by both the client and the route handler. Don't duplicate validation.
- **No Server Actions** (ARCHITECTURE §3.2). Data changes go through the API with TanStack Query mutations.
- **Android app (`plos-mobile/`, ARCHITECTURE §19):**
  - Follow the §19.1 tree and its layer rules. Only `lib/api` calls `fetch`; only `lib/store` opens the local database; only `lib/auth` reads the Keystore.
  - It may import from `plos-app/src` **only** what ARCHITECTURE §19.3 lists (validators, pure rules, type-only response shapes). Never copy that code into `plos-mobile`, and never import anything from `plos-app/src/server`, its components or its hooks.
  - A file that `plos-mobile` imports must stay free of `server-only`, Next.js, Prisma, React DOM and browser-only APIs. If a web change needs one of those there, split the file first.
  - Every change the app can make is declared `queue` or `online-only` in `features/<module>/offline.ts`. Unlisted means `online-only`.
  - No secret is ever built into the app: no AI key, no server token, no API address in source.
  - TypeScript only. If a native feature seems to need Kotlin or Java, stop and ask the owner.

---

## 7. Component and code reuse

- **Design system first.** UI is built from `components/ui` and `components/layout` primitives defined in DESIGN §8: Button, Card, ListRow, TaskRow, Badge/Chip, ActionItem, PillarCard, Stat, Progress, Chart, Notice, Toast, Dialog, Sheet, Menu, Skeleton, EmptyState, ErrorState, Stepper, DayNavigator, TimeBlock, ApprovalCard.
  - Before creating a component, search for an existing one.
  - Extend it with a variant if needed, as long as DESIGN.md allows that variant.
- **Tokens only.** No hard-coded colours, sizes, spacing, radii, shadows or durations. Use the DESIGN §3–§6 and §11.2 tokens through Tailwind theme values. Adding a token or component means updating DESIGN.md in the same change (DESIGN §16).
- **States are not optional.** Every data region implements loading, empty, error and (where relevant) offline states using the shared components (DESIGN §10).
- **Server-side reuse:**
  - One route wrapper (`lib/http`) for auth, origin check, parsing, error mapping and logging.
  - One error type (`AppError`).
  - One AI gateway (`server/ai/gateway`).
  - One notification dispatcher.
  - One import pipeline per source.

  Never call Prisma, Portkey, Resend, web-push or Storage directly from anywhere except their single owning module.
- **Don't copy-paste logic.** If the same rule is needed twice, move it to the owning service or a pure helper in that module.
- **Accessibility is part of reuse:** use Radix primitives for dialogs, popovers, menus, tabs and tooltips; never hand-roll focus trapping or keyboard handling.

---

## 8. Dependency management

- **The dependency list is ARCHITECTURE §2.4** (web) **and §19.2** (Android app). Remove what it says to remove, add only what it says to add.
- **Any new dependency needs owner approval** and an ADL entry. The pull request must say why existing packages, platform APIs (`Intl`, `crypto`, `fetch`, Web APIs) or a small local helper can't do the job.
- **Prefer, in order:** platform/Node APIs → existing dependencies → a small local helper → a new, well-maintained package.
- **Never add:** another UI kit, CSS-in-JS, state library, ORM, HTTP client (`axios`), date library, chart library, analytics/tracking SDK, or anything that requires Docker or a native build step on Windows.
- **Versions:** use exact or caret ranges consistent with the repo. `package-lock.json` is always committed with `package.json` changes; install with `npm ci` in CI. Use stable releases only (no `beta`/`rc`, e.g. Prisma stays on the latest **7.x**, not the 8 release candidate).
- **Security:** don't add packages with known critical vulnerabilities. Check `npm audit` output for new or changed packages and report findings.
- Upgrades are their own pull requests (`chore(deps): …`), except the planned Step 0 upgrade (PRD D2).

---

## 9. Type safety

- `strict: true` (plus `noUncheckedIndexedAccess`, `noImplicitOverride`, `exactOptionalPropertyTypes` when Step 0 enables them). The build fails on type errors.
- **No `any`.** Use `unknown` and narrow it. `as` casts only when the reason is documented in a comment (e.g. after a Zod parse). No `@ts-ignore`; `@ts-expect-error` only with a reason and a linked issue.
- **Validation at every boundary:** HTTP input, external API responses (Portkey JSON, push/email responses), imported files, environment variables (`lib/env`), JSON columns read from the database, and the Life-Board and planner payloads. Types for these come from Zod (`z.infer` for parsed output, `z.input` for form input, the existing v1 convention).
- **Prisma types stay in repositories.** Repositories return plain domain types; services and handlers never expose Prisma objects or `Decimal` instances. Money crosses the API as strings (API §3.1).
- **Enums** come from DATABASE §3 (Prisma enums for closed sets; registry string unions for `nudges.kind`, `ai_actions.type`, `job_runs.job`, `ai_usage.feature`).
- **Exhaustive handling:** `switch` statements over unions/enums end with an exhaustiveness check.
- **API types:** request/response types are derived from the shared Zod schemas; the client never hand-writes response shapes.

---

## 10. Error handling

- **Follow ARCHITECTURE §12 and API §5 exactly.** Throw `AppError(code, safeMessage, …)` for expected failures; let the route wrapper map everything else to `INTERNAL`.
- **Only codes from API §5.** A new code needs an API.md update in the same change.
- **Messages:**
  - Safe to show the user, and they say how to fix the problem.
  - **Never** include stack traces, SQL, provider responses, money amounts, health values, names, emails or file contents.
- **Never swallow errors.** Every `catch` either handles the error (fallback, retry, user message) or re-throws with context. Empty catches are forbidden.
- **Never half-write.** Multi-step writes use `prisma.$transaction`. External calls (AI, email, push, storage) happen **outside** database transactions; their results are written afterwards.
- **AI failures degrade, they don't break:**
  - rule-based fallback + `aiStatus: "FALLBACK"`;
  - only AI-only endpoints return `AI_*` codes (API §5).
- **Jobs** record failures in `job_runs` and are retried by the next tick (≤3). Don't add another retry loop.
- **Client:**
  - TanStack Query retry rules per API §13.3.
  - Instant updates roll back on error.
  - Every page region has an error boundary showing the DESIGN §8.19 error state.

---

## 11. Security and secrets

- **Secrets never reach the client.**
  - Only `NEXT_PUBLIC_APP_URL` and `NEXT_PUBLIC_VAPID_PUBLIC_KEY` may be public.
  - Server code imports `server-only`.
  - Never read `process.env` outside `lib/env`.
  - The Android app holds only its own session token (in the Keystore) and its build-time API address.
- **Never commit secrets:** `.env.local`, `.env.test` and `.env.production.local` stay untracked. `.env.example` contains names and comments only. If a secret is ever committed, stop and tell the owner immediately (it must be rotated); don't try to rewrite history yourself.
- **Never print, log, paste or echo** secrets, tokens, cookies, passwords, connection strings, or the contents of `.env*` files: not in terminal output, test snapshots, pull request text or chat.
- **Authorisation is server-side, always** (API §2.2):
  - identity comes from the credential only;
  - every id is looked up with the `userId`;
  - linked ids are ownership-checked;
  - non-GET cookie requests pass the origin check.

  Never trust client-sent `userId`, roles, tiers or prices.
- **Auth module (AD3):** changes must keep the ARCHITECTURE §7.5 checklist passing. Never weaken cookie flags, hashing, rate limits or reset rules.
- **AI:**
  - Risk tiers are decided in code (`server/ai/actions/risk.ts`), never by the model.
  - Tier-3 actions are never added to the registry.
  - Untrusted text (notes, journal, imports) goes into marked data sections of prompts.
  - Model output is never rendered as HTML.
- **Logging:** use `lib/logger` only (redacting). Never log bodies, query strings, amounts, notes, health values, names, emails, tokens or file contents (ARCHITECTURE §13).
- **Data:** no real personal data in seeds, fixtures, tests, screenshots, docs or commit messages (PRD principle 6). Never copy production data into dev/test.
- **Dangerous operations** (dropping tables, `migrate reset`, deleting Storage objects, touching staging/production config, revoking tokens) need explicit owner approval each time.
- **Security review:** changes to auth, tokens, the ingest endpoint, cron endpoints, RLS or the AI action pipeline need a security review before release.

---

## 12. Database access

- **Prisma in repositories only** (`server/<module>/repo.ts`). Every query on user-owned data filters by `userId`. No exceptions, including in jobs and AI tools.
- **Schema changes:**
  1. Update `prisma/schema.prisma` **and** DATABASE.md.
  2. Create a migration with `prisma migrate dev --name <yyyymmddhhmm_description>` against the **local dev database only**.
  3. Add CHECKs, partial indexes and `ENABLE ROW LEVEL SECURITY` + `REVOKE` as raw SQL in that migration (DATABASE §11, §14).
  4. Make it expand → contract (DATABASE §17.1).
- **Never** run `prisma db push`, `prisma migrate reset`, or any migration command against staging or production. CI applies migrations there.
- **No raw SQL in app code** except reviewed, parameterised aggregate queries inside a repository, with a comment explaining why. Never build SQL by string concatenation.
- **Transactions** for every multi-row write that must be all-or-nothing (imports, approvals, review finalisation, day-plan creation, account deletion).
- **Repeat safety** relies on the database's unique keys (`fingerprint`, `content_hash`, `job_runs.key`, `notification_logs.key`). Handle unique violations (`CONFLICT` or a no-op) instead of checking first and then inserting, which races.
- **Performance:**
  - Avoid N+1 queries (use `include`/`select` or batched queries).
  - Select only the fields you need.
  - Use cursor pagination.
  - Add an index only for a real query, and add it to DATABASE §12.
- **Money** is `Decimal` end to end; **calendar dates** are `@db.Date` in IST; **times of day** are minutes (DATABASE §2).

---

## 13. API access

- **Endpoints are defined by API.md.** Don't add, rename or change an endpoint's shape without updating API.md in the same change, and only for a documented requirement.
- **Every handler uses the route wrapper.** It: declares its auth mode (session / token+scope / cron / public); parses input with the shared Zod schema; calls **one service function**; returns the envelope. Handlers contain no business logic.
- **Conventions (API §3):**
  - camelCase JSON;
  - money as strings, dates `YYYY-MM-DD`, ISO timestamps;
  - cursor pagination (`limit` ≤100);
  - `Cache-Control: no-store`;
  - `X-Request-Id`;
  - `Idempotency-Key` on creates;
  - `expectedUpdatedAt` on autosave documents.
- **Status codes and error codes** exactly as API §3.3 and §5.
- **External API** (`/api/ext/v1/*`) is versioned. Breaking changes need `v2` and owner approval. CORS only for the token's allowed origin (API §8.2).
- **Client data access** only through `features/<module>/hooks.ts` (TanStack Query) calling the documented endpoints. Components never call `fetch` directly.
- **Outbound integrations:**
  - **Portkey:** only through `server/ai/gateway` (API §10.1).
  - **Resend:** only through `server/notifications/email`.
  - **Web Push:** only through `server/notifications/push`.
  - **Storage:** only through the storage helper.

  Respect their time limits, retry rules and privacy rules.
- **Rate limits** from API §11 are applied in the wrapper, not ad hoc.

---

## 14. Testing

### 14.1 What to test
Follow ARCHITECTURE §15.

| Change | Required tests |
|---|---|
| Pure rule (parser, classifier, ranking, risk tier, detector, planning maths, formatting) | Unit tests covering normal, edge and invalid cases |
| Service / repository / route | Integration tests against `plos_test`, including **another user's id → `NOT_FOUND`**, validation errors, and transaction rollback |
| New or changed endpoint | Covered by the automatic auth sweep (no session → 401; foreign Origin → 403); add its own integration tests |
| User journey or screen | Playwright E2E for the affected PRD journey (J1, J2, J4, J5, J7, Planning, import, approvals) at desktop and Pixel 7 sizes; axe checks in both themes |
| AI feature | Tests with the `fake` provider: schema contract, fallback path, guardrails, prompt-injection fixture |
| Bug fix | A failing test that reproduces the bug, written first |
| Kept v1 module | Its regression suite as part of the bug-fix pass (PRD §4) |
| Auth | The full ARCHITECTURE §7.5 checklist stays green |
| Android app: sync, reminders, API client, updates | Unit tests with a fixed clock: queue order, temporary ids, retries, each conflict outcome, the offline registry, reminder times against the shared rules |
| Android app: a file shared from `plos-app/src` changed | `plos-mobile` type check and `expo export` (CI runs both for those paths) |

### 14.2 Test rules
- Tests use **made-up data only** (factories and `tests/fixtures`). No real names, amounts or dates.
- **No real external calls in tests:** AI uses `AI_PROVIDER=fake`; email and push are captured; Storage is mocked.
- Tests are deterministic: fixed clock in IST for date logic; no dependence on order or timing.
- Don't weaken, skip (`.skip`, `.only`) or delete existing tests to make a change pass. If a test is wrong, explain why and fix it in the same pull request.
- Snapshot tests only for stable, non-sensitive output; never snapshot personal-looking data.

### 14.3 Test database (no Docker, no local Postgres)
- **Integration and E2E tests run in CI** against the GitHub Actions Postgres service (`plos_test`), never locally (PD3).
- Locally, run lint, type check, unit tests and build. **Say clearly in the commit body and the report** that database tests were verified only in CI.
- A test run must never touch dev, staging or production databases.

### 14.4 Checks before declaring a task done
Run from `plos-app/`; the exact script names are defined in `package.json` during Step 0:
1. Lint + format check
2. Type check
3. Unit tests for the changed area
4. Integration tests for the changed area
5. Build
6. E2E for the affected journey (when UI or flows changed)

If a check can't run locally (e.g. no test database yet), say so explicitly and rely on CI. **Never report "done" with failing or skipped checks.**

**Android app changes:** run from `plos-mobile/`: lint + format check, type check, unit tests, and `expo export` in place of the build. The APK, the emulator journeys and anything on a real phone are verified in CI or by the owner; say which in the commit body and the report.

---

## 15. Documentation

- **Same change, same pull request:** update the relevant document whenever you change:

| What changed | Document to update |
|---|---|
| A requirement's behaviour | PRD.md (only with owner approval) |
| A token or component | DESIGN.md |
| Structure, stack, auth, jobs or environments | ARCHITECTURE.md + an ADL entry in `docs/AGENT-ARCHITECT.md` |
| Schema | DATABASE.md |
| An endpoint, error code or rate limit | API.md |

- **ADL entries** (`docs/AGENT-ARCHITECT.md`): number, date, context, decision, consequences, the requirement/decision ids involved.
- **README:** keep `README.md` and `plos-app/README.md` accurate for setup (no Docker), scripts and environment variable *names*.
- **Runbook:** `docs/RUNBOOK.md` holds the operational procedures: scheduler setup, backup and restore, domain cutover, secret rotation. Update it when a procedure changes.
- **`.env.example`:** update it whenever a variable is added, renamed or removed (names and comments only).
- **No new planning or notes markdown files** in the repo unless the owner asks for them.
- **Docs use made-up examples only.**

---

## 16. Definition of done

A task is done only when **all** of these are true:
- [ ] The requirement ids it implements are met, as written in PRD/DESIGN/API/DATABASE.
- [ ] Existing code was inspected and reused; no unrelated files changed.
- [ ] Layer, naming, type-safety and error-handling rules are followed; no `any`, dead code or hard-coded design values.
- [ ] Every data region has loading/empty/error states; accessibility checks pass (DESIGN §13).
- [ ] Ownership scoping and server-side authorisation are in place and tested.
- [ ] No secrets or personal data in code, tests, logs or docs.
- [ ] Tests were added or updated, and all checks in §14.4 pass (or CI is green).
- [ ] Docs and the ADL are updated where required.
- [ ] Commits use the personal identity (§3.1), the right branch and message format, and contain only task-related files.

---

## 17. Stop and ask the owner when
- A document conflicts with another document or with the request.
- A requirement is missing or unclear, or the task would add something not in the documents.
- A new dependency, external service, environment variable, token scope or permission seems necessary.
- A change touches production, staging, secrets, the git account/remote, `production-main`, or the scheduler/backup setup.
- A destructive or irreversible operation is needed (data deletion, migration reset, history rewrite, force-push).
- Git authentication fails, or the identity/remote checks in §3.1 don't match.
- There are pre-existing uncommitted changes in files the task needs to touch.
- Tests can't be made to pass without weakening them.
