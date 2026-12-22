import { keepBoth, tiptapDocSchema } from "@/lib/tiptap";
import type { KeyValue } from "~/lib/store/database";
import type { DocumentRules, QueuedChange } from "./outbox";

/**
 * Autosaved documents (ARCHITECTURE §19.5): one saved item per day, edited in
 * place. Known by their path, so the background task (which starts without the
 * screens' code) follows the same rules as the app. Pure.
 */
const JOURNAL = /^\/api\/journal\/(\d{4}-\d{2}-\d{2})$/;
const ENTRY = /^\/api\/daily-entries\/(\d{4}-\d{2}-\d{2})$/;
const CHECK_IN = /^\/api\/health\/check-in\/(\d{4}-\d{2}-\d{2})$/;

export function isDocumentChange(change: Pick<QueuedChange, "method" | "path">): boolean {
  return (
    change.method === "PUT" && [JOURNAL, ENTRY, CHECK_IN].some((path) => path.test(change.path))
  );
}

/** The last version this phone saved of each document, kept in the `meta` table. */
export function documentVersions(meta: KeyValue): DocumentRules["versions"] {
  return {
    get: (path) => meta.get(`doc:${path}`),
    set: (path, version) => meta.set(`doc:${path}`, version),
  };
}

/** Where a document's saved answer lives in the query cache, to show an accepted save offline. */
export function documentCacheKey(path: string): readonly string[] | null {
  const journal = JOURNAL.exec(path)?.[1];
  if (journal) return ["journal", "doc", journal];
  const entry = ENTRY.exec(path)?.[1];
  return entry ? ["journal", "entry", entry] : null;
}

/**
 * "Keep mine" for a document that changed elsewhere. Journal text is never
 * thrown away: whatever the other version has and this one doesn't is kept too.
 * Other documents save this phone's fields as they are.
 */
export function mergeKeepingMine(path: string, mine: unknown, current: unknown): unknown {
  if (!JOURNAL.test(path)) return mine;
  const docOf = (value: unknown) =>
    tiptapDocSchema.safeParse(
      value !== null && typeof value === "object" && "contentJson" in value
        ? value.contentJson
        : null,
    );
  const own = docOf(mine);
  const other = docOf(current);
  if (!own.success || !other.success) return mine;
  return { ...(mine as object), contentJson: keepBoth(other.data, own.data) };
}
