import { randomUUID } from "expo-crypto";
import type { ShareIntent } from "expo-share-intent";
import { keepSharedCopy, readableSize, removeCopy } from "~/lib/store/temp-files";
import { encodeFileUri } from "~/lib/store/temp-paths";
import { isCsv, sortShared, type SharedContent } from "./shared";

/**
 * Takes over what Android shared: sorts it, moves the copies that will be uploaded to
 * a place of their own and removes the ones that won't. Nothing is shown or sent here.
 */
export function takeShare(intent: ShareIntent): SharedContent | null {
  /** CSV paths stay as Android gave them; the escaped form is only for deleting. */
  const raw = new Set<string>();
  const files = (intent.files ?? []).map((file) => {
    // The import reads the CSV by that path, as before.
    const csv = isCsv(file);
    const uri = csv ? file.path : encodeFileUri(file.path);
    if (csv) raw.add(uri);
    const size = csv ? file.size : readableSize(uri);
    return {
      uri,
      name: file.fileName,
      mimeType: file.mimeType,
      size: size === null ? null : (file.size ?? size),
    };
  });
  const content = sortShared(intent, files);
  if (!content || content.kind === "text") return content;
  const kept = new Set(
    content.kind === "files"
      ? content.files.map((file) => file.uri)
      : content.kind === "csv"
        ? [content.file.uri]
        : [],
  );
  for (const { uri } of files) {
    if (!kept.has(uri)) removeCopy(raw.has(uri) ? encodeFileUri(uri) : uri);
  }
  if (content.kind !== "files") return content;
  return {
    ...content,
    files: content.files.map((file) => ({
      ...file,
      uri: keepSharedCopy(file.uri, randomUUID()),
    })),
  };
}
