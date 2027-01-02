import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { ChatMessage } from "./use-chat";

/** "Used 3 memories" under a reply (FR-MEM-04, DESIGN §8.21); each opens in Memory. */
export function UsedMemories({ memories }: { memories: NonNullable<ChatMessage["memories"]> }) {
  if (memories.length === 0) return null;
  return (
    <details className="group text-small text-ink-muted">
      <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-1 rounded-sm hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent tablet:min-h-8 [&::-webkit-details-marker]:hidden">
        <ChevronRight aria-hidden="true" className="size-4 group-open:rotate-90" />
        Used {memories.length} {memories.length === 1 ? "memory" : "memories"}
      </summary>
      <ul aria-label="Memories used" className="ml-2 border-l border-line pl-3">
        {memories.map((m) => (
          <li key={m.id}>
            <Link
              href={`/settings/memory?item=${m.id}`}
              className="flex min-h-11 items-center break-words py-1 hover:text-ink hover:underline focus-visible:outline-2 focus-visible:outline-accent tablet:min-h-8"
            >
              <span className="min-w-0">{m.content}</span>
            </Link>
          </li>
        ))}
      </ul>
    </details>
  );
}
