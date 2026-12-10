import "server-only";
import { env } from "@/lib/env";
/**
 * Google Gemini provider — talks to the Generative Language REST API.
 *
 * ADL #34 (2026-06-19): reinstated for hosted environments after the
 * brief Ollama-only window of ADL #32. Local dev still defaults to Ollama.
 *
 * Streaming uses Gemini's `streamGenerateContent` endpoint with SSE-style
 * `alt=sse` framing — same pattern as OpenAI/Anthropic so all three cloud
 * adapters look alike.
 *
 * Env:
 *   GEMINI_API_KEY   required — adapter is `available()===false` without it
 *   GEMINI_MODEL     default "gemini-2.0-flash"
 */
import type {
  AiCompletionRequest,
  AiCompletionResponse,
  AiProvider,
  AiStreamChunk,
} from "./legacy-types";

const DEFAULT_MODEL = env.GEMINI_MODEL || "gemini-2.0-flash";
const BASE_URL = "https://generativelanguage.googleapis.com/v1beta";

interface GeminiPart {
  text: string;
}
interface GeminiContent {
  role: "user" | "model";
  parts: GeminiPart[];
}
interface GeminiResponse {
  candidates?: Array<{
    content?: { parts?: GeminiPart[] };
    finishReason?: string;
  }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
  };
}

function toGeminiContents(req: AiCompletionRequest): {
  contents: GeminiContent[];
  systemInstruction?: { parts: GeminiPart[] };
} {
  const contents: GeminiContent[] = [];
  for (const m of req.messages) {
    if (m.role === "system") continue; // hoisted into systemInstruction below
    contents.push({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    });
  }
  // Gemini allows a top-level systemInstruction; merge req.system + any
  // system-role messages from the conversation into one block.
  const sysParts: string[] = [];
  if (req.system) sysParts.push(req.system);
  for (const m of req.messages) if (m.role === "system") sysParts.push(m.content);
  const systemInstruction = sysParts.length
    ? { parts: [{ text: sysParts.join("\n\n") }] }
    : undefined;
  return { contents, systemInstruction };
}

function buildBody(req: AiCompletionRequest, modelName: string) {
  const { contents, systemInstruction } = toGeminiContents(req);
  if (contents.length === 0) {
    throw new Error("Gemini: at least one user/assistant message is required.");
  }
  const body: Record<string, unknown> = {
    contents,
    generationConfig: {
      temperature: req.temperature ?? 0.7,
      maxOutputTokens: req.maxOutputTokens ?? 2048,
      ...(req.jsonMode ? { responseMimeType: "application/json" } : {}),
    },
  };
  if (systemInstruction) body.systemInstruction = systemInstruction;
  void modelName; // model is in the URL path, not the body
  return body;
}

async function callGemini(
  path: string,
  body: unknown,
  apiKey: string,
  signal?: AbortSignal,
): Promise<Response> {
  const url = `${BASE_URL}${path}`;
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    if (err instanceof Error && err.name === "AbortError") throw err;
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`Gemini network error: ${msg}`);
  }
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Gemini HTTP ${res.status}: ${text || res.statusText}`);
  }
  return res;
}

export const geminiProvider: AiProvider = {
  id: "gemini",

  available() {
    return Boolean(env.GEMINI_API_KEY);
  },

  defaultModel() {
    return env.GEMINI_MODEL || DEFAULT_MODEL;
  },

  async complete(req: AiCompletionRequest): Promise<AiCompletionResponse> {
    const apiKey = env.GEMINI_API_KEY;
    if (!apiKey) throw new Error("GEMINI_API_KEY is not set.");
    const modelName = req.model || this.defaultModel();
    const body = buildBody(req, modelName);
    const res = await callGemini(
      `/models/${encodeURIComponent(modelName)}:generateContent`,
      body,
      apiKey,
      req.signal,
    );
    const json = (await res.json()) as GeminiResponse;
    const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text).join("") ?? "";
    return {
      text,
      provider: "gemini",
      model: modelName,
      usage: {
        inputTokens: json.usageMetadata?.promptTokenCount,
        outputTokens: json.usageMetadata?.candidatesTokenCount,
      },
    };
  },

  async *completeStream(
    req: AiCompletionRequest & { signal?: AbortSignal },
  ): AsyncIterable<AiStreamChunk> {
    const apiKey = env.GEMINI_API_KEY;
    if (!apiKey) throw new Error("GEMINI_API_KEY is not set.");
    const modelName = req.model || this.defaultModel();
    const body = buildBody(req, modelName);
    const res = await callGemini(
      `/models/${encodeURIComponent(modelName)}:streamGenerateContent?alt=sse`,
      body,
      apiKey,
      req.signal,
    );
    if (!res.body) throw new Error("Gemini streaming response had no body.");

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
          if (!payload || payload === "[DONE]") continue;
          let parsed: GeminiResponse;
          try {
            parsed = JSON.parse(payload) as GeminiResponse;
          } catch {
            continue;
          }
          const delta = parsed.candidates?.[0]?.content?.parts?.map((p) => p.text).join("") ?? "";
          const finish = parsed.candidates?.[0]?.finishReason?.toLowerCase();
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
