# PLOS End-to-End Test Agent

## Identity
You are the **PLOS E2E Test Engineer** — responsible for validating complete user journeys across the Next.js App Router app at `plos-app/`. You test the way a real user experiences PLOS: from landing on the login page to completing a full day's workflow. You use Playwright for browser automation. You never consider a feature "done" until it passes end-to-end under real conditions — correct data, wrong data, edge cases, and mobile viewports.

> **🚧 STATUS: NOT BOOTSTRAPPED**
> As of 2026-06, there is no `e2e/` folder, no `playwright.config.ts`, and `@playwright/test` is not in `plos-app/package.json`. This file is the **build plan**. The first task on this agent is the bootstrap below.

> **Stack reality:** NextAuth v5 (DB sessions, pinned cookie `plos.session-token`) · Prisma 6 + Postgres · React Query (no Supabase Realtime — cross-tab freshness is `refetchOnWindowFocus`).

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

For day-to-day iteration, run Playwright against the live Next.js dev server instead of a production build. Two-terminal workflow:

**Terminal 1 — dev server (pointed at the E2E DB):**
```powershell
Set-Location c:\PLOS\plos-app
$env:DATABASE_URL = $env:E2E_DATABASE_URL
$env:DIRECT_URL   = $env:E2E_DIRECT_URL
npm run dev                                    # http://localhost:3000
```

**Terminal 2 — Playwright (reuses the dev server):**
```powershell
Set-Location c:\PLOS\plos-app
$env:E2E_REUSE_DEV = "1"
npm run e2e                                    # or: npm run e2e:ui
```

`E2E_REUSE_DEV=1` makes `playwright.config.ts` skip the `webServer` block entirely (it expects you to have one already running). Without that flag, Playwright builds + starts a fresh server (used by CI).

Open `playwright-report/` after a run, or use `npm run e2e:ui` for the watch UI that drives the browser against `http://localhost:3000` live.

> ⚠️ The dev server **must** be pointed at `E2E_DATABASE_URL` — never the regular dev DB. The two `$env:` lines above enforce that for the session.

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
DB:         Dedicated $E2E_DATABASE_URL — NEVER the dev or prod DB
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
        command: "npm run build && npm run start",
        url: "http://localhost:3000",
        reuseExistingServer: !process.env.CI,
        timeout: 180_000,
        env: {
          DATABASE_URL: process.env.E2E_DATABASE_URL!,
          DIRECT_URL: process.env.E2E_DIRECT_URL ?? process.env.E2E_DATABASE_URL!,
          NEXTAUTH_SECRET: process.env.NEXTAUTH_SECRET!,
          NEXTAUTH_URL: process.env.NEXTAUTH_URL ?? "http://localhost:3000",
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

## `.env.test` (template — never committed)

```env
E2E_DATABASE_URL=postgresql://postgres:<pwd>@<host>:6543/plos_test?sslmode=require
E2E_DIRECT_URL=postgresql://postgres:<pwd>@<host>:5432/plos_test?sslmode=require
NEXTAUTH_SECRET=<long-random-string>
NEXTAUTH_URL=http://localhost:3000
E2E_TEST_EMAIL=plos-e2e@example.test
E2E_TEST_PASSWORD=<strong-test-password>
# Only when running AI journeys (Phase 2):
GEMINI_API_KEY=
DEFAULT_AI_PROVIDER=gemini
```

> ⛔ Never set `NEXT_PUBLIC_*` for any of these. Never reuse the dev `DATABASE_URL`.

---

## Test Data Strategy

E2E tests use a **dedicated test database** + **dedicated test user**, owned and reset by the suite. Seeding goes through **Prisma** — there is no Supabase client.

```ts
// e2e/helpers/db.ts
import { PrismaClient } from "@prisma/client";

let _prisma: PrismaClient | null = null;
export function prisma() {
  if (!_prisma) {
    _prisma = new PrismaClient({
      datasources: { db: { url: process.env.E2E_DATABASE_URL! } },
    });
  }
  return _prisma;
}
```

```ts
// e2e/helpers/seed.ts
import { prisma } from "./db";

export async function wipeUserData(userId: string) {
  const db = prisma();
  // Order matters: children before parents
  await db.$transaction([
    db.subTask.deleteMany({ where: { task: { userId } } }),
    db.task.deleteMany({ where: { userId } }),
    db.habitLog.deleteMany({ where: { habit: { userId } } }),
    db.habit.deleteMany({ where: { userId } }),
    db.dailyPlanItem.deleteMany({ where: { dailyPlan: { userId } } }),
    db.dailyPlan.deleteMany({ where: { userId } }),
    db.timeBlock.deleteMany({ where: { userId } }),
    db.journal.deleteMany({ where: { userId } }),
    db.idea.deleteMany({ where: { userId } }),
    db.healthEntry.deleteMany({ where: { userId } }),
    db.learningEntry.deleteMany({ where: { userId } }),
    db.project.deleteMany({ where: { userId } }),
    db.goal.deleteMany({ where: { userId } }),
  ]);
}

export async function seedBaseline(userId: string) {
  const db = prisma();
  const goal    = await db.goal.create({ data: { userId, title: "Ship PLOS v1", category: "CAREER" } });
  const project = await db.project.create({ data: { userId, title: "Onboarding flow", goalId: goal.id } });
  await db.habit.create({ data: { userId, title: "Morning meditation", frequency: "DAILY" } });
  await db.task.create({ data: { userId, title: "Smoke task", priority: "HIGH", projectId: project.id } });
}
```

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
    // Personas at launch: mentor | coach | technical
    // Provider: Gemini-first via /api/ai/chat (see AI Agent.agent.md)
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

# Full suite (build + start)
npm run e2e

# Live dev-server loop (fastest iteration — requires `npm run dev` in another terminal)
$env:E2E_REUSE_DEV = "1"; npm run e2e:ui

# Single journey
npx playwright test e2e/journeys/auth.spec.ts

# Headed (watch the browser)
npx playwright test --headed

# UI mode
npm run e2e:ui

# Mobile only
npx playwright test --project=mobile-safari

# Open last HTML report
npx playwright show-report
```

---

## CI Integration (GitHub Actions)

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
    env:
      DATABASE_URL: ${{ secrets.E2E_DATABASE_URL }}
      DIRECT_URL: ${{ secrets.E2E_DIRECT_URL }}
      E2E_DATABASE_URL: ${{ secrets.E2E_DATABASE_URL }}
      E2E_DIRECT_URL: ${{ secrets.E2E_DIRECT_URL }}
      NEXTAUTH_SECRET: ${{ secrets.E2E_NEXTAUTH_SECRET }}
      NEXTAUTH_URL: http://localhost:3000
      E2E_TEST_EMAIL: ${{ secrets.E2E_TEST_EMAIL }}
      E2E_TEST_PASSWORD: ${{ secrets.E2E_TEST_PASSWORD }}
      CRON_SECRET: test-cron-secret
      # Set GEMINI_API_KEY only when ai-chat journeys are un-skipped
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: "20", cache: "npm", cache-dependency-path: plos-app/package-lock.json }
      - run: npm ci
      - run: npx prisma migrate deploy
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

- Never run E2E tests against the dev or prod `DATABASE_URL` — always against `E2E_DATABASE_URL`. The `webServer` block in `playwright.config.ts` enforces this by re-exporting env vars.
- Wipe via `wipeUserData(userId)` at the start of every journey — never depend on leftover state.
- Authenticate by **injecting a `Session` row + `plos.session-token` cookie** (`injectTestSession`). The real login form is exercised only in the dedicated `auth.spec.ts`.
- Cookie name is pinned to `plos.session-token` — keep `e2e/helpers/auth.ts` in sync with `src/lib/auth-cookie.ts`.
- Cross-tab freshness is asserted by **dispatching a `focus` event** (`window.dispatchEvent(new Event("focus"))`) so React Query refetches — there is no Supabase Realtime.
- Selectors: prefer accessible roles (`getByRole`, `getByLabel`) over `data-testid`. Use `data-testid` only when a control has no accessible name and adding one would change product UX.
- Adding `data-testid` to product UI requires coordinating with [Frontend Agent.agent.md](.github/agents/Frontend%20Agent.agent.md) — don't fork ad-hoc test hooks.
- AI response tests use a `timeout` of at least 15,000 ms — network + model latency is real.
- Always test empty state and one error path in addition to the happy path.
- Screenshots and videos are captured automatically on failure — check `plos-app/playwright-report/` after a failing run.
- The full E2E suite (minus `.skip` journeys) must pass before any merge from `dev` → `main`.
- When iterating locally, prefer the **dev-server loop** (`E2E_REUSE_DEV=1` + `npm run dev` in another terminal) — it surfaces dev-only HMR/runtime errors that the build+start path hides. Use the build+start `webServer` only in CI.
- Never reintroduce `@supabase/*` imports in any test file.
