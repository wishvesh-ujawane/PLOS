import "server-only";
import { anthropicProvider } from "./anthropic";
import { geminiProvider } from "./gemini";
import type { AiCompletionRequest, AiProvider as LegacyProvider } from "./legacy-types";
import { ollamaProvider } from "./ollama";
import { openaiProvider } from "./openai";
import { AiError, type AiProvider, type ProviderRequest, type ProviderStreamEvent } from "../types";

/**
 * The v1 adapters (OpenAI, Anthropic, Gemini, Ollama) kept behind the gateway's
 * provider interface but switched off (PRD D5, ARCHITECTURE §9.1): they have no
 * tool calling, and `AI_PROVIDER` only accepts `portkey` or `fake`.
 */
function toLegacyRequest(req: ProviderRequest): AiCompletionRequest {
  const system = req.messages.flatMap((m) => (m.role === "system" ? [m.content] : [])).join("\n\n");
  return {
    ...(system ? { system } : {}),
    messages: req.messages.flatMap((m) =>
      m.role === "user" || m.role === "assistant" ? [{ role: m.role, content: m.content }] : [],
    ),
    jsonMode: req.json,
    model: req.model,
    maxOutputTokens: req.maxOutputTokens,
    ...(req.signal ? { signal: req.signal } : {}),
  };
}

export function wrapLegacy(legacy: LegacyProvider): AiProvider {
  return {
    id: legacy.id,
    async complete(req) {
      try {
        const res = await legacy.complete(toLegacyRequest(req));
        return {
          content: res.text,
          toolCalls: [],
          tokensIn: res.usage?.inputTokens ?? 0,
          tokensOut: res.usage?.outputTokens ?? 0,
        };
      } catch (error) {
        throw new AiError("AI_UNAVAILABLE", { cause: error });
      }
    },
    async *stream(req): AsyncIterable<ProviderStreamEvent> {
      if (!legacy.completeStream) throw new AiError("AI_UNAVAILABLE");
      try {
        for await (const chunk of legacy.completeStream(toLegacyRequest(req))) {
          if (chunk.delta) yield { type: "text", text: chunk.delta };
        }
      } catch (error) {
        throw new AiError("AI_UNAVAILABLE", { cause: error });
      }
    },
  };
}

/** Kept adapters by id (not selectable: AI_PROVIDER is portkey or ake). */
export const LEGACY_PROVIDERS = {
  openai: openaiProvider,
  anthropic: anthropicProvider,
  gemini: geminiProvider,
  ollama: ollamaProvider,
} as const;
