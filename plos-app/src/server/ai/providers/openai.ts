import "server-only";
import { env } from "@/lib/env";
/**
 * OpenAI provider — talks to the standard /v1/chat/completions REST endpoint.
 *
 * ADL #34 (2026-06-19): reinstated for hosted environments after the
 * brief Ollama-only window of ADL #32.
 *
 * Streaming uses standard OpenAI SSE format (`data: {...}\n\n` with terminal
 * `data: [DONE]`). Native fetch + ReadableStream — no SDK dependency.
 *
 * Env:
 *   OPENAI_API_KEY   required — adapter is `available()===false` without it
 *   OPENAI_MODEL     default "gpt-4o-mini"
 *   OPENAI_BASE_URL  default "https://api.openai.com/v1"  (override for proxies)
 */
import type {
  AiCompletionRequest,
  AiCompletionResponse,
  AiProvider,
  AiStreamChunk,
} from "./legacy-types";

const DEFAULT_MODEL = env.OPENAI_MODEL || "gpt-4o-mini";

function getBaseUrl(): string {
  return (env.OPENAI_BASE_URL || "https://api.openai.com/v1").replace(/\/+$/, "");
}

function toOpenAiMessages(req: AiCompletionRequest) {
  const out: Array<{ role: string; content: string }> = [];
  if (req.system) out.push({ role: "system", content: req.system });
  for (const m of req.messages) out.push({ role: m.role, content: m.content });
  return out;
}

interface OpenAiNonStreamResponse {
  choices?: Array<{
    message?: { content?: string };
    finish_reason?: string;
  }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
  };
}

interface OpenAiStreamChunkJson {
  choices?: Array<{
    delta?: { content?: string };
    finish_reason?: string | null;
  }>;
}

async function postChat(
  body: Record<string, unknown>,
  apiKey: string,
  signal?: AbortSignal,
): Promise<Response> {
  const url = `${getBaseUrl()}/chat/completions`;
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    if (err instanceof Error && err.name === "AbortError") throw err;
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`OpenAI network error: ${msg}`);
  }
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`OpenAI HTTP ${res.status}: ${text || res.statusText}`);
  }
  return res;
}

export const openaiProvider: AiProvider = {
  id: "openai",

  available() {
    return Boolean(env.OPENAI_API_KEY);
  },

  defaultModel() {
    return env.OPENAI_MODEL || DEFAULT_MODEL;
  },

  async complete(req: AiCompletionRequest): Promise<AiCompletionResponse> {
    const apiKey = env.OPENAI_API_KEY;
    if (!apiKey) throw new Error("OPENAI_API_KEY is not set.");
    const modelName = req.model || this.defaultModel();
    const messages = toOpenAiMessages(req);
    if (messages.filter((m) => m.role !== "system").length === 0) {
      throw new Error("OpenAI: at least one user/assistant message is required.");
    }
    const body: Record<string, unknown> = {
      model: modelName,
      messages,
      stream: false,
      temperature: req.temperature ?? 0.7,
      max_tokens: req.maxOutputTokens ?? 2048,
    };
    if (req.jsonMode) body.response_format = { type: "json_object" };

    const res = await postChat(body, apiKey, req.signal);
    const json = (await res.json()) as OpenAiNonStreamResponse;
    const text = json.choices?.[0]?.message?.content ?? "";
    return {
      text,
      provider: "openai",
      model: modelName,
      usage: {
        inputTokens: json.usage?.prompt_tokens,
        outputTokens: json.usage?.completion_tokens,
      },
    };
  },

  async *completeStream(
    req: AiCompletionRequest & { signal?: AbortSignal },
  ): AsyncIterable<AiStreamChunk> {
    const apiKey = env.OPENAI_API_KEY;
    if (!apiKey) throw new Error("OPENAI_API_KEY is not set.");
    const modelName = req.model || this.defaultModel();
    const messages = toOpenAiMessages(req);
    if (messages.filter((m) => m.role !== "system").length === 0) {
      throw new Error("OpenAI: at least one user/assistant message is required.");
    }
    const body: Record<string, unknown> = {
      model: modelName,
      messages,
      stream: true,
      temperature: req.temperature ?? 0.7,
      max_tokens: req.maxOutputTokens ?? 2048,
    };
    // jsonMode intentionally NOT enabled for streaming — partial JSON is unparseable.

    const res = await postChat(body, apiKey, req.signal);
    if (!res.body) throw new Error("OpenAI streaming response had no body.");

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    try {
      while (true) {
        if (req.signal?.aborted) return;
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let nl: number;
        while ((nl = buffer.indexOf("\n")) !== -1) {
          const line = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 1);
          if (!line.startsWith("data:")) continue;
          const payload = line.slice(5).trim();
          if (!payload) continue;
          if (payload === "[DONE]") {
            yield { delta: "", finishReason: "stop" };
            return;
          }
          let parsed: OpenAiStreamChunkJson;
          try {
            parsed = JSON.parse(payload) as OpenAiStreamChunkJson;
          } catch {
            continue;
          }
          const delta = parsed.choices?.[0]?.delta?.content ?? "";
          const finish = parsed.choices?.[0]?.finish_reason ?? undefined;
          if (delta) {
            yield finish ? { delta, finishReason: finish } : { delta };
          } else if (finish) {
            yield { delta: "", finishReason: finish };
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
