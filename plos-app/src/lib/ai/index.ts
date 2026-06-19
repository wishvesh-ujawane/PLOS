/**
 * AI provider chain. Tries providers in order, falling back on failure.
 *
 * ADL #21 (2026-06-14): Ollama is the default for local dev.
 * ADL #32 (2026-06-15): briefly Ollama-only.
 * ADL #34 (2026-06-19): cloud providers reinstated for hosted environments.
 *
 * Resolution order (per request):
 *   1. `userPreference` arg (User.aiProvider) — if it `available()`s, tried first
 *   2. `DEFAULT_AI_PROVIDER` env  (default: "ollama")
 *   3. `AI_FALLBACK_CHAIN` env    (comma-separated)
 *   4. Implicit fallback for any other registered provider that `available()`s
 *
 * Errors from individual providers are collected and re-thrown as a
 * single `AiUnavailableError` if every provider fails.
 */
import { ollamaProvider } from "./providers/ollama";
import { geminiProvider } from "./providers/gemini";
import { openaiProvider } from "./providers/openai";
import { anthropicProvider } from "./providers/anthropic";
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
  anthropic: anthropicProvider,
  groq: null, // adapter not yet wired
};

function resolveChain(userPreference?: AiProviderId | null): AiProvider[] {
  const primary = (process.env.DEFAULT_AI_PROVIDER || "ollama") as AiProviderId;
  const explicit = (process.env.AI_FALLBACK_CHAIN || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean) as AiProviderId[];

  // Implicit fallback: every registered provider whose `available()` is true,
  // except those already named above. Order favours local-first (Ollama last
  // so a missing cloud key never hides a cloud-first explicit chain).
  const implicitOrder: AiProviderId[] = ["gemini", "openai", "anthropic", "groq", "ollama"];
  const implicit = implicitOrder.filter((id) => {
    const p = registry[id];
    return p != null && p.available();
  });

  // User preference (ADL #34) is prepended *iff* its provider is configured.
  const userPick: AiProviderId[] = [];
  if (userPreference) {
    const p = registry[userPreference];
    if (p != null && p.available()) {
      userPick.push(userPreference);
    } else if (p == null) {
      console.warn(
        `[ai] user preference "${userPreference}" is not a registered provider — ignored.`,
      );
    } else {
      console.warn(
        `[ai] user preference "${userPreference}" is not available (missing API key?) — falling back to server chain.`,
      );
    }
  }

  const order = [...userPick, primary, ...explicit, ...implicit];
  const seen = new Set<string>();
  return order
    .filter((id) => {
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    })
    .map((id) => {
      const p = registry[id];
      if (p === undefined) {
        console.warn(
          `[ai] unknown provider id "${id}" — ignored. Valid ids: ${Object.keys(registry).join(", ")}.`,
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
 *
 * `userPreference` (ADL #34) — when supplied (typically `User.aiProvider`),
 * the matching provider is tried FIRST, then the env-driven chain.
 */
export async function complete(
  req: AiCompletionRequest,
  userPreference?: AiProviderId | null,
): Promise<AiCompletionResponse> {
  const chain = resolveChain(userPreference);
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
 *
 * `userPreference` (ADL #34) — when supplied, the matching provider is
 * tried FIRST, then the env-driven chain.
 */
export async function* completeStream(
  req: AiCompletionRequest & { signal?: AbortSignal },
  userPreference?: AiProviderId | null,
): AsyncIterable<AiStreamChunk & { provider: AiProviderId; model: string }> {
  const chain = resolveChain(userPreference).filter(
    (p) => typeof p.completeStream === "function",
  );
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
