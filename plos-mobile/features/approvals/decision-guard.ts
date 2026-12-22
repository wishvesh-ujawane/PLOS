/**
 * Lets a proposal be decided once, and only one the owner has had a moment to see: when
 * one is decided another takes its place under the finger, and the second tap of a
 * double tap must not decide that one unread. The buttons stay as they are, so TalkBack
 * keeps its place and any later tap works. Pure: the clock is passed in.
 */
export const SETTLE_MS = 600;

export interface DecisionGuard {
  /** The proposals on screen changed place, or another one opened. */
  moved(): void;
  /** Whether to go on with a decision about `id`; true at most once until `release`. */
  begin(id: string): boolean;
  /** It wasn't decided after all: undone, or it couldn't be saved. */
  release(id: string): void;
}

export function createDecisionGuard(now: () => number): DecisionGuard {
  const decided = new Set<string>();
  let movedAt = -Infinity;
  return {
    moved: () => {
      movedAt = now();
    },
    begin(id) {
      if (decided.has(id) || now() - movedAt < SETTLE_MS) return false;
      decided.add(id);
      // Others wait too while this one is being saved and leaves the list.
      movedAt = now();
      return true;
    },
    release: (id) => {
      decided.delete(id);
    },
  };
}
