/** Shares waiting their turn, kept in memory for as long as the signed-in app is. Pure. */
export interface ShareQueue<T> {
  get(): readonly T[];
  subscribe(listener: () => void): () => void;
  add(item: T): void;
  /** Takes the first one out. */
  next(): void;
}

export function createShareQueue<T>(): ShareQueue<T> {
  let items: readonly T[] = [];
  const listeners = new Set<() => void>();
  const set = (all: readonly T[]) => {
    items = all;
    listeners.forEach((listener) => listener());
  };
  return {
    get: () => items,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    add: (item) => set([...items, item]),
    next: () => set(items.slice(1)),
  };
}
