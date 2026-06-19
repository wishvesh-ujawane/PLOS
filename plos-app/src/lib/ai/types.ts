/**
 * PLOS AI — public types shared by providers, persona engine,
 * and the chat API route. Keep this file dependency-free so any
 * provider implementation can import it without circularity.
 */

export type AiRole = "system" | "user" | "assistant";

export interface AiMessage {
  role: AiRole;
  content: string;
}

export interface AiCompletionRequest {
  /** System prompt — provider may merge into the first message. */
  system?: string;
  /** Conversation messages in chronological order. */
  messages: AiMessage[];
  /** Force JSON-only output (provider enforces if supported). */
  jsonMode?: boolean;
  /** Override default model for this call. */
  model?: string;
  /** Hard cap on output tokens. */
  maxOutputTokens?: number;
  /** 0 = deterministic, 1 = creative. */
  temperature?: number;
  /**
   * Optional abort signal. Forwarded to the provider's HTTP client.
   * `complete()` and `completeStream()` both honour this when present.
   */
  signal?: AbortSignal;
}

export interface AiCompletionResponse {
  /** The text the provider returned. When jsonMode=true this is raw JSON. */
  text: string;
  /** Which provider actually answered (post-fallback). */
  provider: AiProviderId;
  /** Which model actually answered. */
  model: string;
  /** Token + cost telemetry. Optional — providers fill what they can. */
  usage?: {
    inputTokens?: number;
    outputTokens?: number;
  };
}

/**
 * ADL #34 (2026-06-19): cloud providers reinstated for hosted environments.
 * Local dev still defaults to ollama; per-user `User.aiProvider` overrides
 * the server chain when set.
 */
export type AiProviderId =
  | "ollama"
  | "gemini"
  | "openai"
  | "anthropic"
  | "groq";

/** A single chunk yielded by a streaming completion. */
export interface AiStreamChunk {
  /** Incremental text delta since the last chunk. */
  delta: string;
  /** Provider's finish reason, when known. */
  finishReason?: string;
}

export interface AiProvider {
  readonly id: AiProviderId;
  /** Whether this provider is configured (e.g. has an API key). */
  available(): boolean;
  /** Default model name when the caller does not specify one. Provider-specific. */
  defaultModel(): string;
  /** Make a single completion call. May throw. */
  complete(req: AiCompletionRequest): Promise<AiCompletionResponse>;
  /**
   * Optional streaming completion. Yields deltas as they arrive. Implementations
   * should respect req.signal (AbortSignal) when provided.
   */
  completeStream?(
    req: AiCompletionRequest & { signal?: AbortSignal },
  ): AsyncIterable<AiStreamChunk>;
}

/** Thrown when no configured provider can handle the request. */
export class AiUnavailableError extends Error {
  constructor(
    message = "No AI provider is available. Start Ollama on the home PC (`ollama serve`) and confirm OLLAMA_BASE_URL in .env.local.",

  ) {
    super(message);
    this.name = "AiUnavailableError";
  }
}
