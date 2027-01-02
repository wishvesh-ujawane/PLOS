import { z } from "zod";
import { isIsoDate } from "@/lib/dates";

/** Related items (PRD FR-LNK-01..03, API §7.6d). Unknown fields are rejected. */
export const LINK_TYPES = [
  "task",
  "project",
  "goal",
  "person",
  "business",
  "note",
  "journal",
  "inbox",
] as const;
export type LinkType = (typeof LINK_TYPES)[number];
export const isLinkType = (type: string): type is LinkType =>
  (LINK_TYPES as readonly string[]).includes(type);

const type = z.enum(LINK_TYPES);
const id = z.string().min(1).max(100);
/** A journal item is a day. */
const realDay = (kind: LinkType, value: string) => kind !== "journal" || isIsoDate(value);
const NOT_A_DAY = "Pick a real day.";

export const linkQuerySchema = z
  .object({ type, id })
  .strict()
  .refine((q) => realDay(q.type, q.id), { message: NOT_A_DAY, path: ["id"] });

export const linkCreateSchema = z
  .object({ fromType: type, fromId: id, toType: type, toId: id })
  .strict()
  .refine((b) => realDay(b.fromType, b.fromId), { message: NOT_A_DAY, path: ["fromId"] })
  .refine((b) => realDay(b.toType, b.toId), { message: NOT_A_DAY, path: ["toId"] })
  .refine((b) => b.fromType !== b.toType || b.fromId !== b.toId, {
    message: "Pick something other than this item.",
    path: ["toId"],
  });

export const linkParamsSchema = z.object({ id });

export type LinkCreateInput = z.infer<typeof linkCreateSchema>;

/**
 * One related item, seen from the item asked about. `type` is a plain string, as in
 * search, so a kind added later never breaks a reader.
 */
export interface RelatedItem {
  /** The link's id, for removing it; `null` when the relation is stored elsewhere. */
  id: string | null;
  type: string;
  itemId: string;
  title: string;
  /** The search heading of its kind, e.g. "Projects". */
  group: string;
  href: string;
  mark: string | null;
  derived: boolean;
}
