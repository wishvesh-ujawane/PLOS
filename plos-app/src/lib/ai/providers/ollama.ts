/**
 * Ollama provider — talks to a local Ollama daemon (default
 * http://localhost:11434). Lightweight: uses native fetch, no SDK.
 *
 * Streaming uses Ollama's NDJSON response format.
 * JSON mode uses Ollama's `format: "json"` request flag.
 *
 * Tuning (chat-audit 2026-06-15):
 *   - `keep_alive` (top-level): how long Ollama keeps the model resident in
 *     RAM/VRAM after the call. Default Ollama behaviour is 5 minutes; PLOS
 *     bumps to 30 minutes so the second chat turn after a coffee break
 *     doesn't pay a 10-30s cold reload tax. Override via OLLAMA_KEEP_ALIVE
 *     (any Ollama-accepted value: "30m", "2h", "-1" = forever, "0" = unload).
 *   - `options.num_ctx`: Ollama's default context window is 2048 tokens,
 *     which silently truncates the personal-context block + 16 history
 *     turns. We force 4096 so the full prompt fits. Override via
 *     OLLAMA_NUM_CTX.
 *
 * Env:
 *   OLLAMA_BASE_URL    default "http://localhost:11434"
 *   OLLAMA_MODEL       default "llama3.1:8b"
 *   OLLAMA_KEEP_ALIVE  default "30m"
 *   OLLAMA_NUM_CTX     default 4096
 */
import type {
  AiCompletionRequest,
  AiCompletionResponse,
  AiProvider,
  AiStreamChunk,
} from "../types";

const DEFAULT_MODEL = process.env.OLLAMA_MODEL || "llama3.1:8b";
const DEFAULT_KEEP_ALIVE = process.env.OLLAMA_KEEP_ALIVE || "30m";
const DEFAULT_NUM_CTX = Number(process.env.OLLAMA_NUM_CTX) || 4096;

function getBaseUrl(): string {
  const raw = process.env.OLLAMA_BASE_URL || "http://localhost:11434";
  return raw.replace(/\/+$/, "");
}

function toOllamaMessages(req: AiCompletionRequest) {
  const out: Array<{ role: string; content: string }> = [];
  if (req.system) out.push({ role: "system", content: req.system });
  for (const m of req.messages) out.push({ role: m.role, content: m.content });
  return out;
}

interface OllamaChatResponse {
  message?: { role: string; content: string };
  done?: boolean;
  prompt_eval_count?: number;
  eval_count?: number;
  done_reason?: string;
}

async function postChat(
  body: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<Response> {
  const url = `${getBaseUrl()}/api/chat`;
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    // Re-throw abort errors verbatim so callers can detect and skip the
    // "providers failed" persistence path — an aborted stream is normal
    // (client navigated, pressed Stop, HMR reloaded) and not a provider issue.
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    if (err instanceof Error && err.name === "AbortError") throw err;
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(
      `Ollama unreachable at ${url}. Is the daemon running? Try \`ollama serve\`. (${msg})`,
    );
  }
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Ollama HTTP ${res.status}: ${text || res.statusText}`);
  }
  return res;
}

export const ollamaProvider: AiProvider = {
  id: "ollama",

  available() {
    // ADL #34 guardrail: Ollama must NOT appear in the hosted (Vercel) chain.
    // The Vercel runtime cannot reach a home-PC daemon, so leaving Ollama in
    // the chain there just produces a confusing "Ollama unreachable" tail on
    // every failure. On Vercel, only consider Ollama available when an
    // explicit OLLAMA_BASE_URL points at a publicly-reachable daemon (which
    // is never set on Vercel today and is intentionally forbidden by the
    // Master Orchestrator guardrails).
    if (process.env.VERCEL) {
      return Boolean(process.env.OLLAMA_BASE_URL);
    }
    // Local dev: Ollama defaults to localhost and needs no API key — treat
    // as always available and surface unreachability at call time.
    return true;
  },

  defaultModel() {
    return process.env.OLLAMA_MODEL || DEFAULT_MODEL;
  },

  async complete(req: AiCompletionRequest): Promise<AiCompletionResponse> {
    const modelName = req.model || this.defaultModel();
    const messages = toOllamaMessages(req);

    if (messages.filter((m) => m.role !== "system").length === 0) {
      throw new Error("Ollama: at least one user/assistant message is required.");
    }

    const body: Record<string, unknown> = {
      model: modelName,
      messages,
      stream: false,
      keep_alive: DEFAULT_KEEP_ALIVE,
      options: {
        temperature: req.temperature ?? 0.7,
        num_predict: req.maxOutputTokens ?? 2048,
        num_ctx: DEFAULT_NUM_CTX,
      },
    };
    if (req.jsonMode) body.format = "json";

    const res = await postChat(body, req.signal);
    const json = (await res.json()) as OllamaChatResponse;
    const text = json.message?.content ?? "";

    return {
      text,
      provider: "ollama",
      model: modelName,
      usage: {
        inputTokens: json.prompt_eval_count,
        outputTokens: json.eval_count,
      },
    };
  },

  async *completeStream(
    req: AiCompletionRequest & { signal?: AbortSignal },
  ): AsyncIterable<AiStreamChunk> {
    const modelName = req.model || this.defaultModel();
    const messages = toOllamaMessages(req);

    if (messages.filter((m) => m.role !== "system").length === 0) {
      throw new Error("Ollama: at least one user/assistant message is required.");
    }

    const body: Record<string, unknown> = {
      model: modelName,
      messages,
      stream: true,
      keep_alive: DEFAULT_KEEP_ALIVE,
      options: {
        temperature: req.temperature ?? 0.7,
        num_predict: req.maxOutputTokens ?? 2048,
        num_ctx: DEFAULT_NUM_CTX,
      },
    };
    // jsonMode is intentionally NOT enabled for streaming — same rationale as
    // OpenAI/Gemini: partial JSON chunks are unparseable. Callers needing JSON
    // should use complete() instead.

    const res = await postChat(body, req.signal);
    if (!res.body) {
      throw new Error("Ollama streaming response had no body.");
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    try {
      while (true) {
        if (req.signal?.aborted) return;
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        // Ollama emits one JSON object per line.
        let nl: number;
        while ((nl = buffer.indexOf("\n")) !== -1) {
          const line = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 1);
          if (!line) continue;
          let parsed: OllamaChatResponse;
          try {
            parsed = JSON.parse(line) as OllamaChatResponse;
          } catch {
            continue;
          }
          const delta = parsed.message?.content;
          if (delta) {
            const finish = parsed.done ? parsed.done_reason || "stop" : undefined;
            yield finish ? { delta, finishReason: finish } : { delta };
          } else if (parsed.done) {
            yield { delta: "", finishReason: parsed.done_reason || "stop" };
          }
        }
      }
    } finally {
      try {
        await reader.cancel();
      } catch {
        /* noop */
      }
    }
  },
};
