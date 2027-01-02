import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

const usageRows: Array<Record<string, unknown>> = [];
vi.mock("./repo", () => ({
  insertUsage: async (row: Record<string, unknown>) => {
    usageRows.push(row);
  },
}));

const { completeJson, complete, stream, setAiProviderForTesting } = await import("./gateway");
const { fakeProvider, fakeResult, setFakeResponder } = await import("./providers/fake");
const { AiError } = await import("./types");
type ProviderRequest = import("./types").ProviderRequest;

const schema = z.object({ reason: z.string().min(1) });
const user = { role: "user" as const, content: "Hello" };

beforeEach(() => {
  usageRows.length = 0;
  setAiProviderForTesting(fakeProvider);
});
afterEach(() => {
  setFakeResponder(null);
  setAiProviderForTesting(null);
});

describe("gateway", () => {
  it("answers a picture with the fake provider's text, keeping nothing of it in usage", async () => {
    const value = await completeJson({
      feature: "attachment_read",
      size: "large",
      messages: [{ ...user, picture: { mediaType: "image/jpeg", base64: "QUJD" } }],
      userId: "u1",
      schema: z.object({ text: z.string() }),
    });
    expect(value.text).toBeTruthy();
    expect(JSON.stringify(usageRows)).not.toMatch(/QUJD|Fake text/);
  });

  it("routes by size and writes one usage row per call", async () => {
    const seen: ProviderRequest[] = [];
    setFakeResponder((req) => {
      seen.push(req);
      return fakeResult('{"reason":"Due today"}');
    });
    const value = await completeJson({
      feature: "ranking_wording",
      size: "small",
      messages: [user],
      userId: "u1",
      schema,
    });
    expect(value).toEqual({ reason: "Due today" });
    expect(seen[0]).toMatchObject({ model: "fake-small", json: true, timeoutMs: 20_000 });
    await complete({ feature: "chat", size: "large", messages: [user], userId: "u1" });
    expect(seen[1]).toMatchObject({ model: "fake-large", json: false, timeoutMs: 60_000 });
    expect(usageRows).toEqual([
      expect.objectContaining({ feature: "ranking_wording", model: "fake-small", outcome: "OK" }),
      expect.objectContaining({ feature: "chat", model: "fake-large", outcome: "OK" }),
    ]);
    // Usage rows hold counts and codes only.
    expect(Object.keys(usageRows[0]!).sort()).toEqual(
      ["feature", "latencyMs", "model", "outcome", "tokensIn", "tokensOut", "userId"].sort(),
    );
  });

  it("retries invalid output once with the validation error", async () => {
    const replies = ["not json", '{"reason":"Fixed"}'];
    const seen: ProviderRequest[] = [];
    setFakeResponder((req) => {
      seen.push(req);
      return fakeResult(replies.shift()!);
    });
    await expect(
      completeJson({
        feature: "ranking_wording",
        size: "small",
        messages: [user],
        userId: null,
        schema,
      }),
    ).resolves.toEqual({ reason: "Fixed" });
    expect(seen[1]!.messages.at(-1)?.content).toMatch(/wasn't valid JSON/);
    expect(usageRows.map((r) => r.outcome)).toEqual(["AI_INVALID_OUTPUT", "OK"]);
  });

  it("gives up with AI_INVALID_OUTPUT after the retry", async () => {
    setFakeResponder(() => fakeResult('```json\n{"reason":""}\n```'));
    await expect(
      completeJson({
        feature: "ranking_wording",
        size: "small",
        messages: [user],
        userId: null,
        schema,
      }),
    ).rejects.toMatchObject({ code: "AI_INVALID_OUTPUT" });
    expect(usageRows).toHaveLength(2);
  });

  it("passes a timeout through as AI_TIMEOUT and records it", async () => {
    setFakeResponder(() => {
      throw new AiError("AI_TIMEOUT");
    });
    await expect(
      complete({ feature: "chat", size: "large", messages: [user], userId: "u1" }),
    ).rejects.toMatchObject({ code: "AI_TIMEOUT" });
    expect(usageRows[0]).toMatchObject({ outcome: "AI_TIMEOUT", tokensIn: 0 });
  });

  it("maps unexpected provider errors to AI_UNAVAILABLE", async () => {
    setFakeResponder(() => {
      throw new Error("socket hang up");
    });
    await expect(
      complete({ feature: "chat", size: "large", messages: [user], userId: "u1" }),
    ).rejects.toMatchObject({ code: "AI_UNAVAILABLE" });
  });

  it("is unavailable when a real provider has no model configured", async () => {
    setAiProviderForTesting({ ...fakeProvider, id: "portkey" });
    await expect(
      complete({ feature: "chat", size: "large", messages: [user], userId: "u1" }),
    ).rejects.toMatchObject({ code: "AI_UNAVAILABLE" });
    expect(usageRows[0]).toMatchObject({ model: "none", outcome: "AI_UNAVAILABLE" });
  });

  it("streams text and records usage when the stream ends", async () => {
    setFakeResponder(() => fakeResult("One two three"));
    let text = "";
    for await (const event of stream({
      feature: "chat",
      size: "large",
      messages: [user],
      userId: "u1",
    })) {
      if (event.type === "text") text += event.text;
    }
    expect(text).toBe("One two three");
    expect(usageRows).toEqual([expect.objectContaining({ feature: "chat", outcome: "OK" })]);
  });
});
