import "server-only";
import type {
  AiProvider,
  AiToolCall,
  ProviderRequest,
  ProviderResult,
  ProviderStreamEvent,
} from "../types";

/**
 * Scripted provider for tests, CI and the E2E environment (ARCHITECTURE §9.1).
 * Never calls the network. Tests replace the responder; otherwise each feature
 * gets a canned reply that is valid for its schema, so fallbacks are exercised
 * only when a test asks for them.
 */
export type FakeResponder = (req: ProviderRequest) => ProviderResult | Promise<ProviderResult>;

let responder: FakeResponder | null = null;

/** Tests only: script the next replies (null restores the canned ones). */
export function setFakeResponder(next: FakeResponder | null): void {
  responder = next;
}

export function fakeResult(content: string, toolCalls: AiToolCall[] = []): ProviderResult {
  return {
    content,
    toolCalls,
    tokensIn: 100,
    tokensOut: Math.max(1, Math.ceil(content.length / 4)),
  };
}

function lastUserText(req: ProviderRequest): string {
  for (let i = req.messages.length - 1; i >= 0; i -= 1) {
    const m = req.messages[i]!;
    if (m.role === "user") return m.content;
  }
  return "";
}

function canned(req: ProviderRequest): ProviderResult {
  if (req.json) return fakeResult("{}");
  const text = lastUserText(req);
  return fakeResult(`(Fake AI) You said: ${text.slice(0, 200)}`);
}

export const fakeProvider: AiProvider = {
  id: "fake",
  async complete(req) {
    return responder ? responder(req) : canned(req);
  },
  async *stream(req): AsyncIterable<ProviderStreamEvent> {
    const result = responder ? await responder(req) : canned(req);
    for (const word of result.content.match(/\S+\s*/g) ?? []) {
      if (req.signal?.aborted) return;
      yield { type: "text", text: word };
    }
    yield { type: "usage", tokensIn: result.tokensIn, tokensOut: result.tokensOut };
  },
};
