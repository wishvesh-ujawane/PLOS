/** Addresses of temporary file copies. Pure; the files themselves are in temp-files.ts. */

/** Android's share gives a raw path: "#", "?", "%" and spaces must be escaped to read it. */
export function encodeFileUri(uri: string): string {
  if (!uri.startsWith("file://")) return uri;
  const path = uri.slice("file://".length);
  return `file://${path.split("/").map(encodeURIComponent).join("/")}`;
}

/** Only what is inside the app's cache is a copy that may be moved or deleted. */
export function isInFolder(uri: string, folder: string): boolean {
  const prefix = folder.endsWith("/") ? folder : `${folder}/`;
  return uri.startsWith(prefix) && !uri.slice(prefix.length).split("/").includes("..");
}
