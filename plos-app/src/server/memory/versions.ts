/**
 * A memory's earlier versions (FR-AIM-04). Pure: each version points at the one it
 * replaced, so following the pointers gives them newest first.
 */
export function earlierVersions<T extends { id: string; supersedesId: string | null }>(
  startId: string | null,
  old: ReadonlyMap<string, T>,
): T[] {
  const versions: T[] = [];
  const seen = new Set<string>();
  let next = startId;
  while (next && !seen.has(next)) {
    seen.add(next);
    const version = old.get(next);
    if (!version) break;
    versions.push(version);
    next = version.supersedesId;
  }
  return versions;
}
