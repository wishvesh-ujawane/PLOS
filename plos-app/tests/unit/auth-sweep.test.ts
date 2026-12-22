import { readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { proxy } from "@/proxy";

/**
 * Route auth sweep (IMPLEMENTATION-PLAN 2.7). Finds every route handler, calls
 * each exported method without a session and expects 401, so a new route that
 * forgets authentication fails CI automatically. Also checks the proxy blocks
 * cross-origin state changes on every API path.
 */

// Outside Next.js there is no request scope: v1 handlers read an empty cookie store.
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, set: () => undefined }),
  headers: async () => new Headers(),
}));

// Any database access before the auth check is a bug: fail loudly instead of connecting.
vi.mock("@/lib/db", () => {
  const fail = (): never => {
    throw new Error("Database accessed before authentication");
  };
  const handler: ProxyHandler<object> = { get: () => new Proxy(fail, handler), apply: fail };
  return { prisma: new Proxy({}, handler) };
});

const API_ROOT = fileURLToPath(new URL("../../src/app/api", import.meta.url));
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
const ORIGIN = "http://localhost:3000";

/**
 * Routes that are public by design (API §2.1: `/api/auth/*`, the Android app's
 * sign-in and `/api/status`; `ping` is the v1 health check). The cron route
 * authenticates with its secret.
 */
const PUBLIC_ROUTES = new Set([
  "auth/forgot",
  "auth/reset",
  "auth/sign-in",
  "auth/sign-out",
  "auth/sign-up",
  "ext/v1/auth/sign-in",
  "ping",
  "status",
]);

function findRoutes(dir: string, prefix = ""): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) return findRoutes(path.join(dir, entry.name), rel);
    return entry.name === "route.ts" ? [prefix] : [];
  });
}

function toUrlPath(route: string): string {
  return `/api/${route.replace(/\[\.\.\.\w+\]/g, "x/y").replace(/\[\w+\]/g, "sweep-id")}`;
}

function paramsFor(route: string): Promise<Record<string, string>> {
  const params: Record<string, string> = {};
  for (const match of route.matchAll(/\[(\w+)\]/g)) params[match[1] as string] = "sweep-id";
  return Promise.resolve(params);
}

const routes = findRoutes(API_ROOT).sort();

// The first route import loads the Prisma client, which can take >5 s on a busy machine.
describe("route auth sweep", { timeout: 20_000 }, () => {
  it("finds the route handlers", () => {
    expect(routes.length).toBeGreaterThan(40);
  });

  const protectedRoutes = routes.filter((route) => !PUBLIC_ROUTES.has(route));

  it.each(protectedRoutes)("%s rejects requests without a session", async (route) => {
    const mod = (await import(path.join(API_ROOT, route, "route.ts"))) as Record<string, unknown>;
    const methods = METHODS.filter((method) => typeof mod[method] === "function");
    expect(methods.length, `${route} exports no handlers`).toBeGreaterThan(0);

    for (const method of methods) {
      const handler = mod[method] as (req: NextRequest, ctx: unknown) => Promise<Response>;
      const hasBody = method !== "GET" && method !== "DELETE";
      const req = new NextRequest(`${ORIGIN}${toUrlPath(route)}`, {
        method,
        headers: { origin: ORIGIN, "content-type": "application/json" },
        body: hasBody ? "{}" : undefined,
      });
      const res = await handler(req, { params: paramsFor(route) });
      expect(res.status, `${method} /api/${route}`).toBe(401);
    }
  });
});

describe("proxy CSRF guard", () => {
  // Cron and token routes authenticate with a bearer secret; the proxy exempts them.
  const stateChanging = routes.filter(
    (route) => !route.startsWith("cron/") && !route.startsWith("ext/"),
  );

  it.each(stateChanging)("%s blocks cross-origin POST", (route) => {
    const req = new NextRequest(`${ORIGIN}${toUrlPath(route)}`, {
      method: "POST",
      headers: { origin: "https://evil.example" },
    });
    expect(proxy(req).status).toBe(403);
  });

  // An app bearer never excuses a cookie: some v1 routes read the cookie whatever else is sent.
  it.each(stateChanging)("%s blocks a cookie sent with an app bearer and no Origin", (route) => {
    for (const origin of [undefined, "https://evil.example"]) {
      const req = new NextRequest(`${ORIGIN}${toUrlPath(route)}`, {
        method: "POST",
        headers: {
          authorization: "Bearer plos_ms_any-value",
          cookie: "plos_session=tok",
          ...(origin ? { origin } : {}),
        },
      });
      expect(proxy(req).status).toBe(403);
    }
  });

  it("blocks state changes with no Origin header", () => {
    const req = new NextRequest(`${ORIGIN}/api/tasks`, { method: "DELETE" });
    expect(proxy(req).status).toBe(403);
  });

  it("lets same-origin and read requests through", () => {
    const post = new NextRequest(`${ORIGIN}/api/tasks`, {
      method: "POST",
      headers: { origin: ORIGIN },
    });
    const get = new NextRequest(`${ORIGIN}/api/tasks`, {
      headers: { origin: "https://evil.example" },
    });
    expect(proxy(post).status).toBe(200);
    expect(proxy(get).status).toBe(200);
  });

  it("exempts secret- and token-authenticated paths", () => {
    for (const pathname of ["/api/cron/tick", "/api/ext/v1/ingest/planner"]) {
      const req = new NextRequest(`${ORIGIN}${pathname}`, { method: "POST" });
      expect(proxy(req).status).toBe(200);
    }
  });

  it("lets the Android app's bearer requests through; a cookie alone still needs the Origin", () => {
    const app = new NextRequest(`${ORIGIN}/api/tasks`, {
      method: "POST",
      headers: { authorization: "Bearer plos_ms_app-token" },
    });
    expect(proxy(app).status).toBe(200);

    for (const authorization of ["Bearer plos_pat_abc_secret", "Bearer anything-else"]) {
      const other = new NextRequest(`${ORIGIN}/api/tasks`, {
        method: "POST",
        headers: { authorization, cookie: "plos_session=tok" },
      });
      expect(proxy(other).status).toBe(403);
    }
  });
});
