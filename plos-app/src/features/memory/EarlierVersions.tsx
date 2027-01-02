import { Button } from "@/components/ui/button";
import { formatDay, todayIst } from "@/lib/dates";
import type { Memory } from "./use-memory";

/** What a memory said before, newest first; each can be deleted (FR-AIM-04). */
export function EarlierVersions({
  versions,
  busy,
  onDelete,
}: {
  versions: NonNullable<Memory["history"]>;
  busy: boolean;
  onDelete: (id: string) => void;
}) {
  const today = todayIst();
  return (
    <ul aria-label="Earlier versions" className="space-y-1">
      {versions.map((h) => (
        <li key={h.id} className="flex flex-wrap items-center justify-between gap-2">
          <span className="min-w-0 flex-1 break-words">
            {h.content} · until {formatDay(todayIst(new Date(h.replacedAt)), { today })}
          </span>
          <Button
            size="sm"
            variant="destructive-ghost"
            disabled={busy}
            aria-label={`Delete the earlier version '${h.content}'`}
            onClick={() => onDelete(h.id)}
          >
            Delete
          </Button>
        </li>
      ))}
    </ul>
  );
}
