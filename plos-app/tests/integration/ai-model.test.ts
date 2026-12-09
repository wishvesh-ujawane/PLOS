import { NextRequest, type NextResponse } from "next/server";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { GET as modelGet, PUT as modelPut } from "@/app/api/ai/model/route";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { complete, defaultModel, setAiProviderForTesting } from "@/server/ai/gateway";
import { setFakeResponder } from "@/server/ai/providers/fake";
import { AiError, type AiProvider, type ProviderRequest } from "@/server/ai/types";
import { createSession } from "@/server/auth/session";

/** IMPLEMENTATION-PLAN F1: change the AI model from Settings. */
const ORIGIN = "http://localhost:3000";
const SLUG = "@test-provider/model-one";
type Handler = (req: NextRequest) => Promise<NextResponse>;

let userId = "";
let token = "";

async function call<T = unknown>(handler: Handler, body?: unknown) {
  const res = await handler(
    new NextRequest(`${ORIGIN}/api/ai/model`, {
      method: body === undefined ? "GET" : "PUT",
      headers: {
        origin: ORIGIN,
        cookie: `plos_session=${token}`,
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );
  return {
    status: res.status,
    json: (await res.json()) as {
      data: T;
      error?: { code: string; fields?: Record<string, string> };
    },
  };
}

interface Setting {
  model: string | null;
  defaultModel: string | null;
  activeModel: string | null;
}

beforeEach(async () => {
  await prisma.user.deleteMany();
  await prisma.rateLimit.deleteMany();
  userId = (await prisma.user.create({ data: { email: "ai@example.test", passwordHash: "x" } })).id;
  token = (await createSession(userId, "vitest")).token;
});

afterEach(() => {
  setFakeResponder(null);
  setAiProviderForTesting(null);
});

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe("Settings → AI model (F1)", () => {
  it("saves a slug only after a test call answers; null goes back to the default", async () => {
    const start = await call<Setting>(modelGet);
    expect(start.json.data).toMatchObject({ model: null, defaultModel: defaultModel() });

    const bad = await call(modelPut, { model: "gpt-4o" });
    expect(bad.status).toBe(422);

    const saved = await call<Setting>(modelPut, { model: SLUG });
    expect(saved.json.data).toMatchObject({ model: SLUG, activeModel: SLUG });
    expect(await prisma.aiUsage.count({ where: { userId, feature: "model_check" } })).toBe(1);

    setFakeResponder(() => {
      throw new AiError("AI_UNAVAILABLE");
    });
    const failed = await call(modelPut, { model: "@test-provider/typo" });
    expect(failed.status).toBe(422);
    expect(failed.json.error?.fields?.model).toMatch(/didn't answer/);
    expect((await call<Setting>(modelGet)).json.data.model).toBe(SLUG);

    setFakeResponder(null);
    const reset = await call<Setting>(modelPut, { model: null });
    expect(reset.json.data).toMatchObject({ model: null, activeModel: defaultModel() });
  });

  it("the gateway calls the saved model for this owner", async () => {
    const seen: string[] = [];
    const provider: AiProvider = {
      id: "test",
      complete: async (req: ProviderRequest) => {
        seen.push(req.model);
        return { content: "OK", toolCalls: [], tokensIn: 1, tokensOut: 1 };
      },
      async *stream() {
        yield { type: "text", text: "OK" } as never;
      },
    };
    setAiProviderForTesting(provider);
    // The saved model only overrides AI_MODEL, which must be set (ADL #49).
    const serverDefault = env.AI_MODEL;
    env.AI_MODEL = "@test-provider/server-default";
    await prisma.user.update({ where: { id: userId }, data: { aiModel: SLUG } });
    try {
      await complete({
        feature: "chat",
        size: "small",
        userId,
        messages: [{ role: "user", content: "Hi" }],
      });
    } finally {
      if (serverDefault === undefined) delete env.AI_MODEL;
      else env.AI_MODEL = serverDefault;
    }
    expect(seen).toEqual([SLUG]);
    const row = await prisma.aiUsage.findFirstOrThrow({ where: { userId, feature: "chat" } });
    expect(row.model).toBe(SLUG);
  });
});
