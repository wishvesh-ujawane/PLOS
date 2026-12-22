import type { MemoryDto } from "@/server/memory/service";

/** Pure parts of the approvals list (API §7.16). */
interface Listed {
  id: string;
  expiresAt: string;
}

/** `<expiresAt>_<id>`: the place in the list, so it still works once that item is decided. */
export function approvalCursor(item: Listed): string {
  return `${item.expiresAt}_${item.id}`;
}

/**
 * The items after a cursor, in the list's order (expiry, then id). Before this
 * format a cursor was only an id; one whose item is gone ends the list rather
 * than starting it again.
 */
export function afterCursor<T extends Listed>(sorted: T[], cursor: string): T[] {
  const at = cursor.indexOf("_");
  const expiresAt = cursor.slice(0, Math.max(0, at));
  if (at > 0 && !Number.isNaN(Date.parse(expiresAt))) {
    const id = cursor.slice(at + 1);
    return sorted.filter(
      (a) => a.expiresAt > expiresAt || (a.expiresAt === expiresAt && a.id.localeCompare(id) > 0),
    );
  }
  const index = sorted.findIndex((a) => a.id === cursor);
  return index < 0 ? [] : sorted.slice(index + 1);
}

/** Why a memory waits: what it would replace, else what makes PLOS ask. */
export function memoryReason(m: Pick<MemoryDto, "replaces" | "sensitivity" | "source">): string {
  if (m.replaces) return `Replaces: "${m.replaces.content}"`;
  switch (m.sensitivity) {
    case "SENSITIVE":
      return "It's about health or money, so PLOS asks before remembering it.";
    case "PERSONAL":
      return "It's about your private life or other people, so PLOS asks before remembering it.";
    case "NORMAL":
      return m.source.type === "PROFILE_IMPORT"
        ? "It comes from an imported file, so PLOS asks before remembering it."
        : m.source.type === "REVIEW"
          ? "It's a lesson from your weekly review, so PLOS asks before remembering it."
          : "PLOS asks before remembering this.";
    default: {
      const exhaustive: never = m.sensitivity;
      return exhaustive;
    }
  }
}
