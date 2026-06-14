/**
 * AI provider chain. Tries providers in order, falling back on failure.
 *
 * ADL #21 (2026-06-14): default provider is now Ollama (local). Cloud
 * providers (Gemini, OpenAI) are kept in the registry as an optional
 * safety net — they activate automatically if the corresponding API key
 * is present in env. Set DEFAULT_AI_PROVIDER to override the primary.
 *
 *   DEFAULT_AI_PROVIDER  primary  (default: "ollama")
 *   AI_FALLBACK_CHAIN    comma-separated, e.g. "gemini,openai"
 *
 * Errors from individual providers are collected and re-thrown as a
 * single `AiUnavailableError` if every provider fails.
 */
import { geminiProvider } from "./providers/gemini";
import { openaiProvider } from "./providers/openai";
import { ollamaProvider } from "./providers/ollama";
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
  ollama: ollamaProvider,
  gemini: geminiProvider,
  openai: openaiProvider,
  anthropic: null, // Phase 2.x
  groq: null, // Phase 2.x
};

function resolveChain(): AiProvider[] {
  const primary = (process.env.DEFAULT_AI_PROVIDER || "ollama") as AiProviderId;
  const explicit = (process.env.AI_FALLBACK_CHAIN || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean) as AiProviderId[];

  // Implicit fallback: any provider that is `available()` but wasn't named in
  // DEFAULT_AI_PROVIDER or AI_FALLBACK_CHAIN gets appended to the end of the
  // chain automatically. This means a user who sets GEMINI_API_KEY (or runs
  // `ollama serve`) without touching AI_FALLBACK_CHAIN still gets failover.
  // Order of implicit appendage: cloud providers first (typically faster +
  // higher quality when their quotas allow), then ollama as the always-on
  // local safety net. Duplicates against `primary` / `explicit` are removed
  // by the `seen` Set below.
  const implicitOrder: AiProviderId[] = ["gemini", "openai", "anthropic", "groq", "ollama"];
  const implicit = implicitOrder.filter((id) => {
    const p = registry[id];
    return p !== null && p.available();
  });

  const order = [primary, ...explicit, ...implicit];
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
 * Streaming variant. Tries each provider in order. Falls back to the next
 * provider ONLY if the current one fails before yielding any tokens — once
 * the client has seen text from provider A, we never switch to provider B
 * (that would produce a Frankenstein reply). If A fails mid-stream we
 * propagate the error so the UI can show it and the user can retry.
 */
export async function* completeStream(
  req: AiCompletionRequest & { signal?: AbortSignal },
): AsyncIterable<AiStreamChunk & { provider: AiProviderId; model: string }> {
  const chain = resolveChain().filter((p) => typeof p.completeStream === "function");
  if (chain.length === 0) {
    throw new AiUnavailableError(
      "No AI provider with streaming support is configured. Start Ollama (`ollama serve`) or set GEMINI_API_KEY / OPENAI_API_KEY in .env.local.",
    );
  }

  const errors: Array<{ provider: AiProviderId; error: unknown }> = [];

  for (const provider of chain) {
    const modelName = req.model || provider.defaultModel();
    let yieldedAny = false;
    try {
      const stream = provider.completeStream!({ ...req, model: modelName });
      for await (const chunk of stream) {
        yieldedAny = true;
        yield { ...chunk, provider: provider.id, model: modelName };
      }
      return;
    } catch (err) {
      console.warn(
        `[ai] streaming provider ${provider.id} failed (yieldedAny=${yieldedAny}):`,
        err,
      );
      errors.push({ provider: provider.id, error: err });
      // Frankenstein guard: never silently switch providers mid-stream.
      if (yieldedAny) {
        const msg = err instanceof Error ? err.message : String(err);
        throw new AiUnavailableError(
          `${provider.id} failed mid-stream after partial output: ${msg}`,
        );
      }
      // else: zero tokens emitted — safe to try the next provider.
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
