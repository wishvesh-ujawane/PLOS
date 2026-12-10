import { afterEach, describe, expect, it, vi } from "vitest";
import { logger, redact } from "./logger";

afterEach(() => vi.restoreAllMocks());

describe("logger", () => {
  it("keeps only allow-listed primitive fields", () => {
    expect(
      redact({
        requestId: "r1",
        status: 500,
        outcome: "failed",
        email: "owner@example.test",
        amount: "1250.50",
        body: { note: "private" },
        userId: { nested: true },
      }),
    ).toEqual({ requestId: "r1", status: 500, outcome: "failed" });
  });

  it("truncates long strings", () => {
    const { route } = redact({ route: "x".repeat(500) });
    expect(String(route).length).toBeLessThanOrEqual(121);
  });

  it("writes one JSON line per event", () => {
    const spy = vi.spyOn(console, "warn").mockImplementation(() => {});
    logger.info("request", { route: "/api/tasks", note: "secret" });
    const line = JSON.parse(String(spy.mock.calls[0]?.[0]));
    expect(line).toMatchObject({ level: "info", event: "request", route: "/api/tasks" });
    expect(line).not.toHaveProperty("note");
  });
});
