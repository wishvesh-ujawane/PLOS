/**
 * Gemini provider. Single source of truth for talking to Google's
 * Generative AI API. Lazily constructed so the absence of a key
 * does not throw at import time.
 */
import { GoogleGenerativeAI, type GenerativeModel } from "@google/generative-ai";
import type {
  AiCompletionRequest,
  AiCompletionResponse,
  AiProvider,
  AiStreamChunk,
} from "../types";

const DEFAULT_MODEL = process.env.DEFAULT_AI_MODEL || "gemini-1.5-flash";

let clientCache: GoogleGenerativeAI | null = null;

function getClient(): GoogleGenerativeAI | null {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  if (!clientCache) clientCache = new GoogleGenerativeAI(key);
  return clientCache;
}

function getModel(modelName: string, system?: string, jsonMode?: boolean): GenerativeModel | null {
  const client = getClient();
  if (!client) return null;
  return client.getGenerativeModel({
    model: modelName,
    systemInstruction: system,
    generationConfig: jsonMode ? { responseMimeType: "application/json" } : undefined,
  });
}

export const geminiProvider: AiProvider = {
  id: "gemini",

  available() {
    return Boolean(process.env.GEMINI_API_KEY);
  },

  defaultModel() {
    return process.env.GEMINI_MODEL || process.env.DEFAULT_AI_MODEL || DEFAULT_MODEL;
  },

  async complete(req: AiCompletionRequest): Promise<AiCompletionResponse> {
    const modelName = req.model || DEFAULT_MODEL;
    const model = getModel(modelName, req.system, req.jsonMode);
    if (!model) {
      throw new Error("Gemini provider is not configured (missing GEMINI_API_KEY).");
    }

    // Gemini API takes a flat array of {role,parts} entries. We map:
    //   system → already passed as systemInstruction (do not include here)
    //   assistant → "model"
    //   user → "user"
    const history = req.messages
      .filter((m) => m.role !== "system")
      .map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      }));

    if (history.length === 0) {
      throw new Error("Gemini: at least one user message is required.");
    }

    // Latest user message goes via sendMessage so we can use chat history.
    const last = history[history.length - 1];
    const priorHistory = history.slice(0, -1);

    const chat = model.startChat({
      history: priorHistory,
      generationConfig: {
        temperature: req.temperature ?? 0.7,
        maxOutputTokens: req.maxOutputTokens ?? 2048,
      },
    });

    const result = await chat.sendMessage(last.parts[0].text);
    const text = result.response.text();
    const usageMeta = result.response.usageMetadata;

    return {
      text,
      provider: "gemini",
      model: modelName,
      usage: {
        inputTokens: usageMeta?.promptTokenCount,
        outputTokens: usageMeta?.candidatesTokenCount,
      },
    };
  },

  async *completeStream(
    req: AiCompletionRequest & { signal?: AbortSignal },
  ): AsyncIterable<AiStreamChunk> {
    const modelName = req.model || DEFAULT_MODEL;
    const model = getModel(modelName, req.system, req.jsonMode);
    if (!model) {
      throw new Error("Gemini provider is not configured (missing GEMINI_API_KEY).");
    }

    const history = req.messages
      .filter((m) => m.role !== "system")
      .map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      }));

    if (history.length === 0) {
      throw new Error("Gemini: at least one user message is required.");
    }

    const last = history[history.length - 1];
    const priorHistory = history.slice(0, -1);

    const chat = model.startChat({
      history: priorHistory,
      generationConfig: {
        temperature: req.temperature ?? 0.7,
        maxOutputTokens: req.maxOutputTokens ?? 2048,
      },
    });

    const stream = await chat.sendMessageStream(last.parts[0].text);

    for await (const chunk of stream.stream) {
      if (req.signal?.aborted) {
        // Best-effort abort — Gemini SDK doesn't yet support cancel mid-stream,
        // but stopping iteration prevents further deltas reaching the client.
        return;
      }
      const delta = chunk.text();
      if (delta) yield { delta };
    }
  },
};
