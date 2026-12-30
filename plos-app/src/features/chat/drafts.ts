/** The longest message the server takes. */
export const MESSAGE_MAX = 4_000;

/**
 * Unsent messages by chat (DESIGN §14.12): they stay while another chat is open, and a
 * message that couldn't be sent comes back to its own chat, also when that one is closed.
 * `chatDrafts` outlives the page; it is gone after a reload, and signing out reloads.
 */
export class Drafts {
  private readonly texts = new Map<string, string>();
  private readonly listeners = new Set<() => void>();

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  get(chatId: string): string {
    return this.texts.get(chatId) ?? "";
  }

  set(chatId: string, text: string): void {
    this.texts.set(chatId, text);
    for (const listener of this.listeners) listener();
  }

  /** Puts an unsent message back, above anything written since. */
  restore(chatId: string, text: string): void {
    const newer = this.get(chatId);
    this.set(chatId, newer.trim() ? `${text}\n\n${newer}` : text);
  }
}

export const chatDrafts = new Drafts();
