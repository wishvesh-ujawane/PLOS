/**
 * Two-pass intent extractor.
 *
 * After the conversation stream completes, we run a small non-streaming
 * call that takes (user_message, assistant_reply) and returns ONLY a JSON
 * array of structured actions. Keeping this separate from the conversation
 * pass lets us stream natural-language replies while still capturing
 * structured side-effects.
 */
import { complete } from "./index";
import { ACTION_INSTRUCTIONS } from "./personas";
import { parseActionsOnly, type AiAction } from "./envelope";

export interface ExtractActionsOptions {
  userMessage: string;
  assistantReply: string;
  /** Lower temperature → more deterministic extraction. */
  temperature?: number;
}

export async function extractActions(
  opts: ExtractActionsOptions,
): Promise<AiAction[]> {
  const prompt = `USER MESSAGE:\n${opts.userMessage}\n\nASSISTANT REPLY:\n${opts.assistantReply}\n\nReturn the JSON now.`;
  try {
    const res = await complete({
      system: ACTION_INSTRUCTIONS,
      messages: [{ role: "user", content: prompt }],
      jsonMode: true,
      temperature: opts.temperature ?? 0.1,
      maxOutputTokens: 1024,
    });
    return parseActionsOnly(res.text);
  } catch (err) {
    // Intent extraction failing should never break a chat reply.
    console.warn("[ai] intent extraction failed:", err);
    return [];
  }
}
