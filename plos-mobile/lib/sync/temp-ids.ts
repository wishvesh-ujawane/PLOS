/**
 * Temporary ids for items created on the phone before the server knows them
 * (ARCHITECTURE §19.5). A queued change can name an item by its temporary id;
 * once the create succeeds, later changes are rewritten to the real id.
 * Server ids are cuids, which never start with this prefix.
 */
export const TEMP_ID_PREFIX = "tmp_";

const TEMP_ID = /^tmp_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function isTempId(value: unknown): value is string {
  return typeof value === "string" && TEMP_ID.test(value);
}

export function newTempId(uuid: () => string): string {
  return `${TEMP_ID_PREFIX}${uuid()}`;
}

/** Every temporary id a change names: as a whole path segment, or as a whole string value in its body. */
export function tempIdsIn(path: string, body: unknown): string[] {
  const found = new Set<string>();
  for (const segment of path.split("/")) if (isTempId(segment)) found.add(segment);
  const visit = (value: unknown): void => {
    if (isTempId(value)) found.add(value);
    else if (Array.isArray(value)) value.forEach(visit);
    else if (value !== null && typeof value === "object") Object.values(value).forEach(visit);
  };
  visit(body);
  return [...found];
}

/** The same path and body with every mapped temporary id replaced by its real id. */
export function withRealIds<B>(
  path: string,
  body: B,
  ids: ReadonlyMap<string, string>,
): { path: string; body: B } {
  const swap = (value: unknown): unknown => {
    if (isTempId(value)) return ids.get(value) ?? value;
    if (Array.isArray(value)) return value.map(swap);
    if (value !== null && typeof value === "object") {
      return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, swap(item)]));
    }
    return value;
  };
  return {
    path: path
      .split("/")
      .map((segment) => (isTempId(segment) ? (ids.get(segment) ?? segment) : segment))
      .join("/"),
    body: swap(body) as B,
  };
}
