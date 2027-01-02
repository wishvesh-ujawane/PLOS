import "server-only";
import OpenAI, { APIConnectionTimeoutError, APIUserAbortError, type ClientOptions } from "openai";
import type {
  ChatCompletionMessageParam,
  ChatCompletionTool,
} from "openai/resources/chat/completions";
import {
  AiError,
  type AiMessage,
  type AiProvider,
  type AiToolCall,
  type AiToolSpec,
  type ProviderRequest,
  type ProviderResult,
  type ProviderStreamEvent,
} from "../types";

/**
 * Perficient Portkey through the OpenAI-compatible client (ARCHITECTURE §9.1,
 * API §10.1; same pattern as InterviewPrep). Portkey owns retries and
 * fallbacks, so the SDK never retries. `x-portkey-debug: false` is Portkey's
 * do-not-track switch: it keeps tokens, cost and latency, not the content.
 * Metadata carries the feature name only, never personal data.
 */
export function createPortkeyProvider(options: {
  apiKey: string;
  baseURL: string;
  configId?: string | undefined;
  /** Tests only: replaces the network. */
  fetch?: ClientOptions["fetch"];
}): AiProvider {
  const client = new OpenAI({
    apiKey: options.apiKey,
    baseURL: options.baseURL,
    maxRetries: 0,
    ...(options.fetch ? { fetch: options.fetch } : {}),
  });

  function requestOptions(req: ProviderRequest) {
    const headers: Record<string, string> = {
      "x-portkey-api-key": options.apiKey,
      "x-portkey-debug": "false",
      "x-portkey-trace-id": req.traceId,
      "x-portkey-metadata": JSON.stringify({ feature: req.feature }),
    };
    if (options.configId) headers["x-portkey-config"] = options.configId;
    return { headers, timeout: req.timeoutMs, ...(req.signal ? { signal: req.signal } : {}) };
  }

  function body(req: ProviderRequest) {
    return {
      model: req.model,
      messages: req.messages.map(toOpenAiMessage),
      max_tokens: req.maxOutputTokens,
      ...(req.json ? { response_format: { type: "json_object" as const } } : {}),
      ...(req.tools?.length ? { tools: req.tools.map(toOpenAiTool) } : {}),
    };
  }

  return {
    id: "portkey",
    async complete(req: ProviderRequest): Promise<ProviderResult> {
      try {
        const completion = await client.chat.completions.create(body(req), requestOptions(req));
        const message = completion.choices[0]?.message;
        return {
          content: message?.content ?? "",
          toolCalls: (message?.tool_calls ?? []).flatMap((call) =>
            call.type === "function"
              ? [{ id: call.id, name: call.function.name, arguments: call.function.arguments }]
              : [],
          ),
          tokensIn: completion.usage?.prompt_tokens ?? 0,
          tokensOut: completion.usage?.completion_tokens ?? 0,
        };
      } catch (error) {
        throw toAiError(error);
      }
    },
    async *stream(req: ProviderRequest): AsyncIterable<ProviderStreamEvent> {
      try {
        const stream = await client.chat.completions.create(
          { ...body(req), stream: true, stream_options: { include_usage: true } },
          requestOptions(req),
        );
        const calls = new Map<number, AiToolCall>();
        for await (const chunk of stream) {
          const delta = chunk.choices[0]?.delta;
          if (delta?.content) yield { type: "text", text: delta.content };
          // Tool calls arrive in pieces, keyed by index; arguments are concatenated.
          for (const part of delta?.tool_calls ?? []) {
            const call = calls.get(part.index) ?? { id: "", name: "", arguments: "" };
            if (part.id) call.id = part.id;
            if (part.function?.name) call.name += part.function.name;
            if (part.function?.arguments) call.arguments += part.function.arguments;
            calls.set(part.index, call);
          }
          if (chunk.usage) {
            yield {
              type: "usage",
              tokensIn: chunk.usage.prompt_tokens,
              tokensOut: chunk.usage.completion_tokens,
            };
          }
        }
        if (calls.size > 0) yield { type: "tool_calls", calls: [...calls.values()] };
      } catch (error) {
        throw toAiError(error);
      }
    },
  };
}

function toOpenAiMessage(m: AiMessage): ChatCompletionMessageParam {
  switch (m.role) {
    case "system":
      return { role: m.role, content: m.content };
    case "user":
      if (!m.picture) return { role: m.role, content: m.content };
      return {
        role: m.role,
        content: [
          { type: "text", text: m.content },
          {
            type: "image_url",
            // The bytes themselves, never a link to the owner's file.
            image_url: {
              url: `data:${m.picture.mediaType};base64,${m.picture.base64}`,
              detail: "high",
            },
          },
        ],
      };
    case "assistant":
      return {
        role: "assistant",
        content: m.content,
        ...(m.toolCalls?.length
          ? {
              tool_calls: m.toolCalls.map((c) => ({
                id: c.id,
                type: "function" as const,
                function: { name: c.name, arguments: c.arguments },
              })),
            }
          : {}),
      };
    case "tool":
      return { role: "tool", content: m.content, tool_call_id: m.toolCallId };
    default: {
      const exhaustive: never = m;
      return exhaustive;
    }
  }
}

function toOpenAiTool(t: AiToolSpec): ChatCompletionTool {
  return {
    type: "function",
    function: { name: t.name, description: t.description, parameters: t.parameters },
  };
}

/** Timeout → AI_TIMEOUT; anything else after Portkey's own retries → AI_UNAVAILABLE. */
function toAiError(error: unknown): AiError {
  if (error instanceof AiError) return error;
  if (error instanceof APIConnectionTimeoutError || error instanceof APIUserAbortError) {
    return new AiError("AI_TIMEOUT", { cause: error });
  }
  return new AiError("AI_UNAVAILABLE", { cause: error });
}
