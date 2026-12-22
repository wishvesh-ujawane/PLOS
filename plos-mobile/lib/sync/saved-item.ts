import type { QueryClient } from "@tanstack/react-query";
import { asRecord, updatedAtOf } from "./edit";

/**
 * A saved answer with `item` in place of its older copies, wherever they are in it
 * (a list, a detail, a page). Only fields the copy already has are set, so each
 * answer keeps its shape. The same object when nothing changed. Pure.
 */
export function withItem<T>(data: T, item: Record<string, unknown>): T {
  const visit = (value: unknown): unknown => {
    if (Array.isArray(value)) {
      const next = value.map(visit);
      return next.some((entry, i) => entry !== value[i]) ? next : value;
    }
    const copy = asRecord(value);
    if (!copy) return value;
    const version = updatedAtOf(copy);
    if (version && copy.id === item.id) {
      if (version >= String(item.updatedAt)) return value;
      return Object.fromEntries(
        Object.entries(copy).map(([key, old]) => [key, key in item ? item[key] : old]),
      );
    }
    const entries = Object.entries(copy).map(([key, old]) => [key, visit(old)] as const);
    return entries.some(([key, entry]) => entry !== copy[key])
      ? Object.fromEntries(entries)
      : value;
  };
  // Only entries with the same keys are replaced, so the shape stays T.
  return visit(data) as T;
}

/**
 * Shows the server's answer to an edit in every saved answer at once. Without it a
 * screen would go back to the older value until its next refresh, and an open form
 * would take that for a change made elsewhere.
 */
export async function showItem(client: QueryClient, answer: unknown): Promise<void> {
  const item = asRecord(answer);
  if (!item || typeof item.id !== "string" || !updatedAtOf(item)) return;
  for (const { queryKey, state } of client.getQueryCache().getAll()) {
    if (withItem(state.data, item) === state.data) continue;
    // An answer read before this save would put the older value back.
    await client.cancelQueries({ queryKey, exact: true });
    client.setQueryData(queryKey, (now: unknown) => withItem(now, item), {
      updatedAt: state.dataUpdatedAt,
    });
  }
}
