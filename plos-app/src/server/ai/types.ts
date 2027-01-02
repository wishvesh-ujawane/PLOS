import "server-only";

/**
 * Shared AI types (ARCHITECTURE §9.1). Features are a registry stored as text in
 * `ai_usage.feature` (DATABASE §3); sizes pick the model (§9.2).
 */
export const AI_FEATURES = [
  "chat",
  "memory_extract",
  "ranking_wording",
  "morning_brief",
  "planning_replan",
  "nudge_reword",
  "profile_refresh",
  "review_draft",
  "review_lessons",
  "business_coach",
  "health_coach",
  "profile_import",
  "model_check",
  "goal_plan",
  "routine_suggest",
  "inbox_sort",
  "attachment_read",
] as const;
export type AiFeature = (typeof AI_FEATURES)[number];

export type AiSize = "small" | "large";

export interface AiToolCall {
  id: string;
  name: string;
  /** Raw JSON arguments as sent by the model; validated by the tool's Zod schema. */
  arguments: string;
}

/** A picture sent with a user message (only when the owner asks; FR-ATT-06). */
export interface AiPicture {
  mediaType: "image/jpeg" | "image/png" | "image/webp";
  base64: string;
}

export type AiMessage =
  | { role: "system"; content: string }
  | { role: "user"; content: string; picture?: AiPicture }
  | { role: "assistant"; content: string; toolCalls?: AiToolCall[] }
  | { role: "tool"; content: string; toolCallId: string };

export interface AiToolSpec {
  name: string;
  description: string;
  /** JSON Schema of the arguments. */
  parameters: Record<string, unknown>;
}

export interface ProviderRequest {
  feature: AiFeature;
  model: string;
  messages: AiMessage[];
  json: boolean;
  tools?: AiToolSpec[];
  maxOutputTokens: number;
  timeoutMs: number;
  traceId: string;
  signal?: AbortSignal;
}

export interface ProviderResult {
  content: string;
  toolCalls: AiToolCall[];
  tokensIn: number;
  tokensOut: number;
}

export type ProviderStreamEvent =
  | { type: "text"; text: string }
  | { type: "tool_calls"; calls: AiToolCall[] }
  | { type: "usage"; tokensIn: number; tokensOut: number };

/** What `gateway.stream` yields: text deltas, then any tool calls the model asked for. */
export type StreamEvent =
  { type: "text"; text: string } | { type: "tool_calls"; calls: AiToolCall[] };

export interface AiProvider {
  readonly id: string;
  complete(req: ProviderRequest): Promise<ProviderResult>;
  stream(req: ProviderRequest): AsyncIterable<ProviderStreamEvent>;
}

export type AiErrorCode = "AI_TIMEOUT" | "AI_UNAVAILABLE" | "AI_INVALID_OUTPUT";

/** A failed AI call with a safe code; provider details stay in `cause` (never logged). */
export class AiError extends Error {
  readonly code: AiErrorCode;

  constructor(code: AiErrorCode, options: { cause?: unknown } = {}) {
    super(`AI call failed: ${code}`, options);
    this.name = "AiError";
    this.code = code;
  }
}
