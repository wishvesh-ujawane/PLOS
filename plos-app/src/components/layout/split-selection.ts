/**
 * Pure rules of the two-pane layout (DESIGN §8.30): what the URL says, how far to go
 * back when the item closes, and where the arrow keys and focus go next.
 */
export const ITEM_PARAM = "item";
const DEPTH_KEY = "plosItemDepth";

/** The query string with `item` set or removed; everything else in it stays. */
export function withItem(search: string, id: string | null): string {
  const params = new URLSearchParams(search);
  if (id === null) params.delete(ITEM_PARAM);
  else params.set(ITEM_PARAM, id);
  const text = params.toString();
  return text ? `?${text}` : "";
}

/** How many history entries back the plain list is; 0 when it isn't in the history. */
export function depthOf(state: unknown): number {
  if (typeof state !== "object" || state === null || !(DEPTH_KEY in state)) return 0;
  const depth = (state as Record<string, unknown>)[DEPTH_KEY];
  return typeof depth === "number" && depth > 0 ? depth : 0;
}

export const depthState = (depth: number) => ({ [DEPTH_KEY]: depth });

/** The depth of the next entry. After a link straight to an item there's no list to go back to. */
export function nextDepth(state: unknown, search: string): number {
  const depth = depthOf(state);
  return depth === 0 && new URLSearchParams(search).has(ITEM_PARAM) ? 0 : depth + 1;
}

/** The row to move to when `id` leaves the list: the next one, or the previous at the end. */
export function neighbour(ids: readonly string[], id: string): string | null {
  const index = ids.indexOf(id);
  if (index === -1) return null;
  return ids[index + 1] ?? ids[index - 1] ?? null;
}

/** The row an arrow key, Home or End moves to; `null` when the key does nothing. */
export function rowTarget(key: string, index: number, count: number): number | null {
  if (index < 0 || count === 0) return null;
  const last = count - 1;
  const target =
    key === "ArrowDown"
      ? Math.min(index + 1, last)
      : key === "ArrowUp"
        ? Math.max(index - 1, 0)
        : key === "Home"
          ? 0
          : key === "End"
            ? last
            : null;
  return target;
}

/** The open item in the address. */
export const itemOf = (search: string) => new URLSearchParams(search).get(ITEM_PARAM);
