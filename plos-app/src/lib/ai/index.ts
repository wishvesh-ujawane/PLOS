/**
 * AI provider chain. Tries providers in order, falling back on failure.
 * Phase 2.0 ships with Gemini only — additional providers slot in by
 * extending the `providers` array. Order is defined by env:
 *
 *   DEFAULT_AI_PROVIDER  primary  (default: "gemini")
 *   AI_FALLBACK_CHAIN    comma-separated, e.g. "openai,anthropic"
 *
 * Errors from individual providers are collected and re-thrown as a
 * single `AiUnavailableError` if every provider fails.
 */
import { geminiProvider } from "./providers/gemini";
import { openaiProvider } from "./providers/openai";
import {
  AiUnavailableError,
  type AiCompletionRequest,
  type AiCompletionResponse,
  type AiProvider,
  type AiProviderId,
  type AiStreamChunk,
} from "./types";

// Registry of every implemented provider. Add new entries here.
const registry: Record<AiProviderId, AiProvider | null> = {
  gemini: geminiProvider,
  openai: openaiProvider,
  anthropic: null, // Phase 2.x
  ollama: null, // Phase 2.x
  groq: null, // Phase 2.x
};

function resolveChain(): AiProvider[] {
  const primary = (process.env.DEFAULT_AI_PROVIDER || "gemini") as AiProviderId;
  const fallback = (process.env.AI_FALLBACK_CHAIN || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean) as AiProviderId[];

  const order = [primary, ...fallback];
  const seen = new Set<AiProviderId>();
  return order
    .filter((id) => {
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    })
    .map((id) => registry[id])
    .filter((p): p is AiProvider => p !== null && p.available());
}

/**
 * Run a completion across the configured provider chain.
 * Throws AiUnavailableError if no provider is configured or every
 * configured provider failed.
 */
export async function complete(req: AiCompletionRequest): Promise<AiCompletionResponse> {
  const chain = resolveChain();
  if (chain.length === 0) {
    throw new AiUnavailableError();
  }

  const errors: Array<{ provider: AiProviderId; error: unknown }> = [];

  for (const provider of chain) {
    try {
      return await provider.complete(req);
    } catch (err) {
      console.warn(`[ai] provider ${provider.id} failed:`, err);
      errors.push({ provider: provider.id, error: err });
    }
  }

  const summary = errors
    .map((e) => {
      const msg = e.error instanceof Error ? e.error.message : String(e.error);
      return `${e.provider}: ${msg}`;
    })
    .join(" | ");
  throw new AiUnavailableError(`All AI providers failed → ${summary}`);
}

/**
 * Streaming variant. Yields chunks from the first provider that successfully
 * STARTS streaming. We don't fall back mid-stream — once tokens have reached
 * the client, switching providers would produce a Frankenstein reply.
 */
export async function* completeStream(
  req: AiCompletionRequest & { signal?: AbortSignal },
): AsyncIterable<AiStreamChunk & { provider: AiProviderId; model: string }> {
  const chain = resolveChain().filter((p) => typeof p.completeStream === "function");
  if (chain.length === 0) {
    throw new AiUnavailableError(
      "No AI provider with streaming support is configured. Set GEMINI_API_KEY in .env.local.",
    );
  }

  const errors: Array<{ provider: AiProviderId; error: unknown }> = [];

  for (const provider of chain) {
    const modelName = req.model || provider.defaultModel();
    try {
      const stream = provider.completeStream!({ ...req, model: modelName });
      for await (const chunk of stream) {
        yield { ...chunk, provider: provider.id, model: modelName };
      }
      return;
    } catch (err) {
      console.warn(`[ai] streaming provider ${provider.id} failed:`, err);
      errors.push({ provider: provider.id, error: err });
    }
  }

  const summary = errors
    .map((e) => {
      const msg = e.error instanceof Error ? e.error.message : String(e.error);
      return `${e.provider}: ${msg}`;
    })
    .join(" | ");
  throw new AiUnavailableError(`All streaming providers failed → ${summary}`);
}

export { AiUnavailableError } from "./types";
export type { AiMessage, AiCompletionResponse, AiStreamChunk } from "./types";
