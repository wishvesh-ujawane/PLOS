import type { QueuedChange } from "~/lib/sync/outbox";

/**
 * A document with this phone's unsent saves applied (ARCHITECTURE §19.5): the
 * fields of each waiting save for `path`, oldest first, over the saved answer
 * (or `empty` when the server has none yet). Pure.
 */
export function documentWithWaiting<T extends object>(
  saved: T | null,
  path: string,
  waiting: readonly QueuedChange[],
  empty: T,
): {
  value: T | null;
  waiting: boolean;
  /** The version the newest waiting save is based on; null when it named none. */
  basedOn: string | null;
} {
  let value: T | null = saved;
  let pending = false;
  let basedOn: string | null = null;
  for (const change of waiting) {
    if (change.path !== path || change.method !== "PUT") continue;
    const body = change.body;
    if (body === null || typeof body !== "object" || Array.isArray(body)) continue;
    const fields = Object.fromEntries(
      Object.entries(body).filter(([key]) => key !== "expectedUpdatedAt"),
    );
    value = { ...(value ?? empty), ...fields };
    pending = true;
    basedOn =
      "expectedUpdatedAt" in body && typeof body.expectedUpdatedAt === "string"
        ? body.expectedUpdatedAt
        : null;
  }
  return { value, waiting: pending, basedOn };
}
