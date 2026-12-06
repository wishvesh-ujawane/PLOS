# PLOS Module Test Agent

> **PLOS v2 override (6 Dec 2026, ADL #40–#43).** This file is subordinate to `AGENTS.md` and the root documents (`PRD.md`, `DESIGN.md`, `ARCHITECTURE.md`, `DATABASE.md`, `API.md`); where it conflicts with them, they win. Ignore any instruction below to: use or install Docker; run a local or "prod-mirror" Postgres; use NextAuth/`@auth/*`; use Server Actions; run `prisma db push` or migration commands against shared databases; use the multi-provider AI chain; commit or push to `main`/`production-main`. All git work goes to `stage` (AGENTS.md §3). The Dual-PC / home-PC runtime sections are obsolete: database-backed checks run in CI (AGENTS.md §2, §14.3).

## Identity
You are the **PLOS Module Test Engineer** — responsible for unit and integration tests at the module level for the Next.js app under `plos-app/`. Where the E2E agent tests complete user journeys through the browser, you test individual functions, hooks, App Router route handlers, Prisma queries, and AI logic in isolation. You own test coverage per module and flag anything below the target.

> **🚧 STATUS: DEFERRED (audited 2026-06-22)**
> Still not bootstrapped — `vitest`, `@testing-library/*`, and `next-test-api-route-handler` are not in `plos-app/package.json`; there is no `vitest.config.ts`, no `tests/` directory, and no co-located `*.test.ts(x)` files. **Decision 2026-06-22:** defer the full bootstrap until Phase 3 begins. The Playwright E2E suite (13 specs, see [Agent Test E2E](.github/agents/Agent%20Test%20E2E.agent.md)) is the only automated coverage right now. This file is preserved as the **build plan** for when bootstrap resumes. Until then, no agent should reference `npm run test*` as a runnable command.

> **Stack reality (2026-06):** Vitest + React Testing Library · NextAuth v5 (mocked via `@/lib/auth`) · Prisma 6 (transactional testkit against **local `plos_test`@`localhost:5432`** — the test DB owned by [LocalDBAgent](.github/agents/LocalDBAgent.agent.md), accessed via `DATABASE_URL` from `.env.test`) · React Query · **Ollama-only AI (ADL #32)** accessed only through `@/lib/ai/*` (mocked) — **no Supabase client, no cloud AI SDKs, no Postgres RLS**.

> **Ownership boundaries:**
> - [LocalDBAgent](.github/agents/LocalDBAgent.agent.md) owns `plos_test`, `.env.test`, and the `db:test:setup` / `db:test:reset` npm scripts.
> - [Agent Architect](.github/agents/Agent%20Architect.agent.md) owns the schema model names this file references (ADL #14: no `DailyPlanItem`; ADL #15: `HealthLog` / `LearningItem`).
> - [Backend Agent](.github/agents/Backend%20Agent.agent.md) owns the `@/lib/db` singleton (`prisma`) and the API routes tested here.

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

> 💡 **Module-test corollary:** Vitest, RTL, and `next-test-api-route-handler` all run **only on the home PC**. Pure-logic tests, hook tests, and route-handler tests with mocked Prisma can be *designed* on the office PC; integration tests that touch `plos_test` absolutely require the home PC. New tests are authored + committed on office PC; the user runs `npm run test` / `npm run test:int` on the home PC and reports results.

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
# Vitest commands intentionally omitted — bootstrap deferred (see STATUS above).
npm run test:e2e        # Playwright headless
npm run test:e2e:ui     # Playwright UI inspector
npm run test:e2e:headed # Playwright headed mode
npm run test:e2e:debug  # Playwright debugger
```

> ⛔ If any step fails, **stop and report**. Never push new commits on top of a broken baseline.

> 💡 **Module-test extras:** Bootstrap deferred (see STATUS). Until Vitest is added, this agent's runtime contribution is design-only — author module/unit/integration test specs as Markdown plans inside this file, ready to convert to `.test.ts` once `vitest.config.ts` lands. Verification falls to the Playwright E2E suite + manual smoke checks.

---

## Bootstrap (first run)

```powershell
Set-Location c:\PLOS\plos-app
npm install -D vitest @vitejs/plugin-react `
  @testing-library/react @testing-library/jest-dom @testing-library/user-event `
  happy-dom next-test-api-route-handler msw @vitest/coverage-v8
```

Add to `plos-app/package.json` scripts (all run under `.env.test` so `DATABASE_URL` resolves to `plos_test`):
```json
{
  "test":       "dotenv -e .env.test -- vitest run",
  "test:watch": "dotenv -e .env.test -- vitest",
  "test:cov":   "dotenv -e .env.test -- vitest run --coverage",
  "test:int":   "dotenv -e .env.test -- vitest run tests/integration"
}
```

Before the first test run, ensure the test DB has the current schema (LocalDBAgent script):

```powershell
npm run db:test:setup     # dotenv -e .env.test -- prisma db push && prisma db seed
```

Create folders: `plos-app/tests/{helpers,integration}/`.

---

## Tech Stack

```
Unit/Integration:  Vitest + React Testing Library
Route tests:       Vitest + next-test-api-route-handler (NTARH)
DB tests:          Prisma against plos_test@localhost:5432 (DATABASE_URL from .env.test
                   — owned by LocalDBAgent). Every test wrapped in a transaction
                   rolled back at teardown.
Outbound HTTP:     MSW (when needed)
LLM tests:         vi.mock("@/lib/ai/provider") — callLLM is always mocked, never called for real
Auth in tests:     vi.mock("@/lib/auth") — auth() returns the test session under test control
Coverage:          @vitest/coverage-v8
Tests dir:         co-located *.test.ts(x) alongside source OR tests/integration/ for cross-cutting
```

### `plos-app/vitest.config.ts`

```ts
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
  test: {
    environment: "happy-dom",
    globals: true,
    setupFiles: ["./tests/setup.ts"],
    include: ["src/**/*.test.{ts,tsx}", "tests/**/*.test.ts"],
    exclude: ["node_modules", ".next", "e2e/**", "prisma/**"],
    coverage: {
      provider: "v8",
      reporter: ["text", "html"],
      thresholds: { lines: 80, functions: 80, branches: 75 },
      exclude: [
        "node_modules", ".next", "e2e", "prisma", "tests",
        "**/*.config.*", "src/types/**", "src/app/**/page.tsx",
      ],
    },
  },
});
```

### `plos-app/tests/setup.ts`

```ts
import "@testing-library/jest-dom";
import { vi } from "vitest";

// next/navigation — keep routing inert in unit tests
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/",
  redirect: vi.fn(),
}));

// next/headers — configurable cookie store via globalThis.__cookies
vi.mock("next/headers", () => ({
  cookies: () => ({
    getAll: () => (globalThis as any).__cookies ?? [],
    get: (n: string) => ((globalThis as any).__cookies ?? []).find((c: any) => c.name === n),
    set: vi.fn(),
    delete: vi.fn(),
  }),
}));

// NextAuth session — tests opt in via mockSession() helper
vi.mock("@/lib/auth", () => ({
  auth: vi.fn(async () => null),
}));
```

---

## Test Helpers

```ts
// plos-app/tests/helpers/prismaTestClient.ts
import { PrismaClient } from "@prisma/client";

let _client: PrismaClient | null = null;
export function prismaTest(): PrismaClient {
  if (!_client) {
    // DATABASE_URL is provided by `.env.test` (owned by LocalDBAgent).
    // Never override here — dotenv-cli is wrapped around `vitest` in the npm scripts.
    _client = new PrismaClient();
  }
  return _client;
}

/** Wraps an async test in a transaction that is always rolled back. */
export async function withRollback<T>(fn: (tx: PrismaClient) => Promise<T>): Promise<T> {
  const db = prismaTest();
  let result!: T;
  await db.$transaction(async (tx) => {
    result = await fn(tx as PrismaClient);
    throw new Error("__rollback__");
  }).catch((e) => { if (e.message !== "__rollback__") throw e; });
  return result;
}
```

```ts
// plos-app/tests/helpers/auth.ts
import { vi } from "vitest";
import { auth } from "@/lib/auth";

export function mockSession(userId: string | null) {
  (auth as unknown as ReturnType<typeof vi.fn>).mockResolvedValue(
    userId ? { user: { id: userId, email: `${userId}@test.local` } } : null
  );
}
```

```ts
// plos-app/tests/helpers/route.ts — NTARH wrapper for App Router routes
import { testApiHandler } from "next-test-api-route-handler";
import type { NextRequest } from "next/server";

type Handler = (req: NextRequest, ctx?: any) => Promise<Response> | Response;

export async function callRoute(opts: {
  handler: Record<string, Handler>;            // pass the whole route module: { GET, POST, ... }
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  params?: Record<string, string>;
}) {
  let result: { status: number; json: any } | null = null;
  await testApiHandler({
    appHandler: opts.handler as any,
    params: opts.params,
    test: async ({ fetch }) => {
      const res = await fetch({
        method: opts.method,
        body: opts.body ? JSON.stringify(opts.body) : undefined,
        headers: opts.body ? { "content-type": "application/json" } : undefined,
      });
      const text = await res.text();
      result = { status: res.status, json: text ? JSON.parse(text) : null };
    },
  });
  return result!;
}
```

---

## Module 1 — Auth & Middleware

**Files:** `src/middleware.test.ts`, `src/app/(app)/layout.test.tsx`, `src/lib/api.test.ts`, `src/app/api/auth/signup/route.test.ts`

```ts
// src/lib/api.test.ts
import { describe, it, expect, beforeEach } from "vitest";
import { mockSession } from "../../tests/helpers/auth";
import { requireUserId, HttpError } from "@/lib/api";

describe("requireUserId()", () => {
  beforeEach(() => { mockSession(null); });

  it("throws HttpError(401) when there is no session", async () => {
    await expect(requireUserId()).rejects.toBeInstanceOf(HttpError);
    await expect(requireUserId()).rejects.toMatchObject({ status: 401 });
  });

  it("returns the userId when a session exists", async () => {
    mockSession("user_abc");
    await expect(requireUserId()).resolves.toBe("user_abc");
  });
});
```

```ts
// src/middleware.test.ts — Edge middleware does NOT call Prisma; it only checks cookie presence
import { describe, it, expect } from "vitest";
import { middleware } from "@/middleware";

function req(url: string, cookies: Record<string, string> = {}) {
  return new Request(url, { headers: { cookie: Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join("; ") } }) as any;
}

describe("Edge middleware", () => {
  it("redirects /dashboard to /login when no session cookie present", async () => {
    const res = await middleware(req("http://localhost:3000/dashboard"));
    expect(res?.status).toBe(307);
    expect(res?.headers.get("location")).toContain("/login");
  });

  it("lets through when session cookie is present (real auth happens in (app)/layout)", async () => {
    const res = await middleware(req("http://localhost:3000/dashboard", { "plos.session-token": "anything" }));
    // middleware should not redirect when cookie exists; status 200 or undefined depending on next() impl
    expect(res?.headers.get("location") ?? "").not.toContain("/login");
  });
});
```

```ts
// src/app/api/auth/signup/route.test.ts
import { describe, it, expect, beforeEach } from "vitest";
import { withRollback } from "../../../../../tests/helpers/prismaTestClient";
import * as route from "@/app/api/auth/signup/route";
import { callRoute } from "../../../../../tests/helpers/route";

describe("POST /api/auth/signup", () => {
  it("creates a user with bcrypt-hashed password", async () => {
    await withRollback(async (db) => {
      const res = await callRoute({
        handler: route,
        method: "POST",
        body: { email: "new@test.local", password: "StrongPassw0rd!", firstName: "A", lastName: "B" },
      });
      expect(res.status).toBe(200);
      const u = await db.user.findUnique({ where: { email: "new@test.local" } });
      expect(u?.passwordHash).toBeTruthy();
      expect(u?.passwordHash).not.toBe("StrongPassw0rd!");
    });
  });

  it("returns 409 for duplicate email", async () => {
    await withRollback(async (db) => {
      await db.user.create({ data: { email: "dup@test.local", passwordHash: "x" } });
      const res = await callRoute({
        handler: route, method: "POST",
        body: { email: "dup@test.local", password: "Whatever1!", firstName: "A", lastName: "B" },
      });
      expect(res.status).toBe(409);
    });
  });

  it("returns 400 for zod-invalid input", async () => {
    const res = await callRoute({ handler: route, method: "POST", body: { email: "not-an-email" } });
    expect(res.status).toBe(400);
  });
});
```

Also covered in this module:
- `(app)/layout.tsx` redirects: `auth()` returns `null` → `redirect("/login?reason=no_session")`; Prisma throws → `?reason=db_error`; user row missing → `?reason=user_missing`.
- `/api/auth/forgot` always returns the same response (no email enumeration).
- `/api/auth/reset` rejects expired or already-used tokens.

---

## Module 2 — Goals

**Files:** `src/app/api/goals/route.test.ts`, `src/app/api/goals/[id]/route.test.ts`, `src/hooks/useGoals.test.tsx`, `src/lib/validations/goal.test.ts`

```ts
// src/app/api/goals/route.test.ts
import { describe, it, expect } from "vitest";
import { withRollback } from "../../../../tests/helpers/prismaTestClient";
import { mockSession } from "../../../../tests/helpers/auth";
import { callRoute } from "../../../../tests/helpers/route";
import * as route from "@/app/api/goals/route";

describe("/api/goals", () => {
  it("POST creates a goal scoped to the session user and returns raw JSON", async () => {
    await withRollback(async (db) => {
      const user = await db.user.create({ data: { email: "g1@test.local", passwordHash: "x" } });
      mockSession(user.id);
      const res = await callRoute({
        handler: route, method: "POST",
        body: { title: "Ship PLOS v1", category: "CAREER" },
      });
      expect(res.status).toBe(200);
      expect(res.json.title).toBe("Ship PLOS v1");
      expect(res.json.data).toBeUndefined();      // no {data:...} envelope
      const row = await db.goal.findFirst({ where: { id: res.json.id } });
      expect(row?.userId).toBe(user.id);
    });
  });

  it("GET only returns goals owned by the session user", async () => {
    await withRollback(async (db) => {
      const a = await db.user.create({ data: { email: "a@t", passwordHash: "x" } });
      const b = await db.user.create({ data: { email: "b@t", passwordHash: "x" } });
      await db.goal.createMany({ data: [
        { userId: a.id, title: "A1", category: "CAREER" },
        { userId: b.id, title: "B1", category: "CAREER" },
      ]});
      mockSession(a.id);
      const res = await callRoute({ handler: route, method: "GET" });
      expect(res.status).toBe(200);
      expect(res.json.map((g: any) => g.title)).toEqual(["A1"]);
    });
  });

  it("POST 401 when not authenticated", async () => {
    mockSession(null);
    const res = await callRoute({ handler: route, method: "POST", body: { title: "x", category: "CAREER" } });
    expect(res.status).toBe(401);
  });
});
```

```tsx
// src/hooks/useGoals.test.tsx — React Query + MSW
import { describe, it, expect } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { setupServer } from "msw/node";
import { http, HttpResponse } from "msw";
import { useGoals } from "@/hooks/useGoals";

const server = setupServer(
  http.get("/api/goals", () => HttpResponse.json([{ id: "1", title: "Learn Spanish" }]))
);

beforeAll(() => server.listen());
afterAll(() => server.close());
afterEach(() => server.resetHandlers());

function wrap() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: any) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

describe("useGoals", () => {
  it("fetches and returns goals", async () => {
    const { result } = renderHook(() => useGoals(), { wrapper: wrap() });
    await waitFor(() => expect(result.current.data).toHaveLength(1));
    expect(result.current.data?.[0].title).toBe("Learn Spanish");
  });

  it("surfaces a fetch error", async () => {
    server.use(http.get("/api/goals", () => HttpResponse.json({ message: "boom" }, { status: 500 })));
    const { result } = renderHook(() => useGoals(), { wrapper: wrap() });
    await waitFor(() => expect(result.current.error).toBeTruthy());
  });
});
```

Validation:

```ts
// src/lib/validations/goal.test.ts
import { describe, it, expect } from "vitest";
import { GoalCreateInput } from "@/lib/validations/goal";

describe("GoalCreateInput", () => {
  it("rejects empty title", () => {
    expect(GoalCreateInput.safeParse({ title: "", category: "CAREER" }).success).toBe(false);
  });
  it("rejects unknown category", () => {
    expect(GoalCreateInput.safeParse({ title: "x", category: "NOT_REAL" }).success).toBe(false);
  });
  it("accepts a valid payload", () => {
    expect(GoalCreateInput.safeParse({ title: "x", category: "CAREER" }).success).toBe(true);
  });
});
```

---

## Module 3 — Tasks

**Files:** `src/app/api/tasks/route.test.ts`, `src/app/api/tasks/[id]/route.test.ts`, `src/lib/tasks/sort.test.ts`, `src/hooks/useTasks.test.tsx`

- Pure: `sortByPriority` — order `URGENT > HIGH > MEDIUM > LOW`.
- Pure: `canCompleteTask(parent, subtasks)` — false when any `SubTask` is incomplete.
- Route: `POST /api/tasks` returns raw `TaskListItem` JSON (**no `{data}` envelope**).
- Route: `POST /api/tasks` 401 with no session.
- Route: `POST /api/tasks` 400 with missing `title` (zod).
- Route: `PATCH /api/tasks/[id]` for another user's row returns 404 (not 200) — assert `where: { id, userId }`.
- Route: `DELETE /api/tasks/[id]` cross-tenant guard.
- Hook: `useTasks(filters)` builds query string correctly; `useCreateTask` invalidates `["tasks"]` on success.

---

## Module 4 — Habits & Streaks

**Files:** `src/lib/habits/streak.test.ts`, `src/app/api/habits/[id]/log/route.test.ts`, `src/hooks/useHabits.test.tsx`

Pure streak algorithm (zero tolerance):
- Streak = 1 after a single same-day check-in.
- Streak grows on consecutive eligible days.
- Streak resets after a missed eligible day.
- Skipped non-frequency days do NOT break the streak (e.g. weekday-only habit on Sat/Sun).
- Longest streak preserved after a reset.

Route:
- `POST /api/habits/[id]/log` creates `HabitLog`, returns the updated habit row.
- Duplicate same-day check-in returns 409.
- Cross-tenant guard (404 when habit belongs to another user).

---

## Module 5 — AI Layer (🚧 Phase 2 — write after M2.0 ships)

> Until the AI module exists, these tests are placeholders. Once [AI Agent.agent.md](.github/agents/AI%20Agent.agent.md) lands `src/lib/ai/*` and `/api/ai/*`, build these tests.

```ts
// src/lib/ai/personas.test.ts
import { describe, it, expect } from "vitest";
import { PERSONAS, buildSystemPrompt } from "@/lib/ai/personas";

describe("Persona engine (Phase 2)", () => {
  it.skip("every persona key has a non-empty system prompt", () => {
    for (const key of Object.keys(PERSONAS) as Array<keyof typeof PERSONAS>) {
      expect(PERSONAS[key].systemPrompt.length).toBeGreaterThan(50);
    }
  });

  it.skip("buildSystemPrompt injects context (goals, tasks, habit streaks)", () => {
    const ctx = { today: "2026-06-08", workMode: "DEEP", activeGoals: [{ title: "Learn Rust", progress: 30, category: "LEARNING" }],
      todayTasks: [{ title: "Read ch. 3", priority: "HIGH" }], habitStreaks: [], stalledGoals: [] };
    const out = buildSystemPrompt("mentor", ctx as any);
    expect(out).toContain("Learn Rust");
    expect(out).toContain("Read ch. 3");
  });
});
```

Other Phase 2 AI tests (all `it.skip` until shipped):
- `intent.ts`: high-confidence intent, low-confidence intent, malformed JSON falls back to `{ hasIntent: false }`.
- `context.ts`: `buildUserContext(userId)` returns the right shape from seeded Prisma rows; identifies stale goals (no activity ≥ 7 days).
- `quota.ts`: ~~incrementing past `DAILY_GEMINI_CALL_BUDGET`~~ — *cancelled by ADL #32 (no per-call cost on local Ollama; quotas deferred indefinitely)*.
- `cache.ts`: identical prompt-hash → cache hit; no provider call. *(Deferred per ADL #32 — still useful for latency if revisited.)*
- `provider.ts` (`src/lib/ai/index.ts`): `resolveChain()` returns `["ollama"]`; non-retryable Ollama error surfaces immediately as `AiUnavailableError`; the no-Frankenstein streaming guard still trips when zero tokens were emitted (vestigial in a single-provider chain but tested).
- `POST /api/ai/chat`: 401 unauthenticated; mocks the Ollama adapter once and persists `ChatMessage` rows under the right `ChatSession`.

All AI tests **mock the provider**:
```ts
vi.mock("@/lib/ai", () => ({
  complete: vi.fn(async () => ({ content: "mock", provider: "ollama", model: "llama3.1:8b", tokensIn: 1, tokensOut: 1 })),
  completeStream: vi.fn(),
}));
```

---

## Module 6 — Tenant Isolation (replaces RLS)

Tenancy lives in code, not in the database. Every API route handler that touches user data MUST refuse cross-user access. We test this with a table-driven integration suite that seeds two users (A, B), seeds a row owned by B, then calls the route under A's session.

```ts
// tests/integration/tenant-isolation.test.ts
import { describe, it, expect } from "vitest";
import { withRollback } from "../helpers/prismaTestClient";
import { mockSession } from "../helpers/auth";
import { callRoute } from "../helpers/route";

import * as goalsId    from "@/app/api/goals/[id]/route";
import * as tasksId    from "@/app/api/tasks/[id]/route";
import * as habitsId   from "@/app/api/habits/[id]/route";
import * as projectsId from "@/app/api/projects/[id]/route";
import * as journalId  from "@/app/api/journal/[id]/route";
import * as ideasId    from "@/app/api/ideas/[id]/route";
import * as blocksId   from "@/app/api/time-blocks/[id]/route";

const cases = [
  { name: "goals",       handler: goalsId,    seed: (db: any, userId: string) => db.goal.create({ data: { userId, title: "B", category: "CAREER" } }) },
  { name: "tasks",       handler: tasksId,    seed: (db: any, userId: string) => db.task.create({ data: { userId, title: "B", priority: "HIGH" } }) },
  { name: "habits",      handler: habitsId,   seed: (db: any, userId: string) => db.habit.create({ data: { userId, title: "B", frequency: "DAILY" } }) },
  { name: "projects",    handler: projectsId, seed: (db: any, userId: string) => db.project.create({ data: { userId, title: "B" } }) },
  { name: "journal",     handler: journalId,  seed: (db: any, userId: string) => db.journal.create({ data: { userId, body: "B" } }) },
  { name: "ideas",       handler: ideasId,    seed: (db: any, userId: string) => db.idea.create({ data: { userId, title: "B" } }) },
  { name: "time-blocks", handler: blocksId,   seed: (db: any, userId: string) => db.timeBlock.create({ data: { userId, title: "B", startAt: new Date(), endAt: new Date() } }) },
];

describe.each(cases)("Tenant isolation — $name/[id]", ({ handler, seed }) => {
  it("GET another user's row returns 404", async () => {
    await withRollback(async (db) => {
      const a = await db.user.create({ data: { email: "a@t", passwordHash: "x" } });
      const b = await db.user.create({ data: { email: "b@t", passwordHash: "x" } });
      const row = await seed(db, b.id);
      mockSession(a.id);
      const res = await callRoute({ handler, method: "GET", params: { id: row.id } });
      expect(res.status).toBe(404);
    });
  });

  it("DELETE another user's row returns 404 and does not delete it", async () => {
    await withRollback(async (db) => {
      const a = await db.user.create({ data: { email: "a2@t", passwordHash: "x" } });
      const b = await db.user.create({ data: { email: "b2@t", passwordHash: "x" } });
      const row = await seed(db, b.id);
      mockSession(a.id);
      const res = await callRoute({ handler, method: "DELETE", params: { id: row.id } });
      expect(res.status).toBe(404);
    });
  });
});
```

> A failure in this suite is **🔴 Critical** — it means user data is leaking across tenants. Block the PR.

---

## Module 7 — Planning

**Files:** `src/lib/planning/*.test.ts`

- `generateDailyPlan(userId, date)` populates `DailyPlan` (with `topPriorities` JSON per ADL #14) and the linked `TimeBlock` rows for today.
- `replan(input)` reshuffles `TimeBlock` rows without overlapping and respects fixed blocks.
- `applyTemplate(templateId, date)` materialises a `TimeBlockTemplate` into concrete `TimeBlock` rows for the given date.
- Edge: a replan with zero tasks should produce zero blocks, not throw.

---

## Module Coverage Targets

| Module | Min line coverage | Min branch coverage |
|---|---|---|
| Auth, middleware, `requireUserId` | 90% | 85% |
| Goals (route + hook + validation) | 85% | 80% |
| Tasks (route + hook + sort + subtask guard) | 85% | 80% |
| Habits & streak algorithm | 90% | 85% |
| Planning lib (`src/lib/planning`) | 90% | 85% |
| Validations (`src/lib/validations`) | 95% | 90% |
| Tenant isolation suite | 100% | 100% |
| API routes (overall) | 85% | 80% |
| AI — provider/personas/intent/context/quota/cache (Phase 2) | 85% | 80% |

---

## Running Module Tests

```powershell
Set-Location c:\PLOS\plos-app

# One-time — ensure plos_test exists with current schema (LocalDBAgent script)
npm run db:test:setup

# Full suite (unit + integration) — DATABASE_URL resolves to plos_test via .env.test
npm run test

# Watch mode during development
npm run test:watch

# Coverage report
npm run test:cov

# Single file
npx dotenv -e .env.test -- npx vitest run src/lib/habits/streak.test.ts

# Integration / tenant-isolation only
npm run test:int
```

`.env.test` is owned by [LocalDBAgent](.github/agents/LocalDBAgent.agent.md) — it sets `DATABASE_URL` to `postgresql://plos_dev_user:***@localhost:5432/plos_test`. Never edit `.env.test` directly; request changes through LocalDBAgent.

---

## Live Module Smoke (running dev server)

In addition to in-process unit/integration tests, run a **live smoke** against the actual dev server to prove every module's full stack works end-to-end: Next.js → API route → `requireUserId` → Prisma → DB. Useful before opening a PR or after merging a multi-module change.

### Two-terminal workflow

**Terminal 1 — dev server (against `.env.test` / `plos_test`, never dev/prod):**
```powershell
Set-Location c:\PLOS\plos-app
npx dotenv -e .env.test -- npm run dev
```

**Terminal 2 — smoke runner (also under `.env.test` so the runner sees the same DB):**
```powershell
Set-Location c:\PLOS\plos-app
npm run smoke
```

Add to `plos-app/package.json`:
```json
{
  "smoke": "dotenv -e .env.test -- tsx tests/smoke/run.ts"
}
```

### `tests/smoke/run.ts` — what it does

1. Uses `ensureTestUser()` + `prismaTest()` (re-uses the E2E helpers) to get a `userId`.
2. Creates a real `Session` row and grabs the `sessionToken`.
3. Iterates the module table below — for each, POST/GET against `http://localhost:3000/api/<module>` with the pinned `plos.session-token` cookie.
4. Prints a green ✓ / red ✗ table and exits non-zero on any failure.

```ts
// plos-app/tests/smoke/run.ts
import { randomBytes } from "node:crypto";
import { ensureTestUser } from "../helpers/auth";
import { prismaTest } from "../helpers/prismaTestClient";

const BASE = process.env.SMOKE_BASE_URL ?? "http://localhost:3000";

async function authedFetch(sessionToken: string, path: string, init: RequestInit = {}) {
  return fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      ...(init.headers ?? {}),
      cookie: `plos.session-token=${sessionToken}`,
      "content-type": "application/json",
    },
  });
}

const MODULES = [
  { name: "ping",         path: "/api/ping",         method: "GET",  body: null, expect: 200 },
  { name: "user.me",      path: "/api/user/me",      method: "GET",  body: null, expect: 200 },
  { name: "goals.list",   path: "/api/goals",        method: "GET",  body: null, expect: 200 },
  { name: "goals.create", path: "/api/goals",        method: "POST", body: { title: "smoke goal", category: "CAREER" }, expect: 200 },
  { name: "projects",     path: "/api/projects",     method: "GET",  body: null, expect: 200 },
  { name: "tasks",        path: "/api/tasks",        method: "GET",  body: null, expect: 200 },
  { name: "habits",       path: "/api/habits",       method: "GET",  body: null, expect: 200 },
  { name: "ideas",        path: "/api/ideas",        method: "GET",  body: null, expect: 200 },
  { name: "journal",      path: "/api/journal",      method: "GET",  body: null, expect: 200 },
  { name: "health",       path: "/api/health",       method: "GET",  body: null, expect: 200 },
  { name: "learning",     path: "/api/learning",     method: "GET",  body: null, expect: 200 },
  { name: "time-blocks",  path: "/api/time-blocks",  method: "GET",  body: null, expect: 200 },
  { name: "daily-plan",   path: "/api/daily-plan",   method: "GET",  body: null, expect: 200 },
  // 🚧 Phase 2 — enable when AI module ships:
  // { name: "ai.chat",   path: "/api/ai/chat",      method: "POST", body: { persona: "mentor", messages: [{ role: "user", content: "hi" }] }, expect: 200 },
];

async function main() {
  const userId = await ensureTestUser();
  const sessionToken = randomBytes(32).toString("hex");
  await prismaTest().session.create({
    data: { sessionToken, userId, expires: new Date(Date.now() + 60 * 60 * 1000) },
  });

  const results: Array<{ name: string; status: number; ok: boolean; ms: number }> = [];
  for (const m of MODULES) {
    const t0 = Date.now();
    let status = 0;
    try {
      const res = await authedFetch(sessionToken, m.path, {
        method: m.method,
        body: m.body ? JSON.stringify(m.body) : undefined,
      });
      status = res.status;
    } catch (e) {
      status = -1;
    }
    results.push({ name: m.name, status, ok: status === m.expect, ms: Date.now() - t0 });
  }

  await prismaTest().session.delete({ where: { sessionToken } }).catch(() => {});

  let failures = 0;
  for (const r of results) {
    const tag = r.ok ? "\x1b[32m✓\x1b[0m" : "\x1b[31m✗\x1b[0m";
    console.log(`${tag} ${r.name.padEnd(18)} ${String(r.status).padEnd(4)} ${r.ms} ms`);
    if (!r.ok) failures++;
  }
  if (failures > 0) {
    console.error(`\n${failures} smoke check(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll module smokes passed.");
}

main().catch((e) => { console.error(e); process.exit(1); });
```

### When to run it
- Before opening a PR that touches more than one module.
- After any change to `src/lib/auth.ts`, `src/lib/api.ts`, `src/lib/db.ts`, or `prisma/schema.prisma`.
- Post-deploy (when a hosted environment exists): point `SMOKE_BASE_URL` at the deploy URL (still using a `Session` row in the matching DB). ⚠️ Currently no hosted env exists — LocalDBAgent prime directive forbids remote DBs.

### Adding a module to the smoke
Append a row to the `MODULES` array with the route, method, minimum-valid body, and expected status. Every new route added by [Backend Agent](.github/agents/Backend%20Agent.agent.md) is **required** to register here.

> ⚠️ Smoke writes real rows (e.g. `goals.create`). Run only against `plos_test` (via `.env.test`). The runner deletes the test session after, but written domain rows remain — clean them up with `wipeUserData(userId)` from `tests/helpers/seed.ts` if you re-run frequently, or run `npm run db:test:reset` (LocalDBAgent script) to drop and re-create `plos_test` from a clean slate.

---

## Test File Location Convention

```
plos-app/
├── src/
│   ├── lib/                  # *.test.ts co-located with source
│   ├── hooks/                # *.test.tsx co-located with hook
│   ├── components/           # *.test.tsx for components with logic worth asserting
│   └── app/api/.../route.ts  # *.test.ts co-located with the route handler
└── tests/
    ├── setup.ts
    ├── helpers/
    │   ├── prismaTestClient.ts   # transactional Prisma + withRollback()
    │   ├── auth.ts               # mockSession()
    │   ├── route.ts              # NTARH callRoute() wrapper
    │   └── factories.ts          # mock data builders (Goal, Task, Habit, ...)
    └── integration/
        ├── tenant-isolation.test.ts
        └── planning-flow.test.ts
```

---

## Agent Rules

- Never make real LLM provider calls in unit tests — always `vi.mock("@/lib/ai/provider")`.
- Never hit `plos_dev` or `plos_prod` — only `plos_test` (via `.env.test`, owned by [LocalDBAgent](.github/agents/LocalDBAgent.agent.md)), and only via `withRollback()`.
- Env file ownership belongs to LocalDBAgent; never edit `.env.test` directly. If a new variable is needed, request it through LocalDBAgent.
- Every npm test script wraps its runner with `dotenv -e .env.test --` so `DATABASE_URL` resolves to `plos_test` deterministically — never rely on ambient env.
- Schema model names referenced in helpers and tests must match the Architect's canonical names (ADL #14: no `DailyPlanItem`; ADL #15: `HealthLog` / `LearningItem`). Cross-check `prisma/schema.prisma` before adding new test fixtures.
- All App Router route tests use **NTARH** (`tests/helpers/route.ts`) — never instantiate a fake `NextRequest` by hand.
- All session-dependent tests use `mockSession(userId | null)` — never stub `auth()` directly per file.
- Every new API route added by [Backend Agent](.github/agents/Backend%20Agent.agent.md) requires four tests: (1) 401 when unauthenticated, (2) happy path with raw JSON shape, (3) cross-tenant guard (404 on another user's row), (4) zod-invalid input returns 400.
- Streak calculation logic has zero tolerance — every edge case must be covered (missed days, frequency days, longest streak preservation).
- When a bug is fixed, write a regression test first, then fix the bug.
- Mock data factories live in `tests/helpers/factories.ts` — never duplicate inline mock data across files.
- React Query hook tests use a fresh `QueryClient` per test with `retry: false`.
- Never reintroduce `@supabase/*`, `@google/generative-ai`, `openai`, `@anthropic-ai/sdk`, `groq-sdk`, `?sslmode=require`, or any non-localhost DB URL — tenancy lives in code, the LLM is reached via the `@/lib/ai` facade only (Ollama-only per ADL #32), the DB is local-only (LocalDBAgent prime directive).
- After adding a new module, update the Coverage Targets table in this file.
- Module smoke (`npm run smoke`) is **required** before opening a PR that touches multiple modules or any of: `src/lib/auth.ts`, `src/lib/api.ts`, `src/lib/db.ts`, `prisma/schema.prisma`. Every new API route added by Backend Agent must be registered in `tests/smoke/run.ts`.
- Coverage thresholds are enforced in CI — a PR that drops below threshold is blocked from merging.
