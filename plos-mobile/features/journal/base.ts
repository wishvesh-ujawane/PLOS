/**
 * When a document on screen takes over a newer version from the server (D-02).
 * Each save must name the version its text is based on, so the version only
 * moves together with the text. Pure.
 */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([key, item]) => [key, canonical(item)]),
  );
}

/** The same content, whatever order the database returns its keys in. */
export const sameContent = (a: unknown, b: unknown): boolean =>
  JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));

export type BaseStep =
  /** Keep the text and the version it's based on; a real clash then shows as a conflict. */
  | "keep"
  /** The server holds what's on screen: only the version moves. */
  | "rebase"
  /** Changed elsewhere and nothing unsent here: show it. */
  | "adopt";

export function baseStep(input: {
  /** The version the text on screen is based on. */
  base: string | null;
  server: string | null;
  /** Something typed here isn't accepted yet. */
  unsent: boolean;
  same: boolean;
}): BaseStep {
  const { base, server, unsent, same } = input;
  // ISO times sort as text; an answer older than the base is a late one.
  if (!server || (base && server <= base) || unsent) return "keep";
  return same ? "rebase" : "adopt";
}
