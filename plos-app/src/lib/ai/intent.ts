/**
 * Two-pass intent extractor.
 *
 * After the conversation stream completes, we run a small non-streaming
 * call that takes (user_message, assistant_reply) and returns ONLY a JSON
 * array of structured actions. Keeping this separate from the conversation
 * pass lets us stream natural-language replies while still capturing
 * structured side-effects.
 *
 * Latency budget (chat-audit 2026-06-15):
 *   - Hard 15s timeout via Promise.race — extraction failing or hanging
 *     must never block conversation-row persistence (the chat route now
 *     persists BEFORE calling here) or the perceived "done" event.
 *   - 256 max output tokens — action JSON rarely exceeds ~300 tokens; the
 *     old 1024 cap let small models burn 30-60s emitting whitespace.
 *   - Keyword pre-filter — if neither the user message nor the assistant
 *     reply mentions anything action-y, skip the LLM call entirely.
 */
import { complete } from "./index";
import { ACTION_INSTRUCTIONS } from "./personas";
import { parseActionsOnly, type AiAction } from "./envelope";

const EXTRACTION_TIMEOUT_MS = 15_000;
const EXTRACTION_MAX_TOKENS = 256;

// Cheap pre-filter: if neither side of the turn references anything the
// extractor could plausibly file, we save a full Ollama round-trip on
// small-talk turns ("ok", "thanks", "what do you think?", etc.).
const ACTION_KEYWORDS_RE =
  /\b(task|tasks|todo|to-do|goal|goals|idea|ideas|habit|habits|remind|reminder|file|filing|filed|remember|remembering|memorise|memorize|journal|today|done|backlog|project|projects|complete|completed|finish|finished|log|logged|logging|add|added|create|created|track|tracking|skip|skipped|schedule|scheduled|due|deadline|tomorrow|next week|this week|by friday|by monday|workout|meditate|water|sleep|read|reading|learn|learning|build|building|ship|shipped|feature|wish|want to|need to|going to|plan to|note that|fyi|capture)\b/i;

export interface ExtractActionsOptions {
  userMessage: string;
  assistantReply: string;
  /** Lower temperature → more deterministic extraction. */
  temperature?: number;
}

export async function extractActions(
  opts: ExtractActionsOptions,
): Promise<AiAction[]> {
  // Pre-filter: skip the LLM entirely for pure-conversation turns.
  const combined = `${opts.userMessage}\n${opts.assistantReply}`;
  if (!ACTION_KEYWORDS_RE.test(combined)) return [];

  const prompt = `USER MESSAGE:\n${opts.userMessage}\n\nASSISTANT REPLY:\n${opts.assistantReply}\n\nReturn the JSON now.`;

  try {
    const res = await Promise.race([
      complete({
        system: ACTION_INSTRUCTIONS,
        messages: [{ role: "user", content: prompt }],
        jsonMode: true,
        temperature: opts.temperature ?? 0.1,
        maxOutputTokens: EXTRACTION_MAX_TOKENS,
      }),
      new Promise<never>((_, reject) =>
        setTimeout(
          () =>
            reject(
              new Error(
                `intent extraction timed out after ${EXTRACTION_TIMEOUT_MS}ms`,
              ),
            ),
          EXTRACTION_TIMEOUT_MS,
        ),
      ),
    ]);
    return parseActionsOnly(res.text);
  } catch (err) {
    // Intent extraction failing should never break a chat reply.
    console.warn("[ai] intent extraction failed:", err);
    return [];
  }
}
