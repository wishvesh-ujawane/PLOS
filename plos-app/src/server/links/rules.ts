import "server-only";
import type { LinkType } from "@/lib/validations/link";

/** Pure rules for related items (API §7.6d, ADL #71). */
export interface End {
  type: LinkType;
  id: string;
}

export const endKey = (end: { type: string; id: string }) => `${end.type}:${end.id}`;

/**
 * The one order a pair is stored in, by type then id, so the unique key catches the same
 * link added from either side. Must match `links_pair_order_check`.
 */
export function pair(a: End, b: End) {
  const first = a.type < b.type || (a.type === b.type && a.id < b.id) ? a : b;
  const second = first === a ? b : a;
  return { fromType: first.type, fromId: first.id, toType: second.type, toId: second.id };
}

export interface Relation {
  end: End;
  /** `null` for a relation stored elsewhere. */
  linkId: string | null;
}

/**
 * Stored links first, then derived relations, each item once. When both exist the derived
 * one wins: removing the link wouldn't take the item off the panel.
 */
export function mergeRelations(stored: Relation[], derived: End[]): Relation[] {
  const derivedKeys = new Set(derived.map(endKey));
  const all = [
    ...stored.filter((r) => !derivedKeys.has(endKey(r.end))),
    ...derived.map((end) => ({ end, linkId: null })),
  ];
  return [...new Map(all.map((r) => [endKey(r.end), r])).values()];
}

/** Where each kind is kept in an export; a journal day has no row of its own to find. */
export const EXPORTED_IN: Record<LinkType, string | null> = {
  task: "tasks",
  project: "projects",
  goal: "goals",
  person: "people",
  business: "businesses",
  note: "notes",
  journal: null,
  inbox: "inbox_items",
};
