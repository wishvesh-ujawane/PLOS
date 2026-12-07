import { env } from "@/lib/env";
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

/**
 * Convert a provider's raw error into a short, user-friendly string.
 * Raw HTTP bodies (often hundreds of lines of JSON) are NOT included — they
 * stay in `console.warn` for server-side diagnostics. The UI gets one clean
 * sentence per failing provider.
 */
function humanizeProviderError(providerId: AiProviderId, err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  const label =
    providerId === "ollama"
      ? "Ollama"
      : providerId === "gemini"
        ? "Gemini"
        : providerId === "openai"
          ? "OpenAI"
          : providerId === "anthropic"
            ? "Anthropic"
            : providerId === "groq"
              ? "Groq"
              : providerId;

  // Network / daemon-down
  if (/unreachable|fetch failed|ECONNREFUSED|ENOTFOUND|network error/i.test(raw)) {
    return providerId === "ollama"
      ? `${label}: local model not running`
      : `${label}: network error reaching the service`;
  }

  // Missing key / not configured
  if (/API_KEY is not set|not configured|missing/i.test(raw)) {
    return `${label}: not configured (missing API key)`;
  }

  // HTTP status — extract "HTTP NNN" and classify
  const httpMatch = raw.match(/HTTP\s+(\d{3})/i);
  if (httpMatch) {
    const status = Number(httpMatch[1]);
    if (status === 429) {
      // Differentiate "out of credits" vs plain rate-limit when possible.
      if (/insufficient_quota|no remaining|billing/i.test(raw)) {
        return `${label}: quota exceeded (no remaining credits — check billing)`;
      }
      if (/free_tier|free tier|RESOURCE_EXHAUSTED/i.test(raw)) {
        return `${label}: free-tier quota exceeded (rate limit / daily cap hit)`;
      }
      return `${label}: rate limit / quota exceeded`;
    }
    if (status === 401 || status === 403) {
      return `${label}: authentication failed (invalid API key)`;
    }
    if (status === 404) {
      return `${label}: model or endpoint not found`;
    }
    if (status >= 500) {
      return `${label}: service temporarily unavailable (HTTP ${status})`;
    }
    if (status === 400) {
      return `${label}: bad request (invalid prompt or parameters)`;
    }
    return `${label}: request failed (HTTP ${status})`;
  }

  // Validation errors from our own adapter code
  if (/at least one user\/assistant message/i.test(raw)) {
    return `${label}: empty prompt`;
  }

  // Generic fallback — keep it to one short line.
  const trimmed = raw.split(/\r?\n/)[0].slice(0, 120);
  return `${label}: ${trimmed}`;
}

function resolveChain(userPreference?: AiProviderId | null): AiProvider[] {
  const primary = (env.DEFAULT_AI_PROVIDER || "ollama") as AiProviderId;
  const explicit = (env.AI_FALLBACK_CHAIN || "")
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

  const summary = errors.map((e) => humanizeProviderError(e.provider, e.error)).join(" · ");
  throw new AiUnavailableError(`AI is currently unavailable — ${summary}`);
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
  const chain = resolveChain(userPreference).filter((p) => typeof p.completeStream === "function");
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
        (err instanceof Error && err.name === "AbortError") || req.signal?.aborted === true;
      if (isAbort) throw err;

      console.warn(
        `[ai] streaming provider ${provider.id} failed (yieldedAny=${yieldedAny}):`,
        err,
      );
      errors.push({ provider: provider.id, error: err });
      // Frankenstein guard: never silently switch providers mid-stream.
      if (yieldedAny) {
        throw new AiUnavailableError(
          `${humanizeProviderError(provider.id, err)} (failed mid-reply)`,
        );
      }
      // else: zero tokens emitted — safe to try the next provider.
    }
  }

  const summary = errors.map((e) => humanizeProviderError(e.provider, e.error)).join(" · ");
  throw new AiUnavailableError(`AI is currently unavailable — ${summary}`);
}

export { AiUnavailableError } from "./types";
export type { AiMessage, AiCompletionResponse, AiStreamChunk } from "./types";
