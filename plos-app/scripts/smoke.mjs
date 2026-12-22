#!/usr/bin/env node
/**
 * Post-deploy smoke check (ARCHITECTURE §16.2): read-only, no credentials, no writes.
 *
 *   node scripts/smoke.mjs https://plosapp-stage.vercel.app [--region bom1]
 *
 * Behind a corporate proxy, run with NODE_USE_ENV_PROXY=1. Exits 1 if any check fails.
 */
const args = process.argv.slice(2);
const base = (args.find((a) => !a.startsWith("--")) ?? "").replace(/\/$/, "");
const regionArg = args.indexOf("--region");
const region = regionArg >= 0 ? args[regionArg + 1] : "bom1";
if (!/^https?:\/\//.test(base)) {
  console.error("Usage: node scripts/smoke.mjs <base-url> [--region bom1]");
  process.exit(2);
}
const https = base.startsWith("https://");
const FOREIGN = "https://smoke-check.invalid";

const results = [];
async function check(name, fn) {
  try {
    const detail = await fn();
    results.push({ name, ok: true, detail: detail ?? "" });
  } catch (err) {
    results.push({ name, ok: false, detail: err instanceof Error ? err.message : String(err) });
  }
}
const expect = (cond, message) => {
  if (!cond) throw new Error(message);
};
const get = (path, init = {}) => fetch(`${base}${path}`, { redirect: "manual", ...init });

await check("GET /api/status: 200, database up, no-store, request id", async () => {
  const res = await get("/api/status");
  const body = await res.json();
  expect(res.status === 200, `status ${res.status}`);
  expect(body?.ok === true && body?.data?.db === "up", `body ${JSON.stringify(body)}`);
  expect(res.headers.get("cache-control")?.includes("no-store"), "Cache-Control isn't no-store");
  expect(res.headers.get("x-request-id"), "no X-Request-Id");
  return `version ${body.data.version}`;
});

await check("GET /login: security headers", async () => {
  const res = await get("/login");
  expect(res.status === 200, `status ${res.status}`);
  const csp = res.headers.get("content-security-policy") ?? "";
  expect(/script-src[^;]*'nonce-/.test(csp), "CSP has no script nonce");
  expect(csp.includes("frame-ancestors 'none'"), "CSP allows framing");
  expect(res.headers.get("x-content-type-options") === "nosniff", "no nosniff");
  expect(res.headers.get("x-frame-options") === "DENY", "X-Frame-Options isn't DENY");
  expect(res.headers.get("referrer-policy"), "no Referrer-Policy");
  if (https) expect(res.headers.get("strict-transport-security"), "no HSTS");
  expect(!res.headers.get("x-powered-by"), "X-Powered-By is exposed");
});

await check("GET /api/me without a session: 401 UNAUTHENTICATED", async () => {
  const res = await get("/api/me");
  const body = await res.json();
  expect(res.status === 401 && body?.error?.code === "UNAUTHENTICATED", `status ${res.status}`);
});

await check("POST /api/tasks from another origin: 403 (CSRF guard)", async () => {
  const res = await get("/api/tasks", {
    method: "POST",
    headers: { origin: FOREIGN, "content-type": "application/json" },
    body: "{}",
  });
  expect(res.status === 403, `status ${res.status}`);
});

await check("POST /api/cron/tick without the secret: 401", async () => {
  const res = await get("/api/cron/tick", { method: "POST" });
  expect(res.status === 401, `status ${res.status}`);
});

await check("OPTIONS planner ingest from an unknown origin: not allowed (CORS)", async () => {
  const res = await get("/api/ext/v1/ingest/planner", {
    method: "OPTIONS",
    headers: { origin: FOREIGN, "access-control-request-method": "POST" },
  });
  const allowed = res.headers.get("access-control-allow-origin");
  expect(allowed !== FOREIGN && allowed !== "*", `allows ${allowed}`);
  expect(res.headers.get("access-control-allow-credentials") !== "true", "allows credentials");
});

await check("GET /board without a session: redirect to /login", async () => {
  const res = await get("/board");
  expect([302, 303, 307, 308].includes(res.status), `status ${res.status}`);
  expect((res.headers.get("location") ?? "").includes("/login"), "not sent to /login");
});

await check("GET /icon.svg: cached", async () => {
  const res = await get("/icon.svg");
  expect(res.status === 200, `status ${res.status}`);
  const maxAge = Number(/max-age=(\d+)/.exec(res.headers.get("cache-control") ?? "")?.[1] ?? 0);
  expect(maxAge > 0, `Cache-Control is "${res.headers.get("cache-control")}"`);
});

await check(`Functions run in ${region} (next to the database)`, async () => {
  const id = (await get("/api/status")).headers.get("x-vercel-id");
  if (!id) return "not on Vercel; skipped";
  const fn = id.split("::").at(-2);
  expect(
    fn === region,
    `functions run in ${fn} (x-vercel-id ${id.split("::").slice(0, -1).join("::")})`,
  );
  return id.split("::").slice(0, -1).join(" → ");
});

let failed = 0;
for (const r of results) {
  if (!r.ok) failed += 1;
  console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name}${r.detail ? `  (${r.detail})` : ""}`);
}
console.log(`\n${results.length - failed}/${results.length} checks passed for ${base}`);
process.exit(failed ? 1 : 0);
