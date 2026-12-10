import "server-only";
import { randomUUID } from "node:crypto";
import type { z, ZodType } from "zod";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import { getAiModel as savedModel } from "@/server/user/service";
import { fakeProvider } from "./providers/fake";
import { createPortkeyProvider } from "./providers/portkey";
import { insertUsage, latestOutcome } from "./repo";
import {
  AiError,
  type AiErrorCode,
  type AiFeature,
  type AiMessage,
  type AiProvider,
  type AiSize,
  type AiToolSpec,
  type ProviderRequest,
  type ProviderResult,
  type StreamEvent,
} from "./types";

/**
 * The only code that talks to a model provider (ARCHITECTURE §9.1–9.3).
 * - Provider from `AI_PROVIDER`: `portkey` (hosted) or `fake` (tests, E2E, local
 *   default). Hosted without it configured fails closed → rule-based fallbacks.
 * - One model (`AI_MODEL`, owner decision ADL #46); size sets only the time
 *   limits (20 s / 60 s) and output caps.
 * - Structured output is Zod-validated with one retry that includes the error.
 * - Every call writes an `ai_usage` row (no prompts or outputs).
 * Never call inside a database transaction.
 */
const TIMEOUT_MS: Record<AiSize, number> = { small: 20_000, large: 60_000 };
const MAX_OUTPUT_TOKENS: Record<AiSize, number> = { small: 1_200, large: 2_500 };
const FAKE_MODEL: Record<AiSize, string> = { small: "fake-small", large: "fake-large" };

let override: AiProvider | null = null;
let cached: AiProvider | null | undefined;

/** Tests only: force a provider (null restores the configured one). */
export function setAiProviderForTesting(provider: AiProvider | null): void {
  override = provider;
}

function configuredProvider(): AiProvider | null {
  if (cached !== undefined) return cached;
  const choice = env.AI_PROVIDER ?? (env.VERCEL ? undefined : "fake");
  if (choice === "fake") cached = fakeProvider;
  else if (choice === "portkey" && env.PORTKEY_API_KEY && env.PORTKEY_BASE_URL) {
    cached = createPortkeyProvider({
      apiKey: env.PORTKEY_API_KEY,
      baseURL: env.PORTKEY_BASE_URL,
      configId: env.PORTKEY_CONFIG_ID,
    });
  } else cached = null;
  return cached;
}

function resolve(size: AiSize): { provider: AiProvider; model: string } | null {
  const provider = override ?? configuredProvider();
  if (!provider) return null;
  if (provider.id === "fake") return { provider, model: FAKE_MODEL[size] };
  return env.AI_MODEL ? { provider, model: env.AI_MODEL } : null;
}

/**
 * The model for one call (F1): an explicit model (the Settings check), else
 * the owner's saved choice, else `AI_MODEL`. The fake provider keeps its names.
 */
async function resolveFor(
  input: CallInput,
): Promise<{ provider: AiProvider; model: string } | null> {
  const provider = override ?? configuredProvider();
  if (!provider) return null;
  if (provider.id === "fake") return { provider, model: FAKE_MODEL[input.size] };
  // AI_MODEL is required for AI to be configured at all; a saved model only overrides it.
  if (!env.AI_MODEL) return null;
  const model =
    input.model ?? (input.userId ? await savedModel(input.userId) : null) ?? env.AI_MODEL;
  return { provider, model };
}

/** The server's default model (`AI_MODEL`), shown in Settings next to the saved one. */
export function defaultModel(): string | null {
  return env.AI_MODEL ?? null;
}

/**
 * Settings → AI model check (F1): one tiny call to `model`. Throws `AiError`
 * when it doesn't answer, so the previous choice stays.
 */
export async function checkModel(userId: string, model: string): Promise<void> {
  await call(
    {
      feature: "model_check",
      size: "small",
      userId,
      model,
      maxOutputTokens: 5,
      messages: [{ role: "user", content: "Reply with the single word OK." }],
    },
    false,
  );
}

/** True when a provider and model are configured (screens use it to label fallbacks). */
export function isAiConfigured(size: AiSize = "small"): boolean {
  return resolve(size) !== null;
}

const STATUS_WINDOW_MS = 24 * 60 * 60 * 1000;

/**
 * "AI is paused" signal for a screen (PRD §14.1): FALLBACK when no provider is
 * configured, or when the owner's latest call for `feature` in the last day
 * failed. Read from `ai_usage`, so a screen never waits for the AI.
 */
export async function aiStatusFor(
  userId: string,
  feature: AiFeature,
  size: AiSize = "small",
  now = new Date(),
): Promise<"OK" | "FALLBACK"> {
  if (!isAiConfigured(size)) return "FALLBACK";
  const outcome = await latestOutcome(userId, feature, new Date(now.getTime() - STATUS_WINDOW_MS));
  return outcome === null || outcome === "OK" ? "OK" : "FALLBACK";
}

interface CallInput {
  feature: AiFeature;
  size: AiSize;
  messages: AiMessage[];
  /** Owner id for usage rows; null for system work. */
  userId: string | null;
  tools?: AiToolSpec[];
  timeoutMs?: number;
  maxOutputTokens?: number;
  traceId?: string;
  signal?: AbortSignal;
  /** Settings check only: call this model instead of the configured one. */
  model?: string;
}

interface Usage {
  userId: string | null;
  feature: AiFeature;
  model: string;
  tokensIn: number;
  tokensOut: number;
  latencyMs: number;
  outcome: "OK" | AiErrorCode;
}

async function logUsage(row: Usage): Promise<void> {
  try {
    await insertUsage({ ...row, latencyMs: Math.max(0, Math.round(row.latencyMs)) });
  } catch (error) {
    // Usage is for visibility only (D10); losing a row must not fail the feature.
    logger.warn("ai_usage_write_failed", {
      feature: row.feature,
      errorCode: error instanceof Error ? error.name : "unknown",
    });
  }
}

function request(input: CallInput, model: string, json: boolean): ProviderRequest {
  return {
    feature: input.feature,
    model,
    messages: input.messages,
    json,
    ...(input.tools ? { tools: input.tools } : {}),
    maxOutputTokens: input.maxOutputTokens ?? MAX_OUTPUT_TOKENS[input.size],
    timeoutMs: input.timeoutMs ?? TIMEOUT_MS[input.size],
    traceId: input.traceId ?? randomUUID(),
    ...(input.signal ? { signal: input.signal } : {}),
  };
}

async function call(
  input: CallInput,
  json: boolean,
  isValid: (result: ProviderResult) => boolean = () => true,
): Promise<ProviderResult> {
  const target = await resolveFor(input);
  if (!target) {
    await logUsage({
      userId: input.userId,
      feature: input.feature,
      model: "none",
      tokensIn: 0,
      tokensOut: 0,
      latencyMs: 0,
      outcome: "AI_UNAVAILABLE",
    });
    throw new AiError("AI_UNAVAILABLE");
  }
  const started = performance.now();
  const base = { userId: input.userId, feature: input.feature, model: target.model };
  try {
    const result = await target.provider.complete(request(input, target.model, json));
    await logUsage({
      ...base,
      tokensIn: result.tokensIn,
      tokensOut: result.tokensOut,
      latencyMs: performance.now() - started,
      outcome: isValid(result) ? "OK" : "AI_INVALID_OUTPUT",
    });
    return result;
  } catch (error) {
    const aiError =
      error instanceof AiError ? error : new AiError("AI_UNAVAILABLE", { cause: error });
    logger.warn("ai_call_failed", { feature: input.feature, errorCode: aiError.code });
    await logUsage({
      ...base,
      tokensIn: 0,
      tokensOut: 0,
      latencyMs: performance.now() - started,
      outcome: aiError.code,
    });
    throw aiError;
  }
}

/** Models sometimes wrap JSON in a Markdown fence despite instructions. */
export function parseJsonOutput(content: string): unknown {
  const trimmed = content.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/.exec(trimmed);
  try {
    return JSON.parse(fenced?.[1] ?? trimmed);
  } catch {
    return undefined;
  }
}

function describeIssues(error: z.ZodError): string {
  return error.issues
    .slice(0, 5)
    .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
    .join("; ");
}

/**
 * Structured output (ARCHITECTURE §9.3): JSON mode, validated with `schema`;
 * one retry with the validation error, then `AI_INVALID_OUTPUT`.
 */
export async function completeJson<S extends ZodType>(
  input: CallInput & { schema: S },
): Promise<z.output<S>> {
  let messages = input.messages;
  const check = (r: ProviderResult) => input.schema.safeParse(parseJsonOutput(r.content));
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const result = await call({ ...input, messages }, true, (r) => check(r).success);
    const parsed = check(result);
    if (parsed.success) return parsed.data;
    logger.warn("ai_invalid_output", { feature: input.feature, attempt });
    messages = [
      ...input.messages,
      { role: "assistant", content: result.content },
      {
        role: "user",
        content: `That reply wasn't valid JSON for the required shape (${describeIssues(parsed.error)}). Reply again with only the corrected JSON object.`,
      },
    ];
  }
  throw new AiError("AI_INVALID_OUTPUT");
}

/** Free text or tool calls (chat's tool loop). */
export function complete(input: CallInput): Promise<ProviderResult> {
  return call(input, false);
}

/**
 * Streamed output (chat): text deltas, then the tool calls the model asked for
 * (if any). The usage row is written when the stream ends, fails or is stopped.
 */
export async function* stream(input: CallInput): AsyncIterable<StreamEvent> {
  const target = await resolveFor(input);
  if (!target) {
    await logUsage({
      userId: input.userId,
      feature: input.feature,
      model: "none",
      tokensIn: 0,
      tokensOut: 0,
      latencyMs: 0,
      outcome: "AI_UNAVAILABLE",
    });
    throw new AiError("AI_UNAVAILABLE");
  }
  const started = performance.now();
  let tokensIn = 0;
  let tokensOut = 0;
  let outcome: Usage["outcome"] = "OK";
  try {
    for await (const event of target.provider.stream(request(input, target.model, false))) {
      if (event.type === "usage") {
        tokensIn = event.tokensIn;
        tokensOut = event.tokensOut;
      } else {
        yield event;
      }
    }
  } catch (error) {
    const aiError =
      error instanceof AiError ? error : new AiError("AI_UNAVAILABLE", { cause: error });
    // The owner pressing Stop isn't a failure.
    if (!input.signal?.aborted) {
      outcome = aiError.code;
      logger.warn("ai_call_failed", { feature: input.feature, errorCode: aiError.code });
      throw aiError;
    }
  } finally {
    await logUsage({
      userId: input.userId,
      feature: input.feature,
      model: target.model,
      tokensIn,
      tokensOut,
      latencyMs: performance.now() - started,
      outcome,
    });
  }
}
