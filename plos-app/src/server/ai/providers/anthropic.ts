import "server-only";
import { env } from "@/lib/env";
/**
 * Anthropic (Claude) provider — talks to /v1/messages REST endpoint.
 *
 * ADL #34 (2026-06-19): reinstated for hosted environments after the
 * brief Ollama-only window of ADL #32.
 *
 * Streaming uses Anthropic's SSE format with named events
 * (`content_block_delta`, `message_stop`, etc.). We parse the `data:` lines
 * and yield only `text_delta` payloads.
 *
 * Env:
 *   ANTHROPIC_API_KEY   required — adapter is `available()===false` without it
 *   ANTHROPIC_MODEL     default "claude-3-5-haiku-latest"
 */
import type {
  AiCompletionRequest,
  AiCompletionResponse,
  AiProvider,
  AiStreamChunk,
} from "./legacy-types";

const DEFAULT_MODEL = env.ANTHROPIC_MODEL || "claude-3-5-haiku-latest";
const ANTHROPIC_VERSION = "2023-06-01";
const BASE_URL = "https://api.anthropic.com/v1";

interface AnthropicNonStreamResponse {
  content?: Array<{ type: string; text?: string }>;
  stop_reason?: string;
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
  };
}

interface AnthropicStreamEvent {
  type: string;
  delta?: {
    type?: string;
    text?: string;
    stop_reason?: string;
  };
}

function toAnthropicMessages(req: AiCompletionRequest) {
  // Anthropic requires alternating user/assistant; system is separate.
  const out: Array<{ role: "user" | "assistant"; content: string }> = [];
  for (const m of req.messages) {
    if (m.role === "system") continue;
    out.push({ role: m.role === "assistant" ? "assistant" : "user", content: m.content });
  }
  return out;
}

function getSystemPrompt(req: AiCompletionRequest): string | undefined {
  const parts: string[] = [];
  if (req.system) parts.push(req.system);
  for (const m of req.messages) if (m.role === "system") parts.push(m.content);
  if (parts.length === 0) return undefined;
  return parts.join("\n\n");
}

async function postMessages(
  body: Record<string, unknown>,
  apiKey: string,
  signal?: AbortSignal,
): Promise<Response> {
  const url = `${BASE_URL}/messages`;
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": ANTHROPIC_VERSION,
      },
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    if (err instanceof Error && err.name === "AbortError") throw err;
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`Anthropic network error: ${msg}`);
  }
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Anthropic HTTP ${res.status}: ${text || res.statusText}`);
  }
  return res;
}

export const anthropicProvider: AiProvider = {
  id: "anthropic",

  available() {
    return Boolean(env.ANTHROPIC_API_KEY);
  },

  defaultModel() {
    return env.ANTHROPIC_MODEL || DEFAULT_MODEL;
  },

  async complete(req: AiCompletionRequest): Promise<AiCompletionResponse> {
    const apiKey = env.ANTHROPIC_API_KEY;
    if (!apiKey) throw new Error("ANTHROPIC_API_KEY is not set.");
    const modelName = req.model || this.defaultModel();
    const messages = toAnthropicMessages(req);
    if (messages.length === 0) {
      throw new Error("Anthropic: at least one user/assistant message is required.");
    }
    const body: Record<string, unknown> = {
      model: modelName,
      messages,
      max_tokens: req.maxOutputTokens ?? 2048,
      temperature: req.temperature ?? 0.7,
      stream: false,
    };
    const sys = getSystemPrompt(req);
    if (sys) body.system = sys;
    // Anthropic does not support a structured JSON response_format flag; we
    // rely on the caller's prompt + post-hoc parsing (same as Ollama).
    void req.jsonMode;

    const res = await postMessages(body, apiKey, req.signal);
    const json = (await res.json()) as AnthropicNonStreamResponse;
    const text = (json.content ?? [])
      .filter((c) => c.type === "text")
      .map((c) => c.text ?? "")
      .join("");
    return {
      text,
      provider: "anthropic",
      model: modelName,
      usage: {
        inputTokens: json.usage?.input_tokens,
        outputTokens: json.usage?.output_tokens,
      },
    };
  },

  async *completeStream(
    req: AiCompletionRequest & { signal?: AbortSignal },
  ): AsyncIterable<AiStreamChunk> {
    const apiKey = env.ANTHROPIC_API_KEY;
    if (!apiKey) throw new Error("ANTHROPIC_API_KEY is not set.");
    const modelName = req.model || this.defaultModel();
    const messages = toAnthropicMessages(req);
    if (messages.length === 0) {
      throw new Error("Anthropic: at least one user/assistant message is required.");
    }
    const body: Record<string, unknown> = {
      model: modelName,
      messages,
      max_tokens: req.maxOutputTokens ?? 2048,
      temperature: req.temperature ?? 0.7,
      stream: true,
    };
    const sys = getSystemPrompt(req);
    if (sys) body.system = sys;

    const res = await postMessages(body, apiKey, req.signal);
    if (!res.body) throw new Error("Anthropic streaming response had no body.");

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
          let event: AnthropicStreamEvent;
          try {
            event = JSON.parse(payload) as AnthropicStreamEvent;
          } catch {
            continue;
          }
          if (event.type === "content_block_delta" && event.delta?.type === "text_delta") {
            const delta = event.delta.text ?? "";
            if (delta) yield { delta };
          } else if (event.type === "message_delta" && event.delta?.stop_reason) {
            yield { delta: "", finishReason: event.delta.stop_reason };
          } else if (event.type === "message_stop") {
            return;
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
