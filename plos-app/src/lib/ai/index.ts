/**
 * AI provider chain. Tries providers in order, falling back on failure.
 *
 * ADL #21 (2026-06-14): Ollama is the default provider.
 * ADL #29 (2026-06-15): Gemini + OpenAI removed entirely. Ollama is the
 * only shipped provider today; `anthropic` and `groq` remain reserved
 * registry slots for future local-friendly adapters but are not wired.
 *
 *   DEFAULT_AI_PROVIDER  primary  (default: "ollama")
 *   AI_FALLBACK_CHAIN    comma-separated (e.g. "anthropic,groq" once wired)
 *
 * Errors from individual providers are collected and re-thrown as a
 * single `AiUnavailableError` if every provider fails.
 */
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
  anthropic: null, // Phase 2.x
  groq: null, // Phase 2.x
};

function resolveChain(): AiProvider[] {
  const primary = (process.env.DEFAULT_AI_PROVIDER || "ollama") as AiProviderId;
  const explicit = (process.env.AI_FALLBACK_CHAIN || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean) as AiProviderId[];

  // Implicit fallback: any provider that is `available()` but wasn't named
  // in DEFAULT_AI_PROVIDER or AI_FALLBACK_CHAIN gets appended to the chain
  // automatically. Today only `ollama` is wired, so this list is effectively
  // just Ollama — but the mechanism is preserved for when future local
  // adapters (anthropic, groq, …) come online. Duplicates against `primary`
  // / `explicit` are removed by the `seen` Set below.
  const implicitOrder: AiProviderId[] = ["anthropic", "groq", "ollama"];
  const implicit = implicitOrder.filter((id) => {
    const p = registry[id];
    return p != null && p.available();
  });

  const order = [primary, ...explicit, ...implicit];
  const seen = new Set<string>();
  return order
    .filter((id) => {
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    })
    .map((id) => {
      const p = registry[id];
      // Unknown provider id (e.g. stale "gemini"/"openai" left in .env.local
      // after ADL #29). Warn once per resolve so the user sees why their
      // configured provider was silently dropped, then skip it.
      if (p === undefined) {
        console.warn(
          `[ai] unknown provider id "${id}" — ignored. Valid ids: ollama, anthropic, groq. (ADL #29 removed gemini/openai)`,
        );
        return null;
      }
      return p;
    })
    .filter((p): p is AiProvider => p != null && p.available());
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
      "No AI provider with streaming support is configured. Start Ollama on the home PC (`ollama serve`) and confirm OLLAMA_BASE_URL in .env.local.",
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
      // Client aborted (navigation, Stop, HMR). Re-throw verbatim so the
      // route can detect and skip the "providers failed" persistence path.
      const isAbort =
        (err instanceof Error && err.name === "AbortError") ||
        req.signal?.aborted === true;
      if (isAbort) throw err;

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
