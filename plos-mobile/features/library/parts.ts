import type { NoteBlock } from "@/lib/note-format";

/**
 * How much of a formatted note is drawn at once. Every list item and every line
 * of a paragraph is its own piece of screen, so a long checklist would otherwise
 * mount thousands of them together. Pure.
 */
export const PARTS_FIRST = 100;
export const PARTS_MORE = 200;

const partsIn = (block: NoteBlock): number =>
  block.type === "list"
    ? block.items.length
    : block.type === "p" || block.type === "quote"
      ? block.lines.length
      : 1;

/** The first `limit` parts, cutting the last list or paragraph if need be, and how many are left. */
export function firstParts(
  blocks: readonly NoteBlock[],
  limit: number,
): { shown: NoteBlock[]; left: number } {
  const shown: NoteBlock[] = [];
  let room = limit;
  let left = 0;
  for (const block of blocks) {
    const parts = partsIn(block);
    const taken = Math.min(parts, room);
    left += parts - taken;
    room -= taken;
    if (taken === 0) continue;
    if (taken === parts) shown.push(block);
    else if (block.type === "list") shown.push({ ...block, items: block.items.slice(0, taken) });
    else if (block.type === "p" || block.type === "quote") {
      shown.push({ ...block, lines: block.lines.slice(0, taken) });
    }
  }
  return { shown, left };
}
