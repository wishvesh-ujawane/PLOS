/**
 * Types of the v1 provider adapters (openai, anthropic, gemini, ollama), kept
 * behind the gateway but switched off (PRD D5); see ./legacy.ts.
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

export type AiProviderId = "ollama" | "gemini" | "openai" | "anthropic";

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
