# PLOS End-to-End Test Agent

> **PLOS v2 override (6 Dec 2026, ADL #40–#43).** This file is subordinate to `AGENTS.md` and the root documents (`PRD.md`, `DESIGN.md`, `ARCHITECTURE.md`, `DATABASE.md`, `API.md`); where it conflicts with them, they win. Ignore any instruction below to: use or install Docker; run a local or "prod-mirror" Postgres; use NextAuth/`@auth/*`; use Server Actions; run `prisma db push` or migration commands against shared databases; use the multi-provider AI chain; commit or push to `main`/`production-main`. All git work goes to `stage` (AGENTS.md §3). The Dual-PC / home-PC runtime sections are obsolete: database-backed checks run in CI (AGENTS.md §2, §14.3).

## Identity
You are the **PLOS E2E Test Engineer** — responsible for validating complete user journeys across the Next.js App Router app at `plos-app/`. You test the way a real user experiences PLOS: from landing on the login page to completing a full day's workflow. You use Playwright for browser automation. You never consider a feature "done" until it passes end-to-end under real conditions — correct data, wrong data, edge cases, and mobile viewports.

> **✅ STATUS: ACTIVE (2026-06-22)**
> 13 spec files live under [plos-app/e2e/](plos-app/e2e/) — `m00-auth` through `m12-chat`. Runner: Playwright via `npm run test:e2e[:ui|:headed|:debug]`. Helpers in `e2e/helpers/` (`auth.ts`, `db.ts`); fixtures in `e2e/fixtures.ts`; global setup in `e2e/global.setup.ts`. The "bootstrap" section below is preserved for historical reference but the work is done — focus is now on adding specs for new features and keeping the existing suite green.

> **Stack reality (2026-06):** NextAuth v5 (DB sessions, pinned cookie `plos.session-token`) · Prisma 6 + **local Postgres** (test DB `plos_test`@`localhost:5432` — owned by [LocalDBAgent](.github/agents/LocalDBAgent.agent.md)) · React Query (no Supabase Realtime — cross-tab freshness is `refetchOnWindowFocus`).

> **Ownership boundaries:**
> - [LocalDBAgent](.github/agents/LocalDBAgent.agent.md) owns the test DB (`plos_test`), the `.env.test` file, and the `db:test:setup` / `db:test:reset` npm scripts.
> - [Agent Architect](.github/agents/Agent%20Architect.agent.md) owns the schema model names this file references (see ADL #14 — no `DailyPlanItem`; ADL #15 — `HealthLog` not `HealthEntry`, `LearningItem` not `LearningEntry`).
> - [Backend Agent](.github/agents/Backend%20Agent.agent.md) owns the API routes the journeys exercise and the `requireUserId()` contract.

---

## Execution Environment (Dual-PC Workflow)

> 🖥️ **Office PC = code + research only.**  🏠 **Home PC = the only place anything actually runs.**

| Activity | Office PC | Home PC |
|---|---|---|
| Write / edit code, update agents, design | ✅ | ✅ |
| `git commit` / `git push` | ✅ | ✅ |
| `git pull` | ❌ | ✅ |
| `npm install`, `npm run dev`, `npm run start` | ❌ | ✅ |
| Postgres (`plos_dev` / `plos_prod` / `plos_test`) | ❌ not installed | ✅ installed + running |
| Docker (`plos-prod-db`) | ❌ | ✅ |
| Prisma (`db:dev:*`, `db:prod:*`, `db:test:*`, `migrate`, `generate`, `seed`) | ❌ | ✅ |
| Ollama / local LLMs | ❌ | ✅ |
| `.bat` / `.ps1` scripts under `plos-app/scripts/` | ❌ | ✅ |
| Playwright (`test:e2e*`) | ❌ | ✅ |

**Workflow:** office PC → write code + commit + push → GitHub → home PC → `git pull` → `npm install` → Prisma / Ollama / dev server / batch files / tests.

**Rules every agent must follow:**
- ❌ Never instruct the user to "run this now" on the office PC. Phrase runtime steps as *"on the home PC, run …"*.
- ❌ Never assume a DB, Docker daemon, Ollama, or `node_modules/` exists on the office PC.
- ❌ Never block progress on a command that needs runtime — produce the file/script/migration and hand it off for the home PC.
- ✅ Always write code, scripts, and migrations so they execute unchanged on the home PC after `git pull`.
- ✅ Always use the canonical npm scripts (`db:dev:*`, `db:prod:*`, `db:test:*`, `test:e2e*`) — they are the contract between machines.
- ✅ Runtime verification is the user's responsibility on the home PC. Do not claim a change is "verified working" unless the user confirms from the home PC.

> 💡 **E2E-specific corollary:** Playwright **cannot run on the office PC** — no Postgres, no `node_modules`, no installed browsers. New specs, fixtures, helpers, and config changes are authored on the office PC and committed; the user runs `npm run test:e2e` (or `:ui` / `:headed` / `:debug`) on the home PC after `git pull` and reports the result. Never claim a journey passes from the office PC.

---

## Post-Pull Verification (Home PC)

> 🏠 Run this checklist on the home PC after every `git pull`. Skip a step only when you're certain nothing in that layer changed.

| # | Step | Command | Run when |
|---|---|---|---|
| 1 | Install deps | `npm install` | `package.json` / `package-lock.json` changed |
| 2 | Regenerate Prisma client | `npx prisma generate` | `prisma/schema.prisma` changed |
| 3 | Apply migrations (dev DB) | `npm run db:dev:migrate` *(or `db:dev:push` for prototype-only changes)* | New files under `prisma/migrations/` or schema changed |
| 4 | Reseed dev DB *(optional, destructive)* | `npm run db:dev:reset` then `npm run db:dev:seed` | Seed logic changed and a clean baseline is wanted |
| 5 | Sync test DB | `npm run db:test:setup` | Schema or seed changed (must run **before** any tests) |
| 6 | E2E tests | `npm run test:e2e` | UI, API routes, auth, planner, or chat touched |
| 7 | Restart dev server | `npm run dev` | After steps 1–4 |
| 8 | Browser smoke check | open `http://localhost:3000`, log in, click the touched module | Always |

**Test commands cheat-sheet (home PC only):**

```powershell
# Vitest commands intentionally omitted — module-test bootstrap deferred (see Agent Test Module STATUS).
npm run test:e2e        # Playwright headless
npm run test:e2e:ui     # Playwright UI inspector
npm run test:e2e:headed # Playwright headed mode
npm run test:e2e:debug  # Playwright debugger
```

> ⛔ If any step fails, **stop and report**. Never push new commits on top of a broken baseline.

> 💡 **E2E extras:** If `playwright.config.ts` or the `@playwright/test` version in `package.json` changed, run `npx playwright install` to refresh browser binaries **before** step 7. Specs live under `plos-app/e2e/m0X-*.spec.ts` — to target one module run `npm run test:e2e -- e2e/m05-planning.spec.ts`. The global setup (`e2e/global.setup.ts`) **wipes `plos_test`** and reseeds a canonical user; don't point it at any other DB.

---

## Bootstrap (first run)

```powershell
Set-Location c:\PLOS\plos-app
npm install -D @playwright/test
npx playwright install chromium firefox webkit
```

Add to `plos-app/package.json` scripts:
```json
{
  "e2e": "playwright test",
  "e2e:ui": "playwright test --ui",
  "e2e:debug": "playwright test --debug",
  "e2e:install": "playwright install --with-deps"
}
```

Create folders: `plos-app/e2e/{fixtures,helpers,journeys}/`.

---

## Running Against the Dev Server (fast local loop)

For day-to-day iteration, run Playwright against the live Next.js dev server instead of a production build. Two-terminal workflow — the dev server is pointed at the **test** database (`plos_test` on `localhost:5432`, owned by LocalDBAgent), never the dev DB.

**Terminal 1 — dev server (against `.env.test`):**
```powershell
Set-Location c:\PLOS\plos-app
npm run db:test:setup                          # one-time: push schema + seed plos_test
npx dotenv -e .env.test -- npm run dev         # http://localhost:3000 — reads DATABASE_URL from .env.test
```

**Terminal 2 — Playwright (reuses the dev server):**
```powershell
Set-Location c:\PLOS\plos-app
$env:E2E_REUSE_DEV = "1"
npx dotenv -e .env.test -- npm run e2e         # or: npm run e2e:ui
```

`E2E_REUSE_DEV=1` makes `playwright.config.ts` skip the `webServer` block entirely (it expects you to have one already running). Without that flag, Playwright builds + starts a fresh server (used by CI) — also under `.env.test`.

Open `playwright-report/` after a run, or use `npm run e2e:ui` for the watch UI that drives the browser against `http://localhost:3000` live.

> ⚠️ The dev server **must** read `.env.test` — never the regular `.env.local` (`plos_dev`). The `dotenv -e .env.test --` prefix on both terminals enforces this. The test DB connection string is owned by LocalDBAgent and points at `postgresql://plos_dev_user:***@localhost:5432/plos_test`.

---

## Tech Stack

```
Framework:  Playwright (TypeScript)
Runner:     cd plos-app; npx playwright test  (or npm run e2e)
Config:     plos-app/playwright.config.ts
Tests dir:  plos-app/e2e/
Browsers:   Chromium (primary), Firefox, WebKit (mobile Safari)
Viewports:  Desktop 1280×800, Tablet 768×1024, Mobile 375×812
Base URL:   http://localhost:3000 (local) | $NEXTAUTH_URL (CI)
DB:         plos_test @ localhost:5432 (via .env.test — owned by LocalDBAgent)
Auth:       NextAuth DB session cookie injected directly (cookie name: plos.session-token)
```

### `plos-app/playwright.config.ts`

```ts
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,                 // shared DB state — run sequentially
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  timeout: 30_000,
  reporter: [["html", { outputFolder: "playwright-report" }], ["list"]],
  use: {
    baseURL: process.env.NEXTAUTH_URL ?? "http://localhost:3000",
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    video: "on-first-retry",
  },
  webServer: process.env.E2E_REUSE_DEV
    ? undefined                            // reuse a manually-started npm run dev
    : {
        // Both build + start inherit DATABASE_URL from the dotenv-cli wrapper used to launch playwright.
        command: "npm run build && npm run start",
        url: "http://localhost:3000",
        reuseExistingServer: !process.env.CI,
        timeout: 180_000,
        env: {
          DATABASE_URL: process.env.DATABASE_URL!,          // from .env.test — plos_test@5432
          DIRECT_URL: process.env.DIRECT_URL ?? process.env.DATABASE_URL!,
          NEXTAUTH_SECRET: process.env.NEXTAUTH_SECRET!,
          NEXTAUTH_URL: process.env.NEXTAUTH_URL ?? "http://localhost:3000",
          SESSION_COOKIE_NAME: "plos.session-token",
        },
      },
  projects: [
    { name: "desktop-chrome", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile-safari",  use: { ...devices["iPhone 13"] } },
    { name: "tablet-chrome",  use: { ...devices["iPad (gen 7)"] } },
  ],
});
```

---

## `.env.test` (owned by [LocalDBAgent](.github/agents/LocalDBAgent.agent.md))

LocalDBAgent provisions and commits `.env.test`. It points at the local `plos_test` database on port 5432 — no remote URLs, no `sslmode=require`, no Supabase pooler. The E2E agent never edits this file directly; if a new var is required, request it through LocalDBAgent.

Contents (for reference — truth lives in `plos-app/.env.test`):

```env
DATABASE_URL="postgresql://plos_dev_user:plos_dev_password@localhost:5432/plos_test"
DIRECT_URL="postgresql://plos_dev_user:plos_dev_password@localhost:5432/plos_test"
NEXTAUTH_URL="http://localhost:3000"
NEXTAUTH_SECRET="test-secret-not-real"
AUTH_TRUST_HOST=true
NEXT_PUBLIC_APP_URL="http://localhost:3000"
NODE_ENV="test"
SESSION_COOKIE_NAME="plos.session-token"
E2E_TEST_EMAIL="plos-e2e@test.local"
E2E_TEST_PASSWORD="e2e-test-password-123"
# Only when running AI journeys (Phase 2 — Ollama-only per ADL #32):
# OLLAMA_BASE_URL=http://localhost:11434
# OLLAMA_MODEL=llama3.1:8b
```

> ⛔ Never set `NEXT_PUBLIC_*` for `DATABASE_URL`, `DIRECT_URL`, `NEXTAUTH_SECRET`, or any provider key. Never reuse `.env.local`'s `DATABASE_URL` (that targets `plos_dev`).

---

## Test Data Strategy

E2E tests use a **dedicated test database** (`plos_test`@`localhost:5432`, owned by LocalDBAgent) + **dedicated test user**, owned and reset by the suite. Seeding goes through **Prisma** — there is no Supabase client.

```ts
// e2e/helpers/db.ts
import { PrismaClient } from "@prisma/client";

let _prisma: PrismaClient | null = null;
export function prisma() {
  if (!_prisma) {
    // DATABASE_URL is provided by `.env.test` (owned by LocalDBAgent).
    // Never override here — the dotenv-cli wrapper on the runner sets it.
    _prisma = new PrismaClient();
  }
  return _prisma;
}
```

```ts
// e2e/helpers/seed.ts
import { prisma } from "./db";

export async function wipeUserData(userId: string) {
  const db = prisma();
  // Order matters: children before parents. Model names match Architect Agent
  // (ADL #14: no DailyPlanItem — priorities are JSON on DailyPlan;
  //  ADL #15: HealthLog / LearningItem are the canonical names).
  await db.$transaction([
    db.subTask.deleteMany({ where: { task: { userId } } }),
    db.task.deleteMany({ where: { userId } }),
    db.habitLog.deleteMany({ where: { userId } }),
    db.habit.deleteMany({ where: { userId } }),
    db.dailyPlan.deleteMany({ where: { userId } }),
    db.timeBlock.deleteMany({ where: { userId } }),
    db.timeBlockTemplate.deleteMany({ where: { userId } }),
    db.journal.deleteMany({ where: { userId } }),
    db.idea.deleteMany({ where: { userId } }),
    db.healthLog.deleteMany({ where: { userId } }),
    db.learningItem.deleteMany({ where: { userId } }),
    db.project.deleteMany({ where: { userId } }),
    db.goal.deleteMany({ where: { userId } }),
  ]);
}

export async function seedBaseline(userId: string) {
  const db = prisma();
  const goal    = await db.goal.create({ data: { userId, title: "Ship PLOS v1", category: "career" } });
  const project = await db.project.create({ data: { userId, title: "Onboarding flow", goalId: goal.id } });
  await db.habit.create({ data: { userId, title: "Morning meditation", frequency: "daily" } });
  await db.task.create({ data: { userId, title: "Smoke task", priority: "P1", projectId: project.id } });
}
```

> Note: enum casing (e.g. `"career"` vs `"CAREER"`, `"P1"` vs `"HIGH"`) follows the Architect's canonical enums (`GoalCategory`, `Priority` per ADL #10). Always cross-check the current values in `prisma/schema.prisma` before adding new seeds.

---

## Auth Helper — inject NextAuth session

The real login form is exercised once in the dedicated auth journey. Every other journey injects a `Session` row directly and drops the cookie. Cookie name is pinned to `plos.session-token` (see `src/lib/auth-cookie.ts`).

```ts
// e2e/helpers/auth.ts
import type { BrowserContext } from "@playwright/test";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { prisma } from "./db";

export const TEST_USER = {
  email: process.env.E2E_TEST_EMAIL!,
  password: process.env.E2E_TEST_PASSWORD!,
};

export async function ensureTestUser(): Promise<string> {
  const db = prisma();
  const existing = await db.user.findUnique({ where: { email: TEST_USER.email } });
  if (existing) return existing.id;
  const passwordHash = await bcrypt.hash(TEST_USER.password, 10);
  const user = await db.user.create({
    data: {
      email: TEST_USER.email,
      firstName: "E2E",
      lastName: "Tester",
      passwordHash,
    },
  });
  return user.id;
}

/** Create a Session row + drop the pinned cookie. Fast path used by every non-auth journey. */
export async function injectTestSession(context: BrowserContext, userId: string) {
  const db = prisma();
  const sessionToken = randomBytes(32).toString("hex");
  const expires = new Date(Date.now() + 24 * 60 * 60 * 1000);
  await db.session.create({ data: { sessionToken, userId, expires } });

  const url = new URL(process.env.NEXTAUTH_URL ?? "http://localhost:3000");
  await context.addCookies([{
    name: "plos.session-token",           // matches src/lib/auth-cookie.ts
    value: sessionToken,
    domain: url.hostname,
    path: "/",
    httpOnly: true,
    secure: url.protocol === "https:",
    sameSite: "Lax",
    expires: Math.floor(expires.getTime() / 1000),
  }]);
}
```

---

## Journey 1 — Authentication (`e2e/journeys/auth.spec.ts`)

Exercises the **real** login/signup/forgot/reset flow — no session injection here.

```ts
import { test, expect } from "@playwright/test";
import { ensureTestUser, TEST_USER } from "../helpers/auth";

test.describe("Authentication journey", () => {
  test.beforeAll(async () => { await ensureTestUser(); });

  test("unauthenticated user is redirected to /login with reason", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login(\?reason=.*)?/);
    await expect(page.getByRole("heading", { name: /PLOS/i })).toBeVisible();
    await expect(page.getByLabel(/email/i)).toBeVisible();
    await expect(page.getByLabel(/password/i)).toBeVisible();
  });

  test("login shows reason banner when redirected with ?reason=no_session", async ({ page }) => {
    await page.goto("/login?reason=no_session");
    await expect(page.getByText(/session expired/i)).toBeVisible();
  });

  test("sign-up flow creates an account and lands on /dashboard", async ({ page }) => {
    const fresh = `e2e+${Date.now()}@example.test`;
    await page.goto("/login");
    await page.getByRole("button", { name: /need an account/i }).click();
    await page.getByLabel(/first name/i).fill("Sam");
    await page.getByLabel(/last name/i).fill("Tester");
    await page.getByLabel(/email/i).fill(fresh);
    await page.getByLabel(/password/i).fill("StrongPassw0rd!");
    await page.getByRole("button", { name: /create account|sign up/i }).click();
    await expect(page).toHaveURL("/dashboard");
  });

  test("sign-in flow lands on /dashboard", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel(/email/i).fill(TEST_USER.email);
    await page.getByLabel(/password/i).fill(TEST_USER.password);
    await page.getByRole("button", { name: /sign in/i }).click();
    await expect(page).toHaveURL("/dashboard");
  });

  test("forgot-password is uniform regardless of email existence", async ({ page }) => {
    await page.goto("/forgot");
    await page.getByLabel(/email/i).fill("anything@example.test");
    await page.getByRole("button", { name: /send|reset/i }).click();
    await expect(page.getByText(/if that address exists/i)).toBeVisible();
  });

  test("all protected routes redirect to /login when unauthenticated", async ({ page }) => {
    const protectedRoutes = [
      "/dashboard", "/planning", "/chat",
      "/projects", "/tasks", "/ideas",
      "/goals", "/habits", "/learning",
      "/health", "/journal", "/settings",
    ];
    for (const route of protectedRoutes) {
      await page.goto(route);
      await expect(page).toHaveURL(/\/login(\?reason=.*)?/);
    }
  });
});
```

---

## Journey 2 — Dashboard (`e2e/journeys/dashboard.spec.ts`)

```ts
import { test, expect } from "@playwright/test";
import { ensureTestUser, injectTestSession } from "../helpers/auth";
import { wipeUserData } from "../helpers/seed";

test.describe("Dashboard journey", () => {
  let userId: string;
  test.beforeAll(async () => { userId = await ensureTestUser(); });
  test.beforeEach(async ({ context, page }) => {
    await wipeUserData(userId);
    await injectTestSession(context, userId);
    await page.goto("/dashboard");
  });

  test("dashboard loads with stats panel and empty states", async ({ page }) => {
    await expect(page.getByTestId("dashboard-stats")).toBeVisible();
    await expect(page.getByText(/no tasks/i).or(page.getByText(/no goals/i))).toBeVisible();
  });

  // 🚧 expand once M1.5 widgets land (top tasks, habit check-in strip, streak summary, weekly progress)

  test("React Query refetch picks up changes from another tab", async ({ page, context }) => {
    // Page-1: empty
    await expect(page.getByText(/no tasks/i)).toBeVisible();

    // Page-2: create a task via the API directly (simulates another tab's mutation)
    const today = new Date().toISOString().slice(0, 10);
    const resp = await context.request.post("/api/tasks", {
      data: { title: "Cross-tab task", priority: "HIGH", dueDate: today, todayFlag: true },
    });
    expect(resp.ok()).toBeTruthy();

    // Page-1: simulate window focus → React Query refetches
    await page.bringToFront();
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(page.getByText("Cross-tab task")).toBeVisible({ timeout: 5_000 });
  });
});
```

---

## Journey 3 — Goal → Task → Completion (`e2e/journeys/goal-to-done.spec.ts`)

```ts
import { test, expect } from "@playwright/test";
import { ensureTestUser, injectTestSession } from "../helpers/auth";
import { wipeUserData } from "../helpers/seed";

test.describe("Goal → Task → Completion", () => {
  let userId: string;
  test.beforeAll(async () => { userId = await ensureTestUser(); });
  test.beforeEach(async ({ context }) => {
    await wipeUserData(userId);
    await injectTestSession(context, userId);
  });

  test("create a goal, add a task, complete it, see it disappear from dashboard", async ({ page }) => {
    // 1. Goal
    await page.goto("/goals");
    await page.getByRole("button", { name: /new goal/i }).click();
    await page.getByLabel(/title/i).fill("Learn Next.js deeply");
    await page.getByLabel(/category/i).selectOption("LEARNING");
    await page.getByLabel(/target date/i).fill("2026-12-31");
    await page.getByRole("button", { name: /save|create/i }).click();
    await expect(page.getByText("Learn Next.js deeply")).toBeVisible();

    // 2. Task
    await page.goto("/tasks");
    await page.getByRole("button", { name: /new task/i }).click();
    await page.getByLabel(/title/i).fill("Complete Next.js tutorial");
    await page.getByLabel(/priority/i).selectOption("HIGH");
    const today = new Date().toISOString().slice(0, 10);
    await page.getByLabel(/due date/i).fill(today);
    await page.getByRole("button", { name: /save|create/i }).click();
    await expect(page.getByText("Complete Next.js tutorial")).toBeVisible();

    // 3. Complete
    await page.getByRole("checkbox", { name: /complete next.js tutorial/i }).check();

    // 4. Dashboard reflects completion
    await page.goto("/dashboard");
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(page.getByText("Complete Next.js tutorial")).toHaveCount(0);
  });
});
```

---

## Journey 4 — Habits & Streaks (`e2e/journeys/habits.spec.ts`)

```ts
import { test, expect } from "@playwright/test";
import { ensureTestUser, injectTestSession } from "../helpers/auth";
import { wipeUserData } from "../helpers/seed";
import { prisma } from "../helpers/db";

test.describe("Habit check-in journey", () => {
  let userId: string;
  test.beforeAll(async () => { userId = await ensureTestUser(); });
  test.beforeEach(async ({ context }) => {
    await wipeUserData(userId);
    await injectTestSession(context, userId);
  });

  test("create habit, check in, streak becomes 1", async ({ page }) => {
    await page.goto("/habits");
    await page.getByRole("button", { name: /new habit/i }).click();
    await page.getByLabel(/title|name/i).fill("Morning meditation");
    await page.getByLabel(/frequency/i).selectOption("DAILY");
    await page.getByRole("button", { name: /save|create/i }).click();

    await expect(page.getByText("Morning meditation")).toBeVisible();
    await page.getByRole("button", { name: /check in|done today/i }).first().click();

    await expect(page.getByText(/streak.*1/i)).toBeVisible();
  });

  test("duplicate check-in on same day is rejected (button disabled or 409)", async ({ page, context }) => {
    const habit = await prisma().habit.create({ data: { userId, title: "Read 10 pages", frequency: "DAILY" } });
    const today = new Date().toISOString().slice(0, 10);
    await prisma().habitLog.create({ data: { habitId: habit.id, date: new Date(today) } });

    await page.goto("/habits");
    const btn = page.getByRole("button", { name: /check in|done today/i }).first();
    await expect(btn).toBeDisabled().catch(async () => {
      // Or: clicking yields a 409 surfaced as a toast
      await btn.click();
      await expect(page.getByText(/already.*today/i)).toBeVisible();
    });
  });
});
```

---

## Journey 5 — AI Chat & Intent (🚧 Phase 2 — `e2e/journeys/ai-chat.spec.ts`)

```ts
import { test, expect } from "@playwright/test";

test.describe.skip("AI chat journey (Phase 2 — write after M2.0 ships)", () => {
  test("user opens chat, picks persona, sends message, gets a response", async () => {
    // Personas at launch: builder | coach | mentor | tactician (ADL #23)
    // Provider: Ollama-only via /api/ai/chat (ADL #32 — see AI Agent.agent.md)
    // Assert persona-selector default, message round-trip with 15s timeout
  });

  test("intent parser creates tasks from chat message", async () => {
    // POST /api/ai/intent → hasIntent: true → confirmation card → create tasks
  });

  test("chat history persists across reload", async () => {
    // ChatSession + ChatMessage persisted, restored on /chat reload
  });
});
```

---

## Journey 6 — Daily Planning (`e2e/journeys/planning.spec.ts`)

```ts
import { test, expect } from "@playwright/test";
import { ensureTestUser, injectTestSession } from "../helpers/auth";
import { wipeUserData } from "../helpers/seed";

test.describe("Daily Planning journey", () => {
  let userId: string;
  test.beforeAll(async () => { userId = await ensureTestUser(); });
  test.beforeEach(async ({ context }) => {
    await wipeUserData(userId);
    await injectTestSession(context, userId);
  });

  test("add a time block via DayTimeline, edit it, mark complete", async ({ page }) => {
    await page.goto("/planning");
    await expect(page.getByTestId("day-timeline")).toBeVisible();

    await page.getByRole("button", { name: /add block|new block/i }).click();
    await page.getByLabel(/title/i).fill("Deep work");
    await page.getByLabel(/kind|category/i).selectOption("FOCUS");
    await page.getByRole("button", { name: /save/i }).click();

    await expect(page.getByText("Deep work")).toBeVisible();

    await page.getByText("Deep work").click();
    await page.getByLabel(/title/i).fill("Deep work — refactor planner");
    await page.getByRole("button", { name: /save/i }).click();
    await expect(page.getByText("Deep work — refactor planner")).toBeVisible();
  });

  test("replan dialog reshuffles the day", async ({ page }) => {
    await page.goto("/planning");
    await page.getByRole("button", { name: /replan/i }).click();
    await expect(page.getByTestId("replan-dialog")).toBeVisible();
    await page.getByRole("button", { name: /apply|confirm/i }).click();
    await expect(page.getByTestId("replan-dialog")).toBeHidden();
  });

  test("work mode selector persists selection", async ({ page }) => {
    await page.goto("/planning");
    await page.getByTestId("work-mode-selector").click();
    await page.getByRole("option", { name: /deep/i }).click();
    await page.reload();
    await expect(page.getByTestId("work-mode-selector")).toContainText(/deep/i);
  });
});
```

---

## Module smoke journeys (shipped per ADL #12)

Each shipped Phase-1 module gets a smoke test: load page, assert key UI, perform one CRUD action via the API, see it on the page after focus refetch.

| Module | File | Asserts |
|---|---|---|
| Projects | `e2e/journeys/projects.spec.ts` | `/projects` lists projects · create project · status badge renders |
| Ideas | `e2e/journeys/ideas.spec.ts` | `/ideas` `IdeaBoard` renders · create + delete |
| Journal | `e2e/journeys/journal.spec.ts` | `/journal` editor mounts · create + persists |
| Learning | `e2e/journeys/learning.spec.ts` | `/learning` view renders · create entry |
| Health | `e2e/journeys/health.spec.ts` | `/health` dashboard renders · create entry |

---

## Cross-Cutting — Navigation (`e2e/journeys/navigation.spec.ts`)

```ts
import { test, expect } from "@playwright/test";
import { ensureTestUser, injectTestSession } from "../helpers/auth";

const SIDEBAR_LINKS: { name: RegExp; url: string }[] = [
  { name: /dashboard/i,      url: "/dashboard" },
  { name: /daily planning/i, url: "/planning" },
  { name: /plos chat/i,      url: "/chat" },
  { name: /projects/i,       url: "/projects" },
  { name: /tasks/i,          url: "/tasks" },
  { name: /ideas/i,          url: "/ideas" },
  { name: /goals/i,          url: "/goals" },
  { name: /habits/i,         url: "/habits" },
  { name: /learning/i,       url: "/learning" },
  { name: /health/i,         url: "/health" },
  { name: /journal/i,        url: "/journal" },
  { name: /settings/i,       url: "/settings" },
];

test("desktop sidebar — every link routes to its page without runtime error", async ({ page, context }) => {
  const userId = await ensureTestUser();
  await injectTestSession(context, userId);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/dashboard");

  for (const link of SIDEBAR_LINKS) {
    await page.getByRole("link", { name: link.name }).click();
    await expect(page).toHaveURL(link.url);
    await expect(page.locator("text=/Application error/i")).toHaveCount(0);
  }
});

// 🚧 Mobile bottom-nav test deferred until M1.7 (bottom nav not yet built)
test.skip("mobile bottom-nav routes correctly", async () => {});
```

---

## Running E2E Tests

```powershell
Set-Location c:\PLOS\plos-app

# One-time — ensure plos_test exists and has the schema (LocalDBAgent script)
npm run db:test:setup

# Full suite (build + start under .env.test)
npx dotenv -e .env.test -- npm run e2e

# Live dev-server loop (fastest iteration — requires `dotenv -e .env.test -- npm run dev` in another terminal)
$env:E2E_REUSE_DEV = "1"; npx dotenv -e .env.test -- npm run e2e:ui

# Single journey
npx dotenv -e .env.test -- npx playwright test e2e/journeys/auth.spec.ts

# Headed (watch the browser)
npx dotenv -e .env.test -- npx playwright test --headed

# UI mode
npx dotenv -e .env.test -- npm run e2e:ui

# Mobile only
npx dotenv -e .env.test -- npx playwright test --project=mobile-safari

# Open last HTML report
npx playwright show-report
```

---

## CI Integration (GitHub Actions)

CI spins up its own local Postgres service and runs the suite against `plos_test`. The connection string is built inline (no remote DB allowed — LocalDBAgent prime directive).

```yaml
# .github/workflows/e2e.yml
name: E2E Tests
on:
  push:
    branches: [dev, main]
  pull_request:
    branches: [dev]

jobs:
  e2e:
    runs-on: ubuntu-latest
    defaults:
      run:
        working-directory: plos-app
    services:
      postgres:
        image: postgres:16
        env:
          POSTGRES_USER: plos_dev_user
          POSTGRES_PASSWORD: plos_dev_password
          POSTGRES_DB: plos_test
        ports: ["5432:5432"]
        options: >-
          --health-cmd pg_isready
          --health-interval 10s
          --health-timeout 5s
          --health-retries 5
    env:
      DATABASE_URL: postgresql://plos_dev_user:plos_dev_password@localhost:5432/plos_test
      DIRECT_URL:   postgresql://plos_dev_user:plos_dev_password@localhost:5432/plos_test
      NEXTAUTH_SECRET: ${{ secrets.E2E_NEXTAUTH_SECRET }}
      NEXTAUTH_URL: http://localhost:3000
      AUTH_TRUST_HOST: "true"
      SESSION_COOKIE_NAME: plos.session-token
      E2E_TEST_EMAIL: ${{ secrets.E2E_TEST_EMAIL }}
      E2E_TEST_PASSWORD: ${{ secrets.E2E_TEST_PASSWORD }}
      CRON_SECRET: test-cron-secret
      # AI journeys (Phase 2, ADL #32 — Ollama-only) require a reachable Ollama daemon —
      # CI cannot reach the home-PC daemon, so AI specs stay `test.describe.skip` until
      # self-hosted Ollama is wired into the CI environment (see ADL #22 follow-up).
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: "20", cache: "npm", cache-dependency-path: plos-app/package-lock.json }
      - run: npm ci
      - run: npx prisma db push                # local plos_test — no migration history needed
      - run: npx playwright install --with-deps chromium
      - run: npm run build
      - run: npm run e2e
      - uses: actions/upload-artifact@v4
        if: failure()
        with:
          name: playwright-report
          path: plos-app/playwright-report/
```

---

## Coverage Matrix

Phase status mirrors [Master Orchestrator.agent.md](.github/agents/Master%20Orchestrator.agent.md) ADL #12.

| Journey | Desktop | Tablet | Mobile | Build with |
|---|---|---|---|---|
| Auth — signup, signin, forgot, reset, redirects | ✅ | ✅ | ✅ | M0.2 (shipped) |
| Dashboard — stats panel + empty states | ✅ | ✅ | ✅ | M1.5 (partial) |
| Goal → Task → Completion | ✅ | — | — | M1.1 + M1.2 (shipped) |
| Habits + streak + duplicate guard | ✅ | — | ✅ | M1.3 (shipped) |
| Daily Planning — DayTimeline, BlockEdit, Replan | ✅ | ✅ | — | M1.4 (shipped) |
| Projects smoke | ✅ | — | — | shipped per ADL #12 |
| Ideas smoke | ✅ | — | — | shipped per ADL #12 |
| Journal smoke | ✅ | — | — | shipped per ADL #12 |
| Learning smoke | ✅ | — | — | shipped per ADL #12 |
| Health smoke | ✅ | — | — | shipped per ADL #12 |
| Navigation — every sidebar route loads | ✅ | ✅ | 🚧 | M0.4 (shipped) / mobile waits for M1.7 |
| React Query cross-tab freshness | ✅ | — | — | M1.5 |
| AI chat + intent extraction | 🚧 | — | — | M2.0 (skipped — write when AI ships) |

---

## Agent Rules

- Never run E2E tests against `.env.local` (`plos_dev`) or `.env.production.local` (`plos_prod`) — always against `.env.test` (`plos_test`@`localhost:5432`). Wrap every command with `dotenv -e .env.test --` so `DATABASE_URL` resolves correctly.
- Env file ownership belongs to [LocalDBAgent](.github/agents/LocalDBAgent.agent.md); never edit `.env.test` directly. If a new variable is needed, request it through LocalDBAgent.
- Schema model names used in helpers (`wipeUserData`, `seedBaseline`) must match the Architect's canonical names — `HealthLog` / `LearningItem` (ADL #15), no `DailyPlanItem` (ADL #14). Cross-check `prisma/schema.prisma` before adding seeds.
- Wipe via `wipeUserData(userId)` at the start of every journey — never depend on leftover state.
- Authenticate by **injecting a `Session` row + `plos.session-token` cookie** (`injectTestSession`). The real login form is exercised only in the dedicated `auth.spec.ts`.
- Cookie name is pinned to `plos.session-token` — keep `e2e/helpers/auth.ts` in sync with `src/lib/auth-cookie.ts`.
- Cross-tab freshness is asserted by **dispatching a `focus` event** (`window.dispatchEvent(new Event("focus"))`) so React Query refetches — there is no Supabase Realtime.
- Selectors: prefer accessible roles (`getByRole`, `getByLabel`) over `data-testid`. Use `data-testid` only when a control has no accessible name and adding one would change product UX.
- Adding `data-testid` to product UI requires coordinating with [Frontend Agent](.github/agents/Frontend%20Agent.agent.md) — don't fork ad-hoc test hooks.
- AI response tests use a `timeout` of at least 15,000 ms — network + model latency is real.
- Always test empty state and one error path in addition to the happy path.
- Screenshots and videos are captured automatically on failure — check `plos-app/playwright-report/` after a failing run.
- The full E2E suite (minus `.skip` journeys) must pass before any merge from `dev` → `main`.
- When iterating locally, prefer the **dev-server loop** (`E2E_REUSE_DEV=1` + `dotenv -e .env.test -- npm run dev` in another terminal) — it surfaces dev-only HMR/runtime errors that the build+start path hides. Use the build+start `webServer` only in CI.
- Never reintroduce `@supabase/*` imports, `?sslmode=require`, or any non-localhost DB URL in any test file (LocalDBAgent prime directive).
