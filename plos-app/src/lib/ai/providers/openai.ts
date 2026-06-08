/**
 * OpenAI provider. Implements the same surface as Gemini:
 *   - complete()       — single-shot, honours jsonMode via response_format
 *   - completeStream() — token stream via the Chat Completions API
 *
 * Model defaults to `gpt-4o-mini` (cheap, fast, supports streaming + JSON mode).
 * Override per-call via `req.model` or globally via `OPENAI_MODEL` env.
 *
 * The client is constructed lazily so a missing API key never throws at import.
 */
import OpenAI from "openai";
import type {
  AiCompletionRequest,
  AiCompletionResponse,
  AiMessage,
  AiProvider,
  AiStreamChunk,
} from "../types";

const DEFAULT_MODEL = process.env.OPENAI_MODEL || "gpt-4o-mini";

let clientCache: OpenAI | null = null;

function getClient(): OpenAI | null {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return null;
  if (!clientCache) clientCache = new OpenAI({ apiKey: key });
  return clientCache;
}

/**
 * Convert PLOS AiMessages to OpenAI chat messages. We prepend the system prompt
 * (passed separately on the request) as a `system` role message when present.
 */
function toOpenAIMessages(
  req: AiCompletionRequest,
): OpenAI.Chat.Completions.ChatCompletionMessageParam[] {
  const out: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [];
  if (req.system) out.push({ role: "system", content: req.system });
  for (const m of req.messages) {
    // OpenAI also has a "system" role — if the caller passed system messages
    // inline (in addition to req.system) we forward them as-is.
    out.push({ role: m.role, content: m.content } as OpenAI.Chat.Completions.ChatCompletionMessageParam);
  }
  return out;
}

export const openaiProvider: AiProvider = {
  id: "openai",

  available() {
    return Boolean(process.env.OPENAI_API_KEY);
  },

  defaultModel() {
    return process.env.OPENAI_MODEL || DEFAULT_MODEL;
  },

  async complete(req: AiCompletionRequest): Promise<AiCompletionResponse> {
    const client = getClient();
    if (!client) {
      throw new Error("OpenAI provider is not configured (missing OPENAI_API_KEY).");
    }

    const modelName = req.model || this.defaultModel();
    const messages = toOpenAIMessages(req);

    if (messages.filter((m) => m.role !== "system").length === 0) {
      throw new Error("OpenAI: at least one user/assistant message is required.");
    }

    const completion = await client.chat.completions.create({
      model: modelName,
      messages,
      temperature: req.temperature ?? 0.7,
      max_tokens: req.maxOutputTokens ?? 2048,
      response_format: req.jsonMode ? { type: "json_object" } : undefined,
      stream: false,
    });

    const text = completion.choices[0]?.message?.content ?? "";

    return {
      text,
      provider: "openai",
      model: modelName,
      usage: {
        inputTokens: completion.usage?.prompt_tokens,
        outputTokens: completion.usage?.completion_tokens,
      },
    };
  },

  async *completeStream(
    req: AiCompletionRequest & { signal?: AbortSignal },
  ): AsyncIterable<AiStreamChunk> {
    const client = getClient();
    if (!client) {
      throw new Error("OpenAI provider is not configured (missing OPENAI_API_KEY).");
    }

    const modelName = req.model || this.defaultModel();
    const messages = toOpenAIMessages(req);

    if (messages.filter((m: AiMessage | OpenAI.Chat.Completions.ChatCompletionMessageParam) => m.role !== "system").length === 0) {
      throw new Error("OpenAI: at least one user/assistant message is required.");
    }

    const stream = await client.chat.completions.create(
      {
        model: modelName,
        messages,
        temperature: req.temperature ?? 0.7,
        max_tokens: req.maxOutputTokens ?? 2048,
        // jsonMode is intentionally NOT enabled for streaming — JSON mode and
        // streaming are difficult to reconcile (partial JSON is unparseable).
        // Callers that need JSON output should use complete() instead.
        stream: true,
      },
      { signal: req.signal },
    );

    for await (const chunk of stream) {
      if (req.signal?.aborted) return;
      const delta = chunk.choices[0]?.delta?.content;
      if (delta) {
        const finish = chunk.choices[0]?.finish_reason ?? undefined;
        yield finish ? { delta, finishReason: finish } : { delta };
      }
    }
  },
};
