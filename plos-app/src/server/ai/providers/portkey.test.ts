import { describe, expect, it } from "vitest";
import { createPortkeyProvider } from "./portkey";
import type { ProviderRequest } from "../types";

const req: ProviderRequest = {
  feature: "chat",
  model: "model-large",
  messages: [{ role: "user", content: "Private question about my money" }],
  json: false,
  maxOutputTokens: 100,
  timeoutMs: 5_000,
  traceId: "trace-123",
};

function reply(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const ok = {
  id: "c1",
  object: "chat.completion",
  created: 0,
  model: "model-large",
  choices: [
    {
      index: 0,
      finish_reason: "stop",
      message: { role: "assistant", content: "Hi", refusal: null },
    },
  ],
  usage: { prompt_tokens: 12, completion_tokens: 3, total_tokens: 15 },
};

describe("Portkey provider", () => {
  it("sends do-not-track, the trace id and feature-only metadata, once", async () => {
    const calls: Request[] = [];
    const provider = createPortkeyProvider({
      apiKey: "pk-test",
      baseURL: "https://gateway.test/v1",
      configId: "cfg-1",
      fetch: async (input, init) => {
        calls.push(new Request(input, init));
        return reply(200, ok);
      },
    });
    const result = await provider.complete(req);
    expect(result).toEqual({ content: "Hi", toolCalls: [], tokensIn: 12, tokensOut: 3 });
    expect(calls).toHaveLength(1);
    const h = calls[0]!.headers;
    expect(h.get("x-portkey-debug")).toBe("false");
    expect(h.get("x-portkey-trace-id")).toBe("trace-123");
    expect(h.get("x-portkey-config")).toBe("cfg-1");
    expect(JSON.parse(h.get("x-portkey-metadata")!)).toEqual({ feature: "chat" });
  });

  it("sends a picture as a data URL part with the text", async () => {
    let sent: { messages: unknown[] } | undefined;
    const provider = createPortkeyProvider({
      apiKey: "pk-test",
      baseURL: "https://gateway.test/v1",
      fetch: async (input, init) => {
        sent = (await new Request(input, init).json()) as { messages: unknown[] };
        return reply(200, ok);
      },
    });
    await provider.complete({
      ...req,
      feature: "attachment_read",
      messages: [
        {
          role: "user",
          content: "Transcribe the text in this picture.",
          picture: { mediaType: "image/png", base64: "QUJD" },
        },
      ],
    });
    expect(sent?.messages).toEqual([
      {
        role: "user",
        content: [
          { type: "text", text: "Transcribe the text in this picture." },
          { type: "image_url", image_url: { url: "data:image/png;base64,QUJD", detail: "high" } },
        ],
      },
    ]);
  });

  it("maps 429 and 5xx to AI_UNAVAILABLE without retrying", async () => {
    let count = 0;
    const provider = createPortkeyProvider({
      apiKey: "pk-test",
      baseURL: "https://gateway.test/v1",
      fetch: async () => {
        count += 1;
        return reply(429, { error: { message: "slow down" } });
      },
    });
    await expect(provider.complete(req)).rejects.toMatchObject({ code: "AI_UNAVAILABLE" });
    expect(count).toBe(1);
  });

  it("maps a timeout to AI_TIMEOUT", async () => {
    const provider = createPortkeyProvider({
      apiKey: "pk-test",
      baseURL: "https://gateway.test/v1",
      fetch: (_input, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(Object.assign(new Error("aborted"), { name: "AbortError" })),
          );
        }),
    });
    await expect(provider.complete({ ...req, timeoutMs: 20 })).rejects.toMatchObject({
      code: "AI_TIMEOUT",
    });
  });

  it("returns tool calls", async () => {
    const provider = createPortkeyProvider({
      apiKey: "pk-test",
      baseURL: "https://gateway.test/v1",
      fetch: async () =>
        reply(200, {
          ...ok,
          choices: [
            {
              index: 0,
              finish_reason: "tool_calls",
              message: {
                role: "assistant",
                content: null,
                refusal: null,
                tool_calls: [
                  {
                    id: "t1",
                    type: "function",
                    function: { name: "get_tasks", arguments: '{"filter":"today"}' },
                  },
                ],
              },
            },
          ],
        }),
    });
    const result = await provider.complete(req);
    expect(result.toolCalls).toEqual([
      { id: "t1", name: "get_tasks", arguments: '{"filter":"today"}' },
    ]);
  });
});
