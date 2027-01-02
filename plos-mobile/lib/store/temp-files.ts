import { Directory, File, Paths } from "expo-file-system";
import { isInFolder } from "./temp-paths";

/**
 * Copies of shared and picked files, kept in the app's cache until they're uploaded
 * (ARCHITECTURE §19.6a). The owner's own files are outside the cache and never touched.
 */
const SHARED_FOLDER = "shared";
/** Folders of copies: ours, and expo-document-picker's. */
const COPY_FOLDERS = [SHARED_FOLDER, "DocumentPicker"];

const isCopy = (uri: string) => isInFolder(uri, Paths.cache.uri);

export const readFile = (uri: string): File => new File(uri);

/** The file's size, or null when the app can't read it. */
export function readableSize(uri: string): number | null {
  try {
    const file = new File(uri);
    return file.exists ? file.size : null;
  } catch {
    // Android refuses a path the app has no permission for.
    return null;
  }
}

/** Moves a share's copy to a name of its own, so a later share of that name can't replace it. */
export function keepSharedCopy(uri: string, name: string): string {
  if (!isCopy(uri)) return uri;
  try {
    const folder = new Directory(Paths.cache, SHARED_FOLDER);
    folder.create({ intermediates: true, idempotent: true });
    const kept = new File(folder, name);
    new File(uri).moveSync(kept);
    return kept.uri;
  } catch {
    return uri;
  }
}

export function removeCopy(uri: string): void {
  if (!isCopy(uri)) return;
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // A leftover only takes space; signing out or Android's cache cleaning removes it.
  }
}

/** At sign-out: every copy in the cache, also those Android's share left at its top. */
export function removeAllCopies(): void {
  try {
    for (const entry of Paths.cache.list()) {
      if (entry instanceof File || COPY_FOLDERS.includes(entry.name)) entry.delete();
    }
  } catch {
    // As above.
  }
}
