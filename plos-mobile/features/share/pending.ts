import type { SharedFile } from "~/features/finance/ImportScreen";

/**
 * A shared CSV on its way to the import screen (DESIGN §17.7). Handed over in
 * memory, not in the route: a link from outside the app can't name a file.
 */
let pending: SharedFile | null = null;

export function holdSharedFile(file: SharedFile): void {
  pending = file;
}

/** The file the share handler left, once. */
export function takeSharedFile(): SharedFile | null {
  const file = pending;
  pending = null;
  return file;
}
