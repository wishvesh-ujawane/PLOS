import "server-only";
import { env } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { MAX_ATTACHMENT_BYTES, type AttachmentType } from "@/lib/validations/attachment";
import { MAX_IMAGE_BYTES, SNIFF_BYTES, sniffFileType, type ImageType } from "./sniff";

/**
 * Supabase Storage over its REST API (API §10.4, ARCHITECTURE §6.4), with
 * the service-role key on the server only. The bucket is private: uploads use
 * 60 s signed upload URLs, reads use 1 h signed URLs. Plain `fetch` keeps the
 * dependency list short (AGENTS.md).
 */
export const UPLOAD_URL_SECONDS = 60;
export const READ_URL_SECONDS = 60 * 60;

interface StorageConfig {
  base: string;
  key: string;
  bucket: string;
}

function config(): StorageConfig {
  const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, STORAGE_BUCKET } = env;
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !STORAGE_BUCKET) {
    throw new AppError("STORAGE_FAILED", "File uploads aren't set up on this server yet.");
  }
  return {
    base: `${SUPABASE_URL.replace(/\/$/, "")}/storage/v1`,
    key: SUPABASE_SERVICE_ROLE_KEY,
    bucket: STORAGE_BUCKET,
  };
}

export function storageConfigured(): boolean {
  return Boolean(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY && env.STORAGE_BUCKET);
}

const encodePath = (path: string) => path.split("/").map(encodeURIComponent).join("/");

async function call(path: string, init: RequestInit, c = config()): Promise<Response> {
  try {
    return await fetch(`${c.base}${path}`, {
      ...init,
      headers: { authorization: `Bearer ${c.key}`, apikey: c.key, ...init.headers },
      cache: "no-store",
    });
  } catch {
    logger.error("storage_unreachable", { outcome: "network" });
    throw new AppError("STORAGE_FAILED", "Couldn't reach file storage. Try again.");
  }
}

function failed(res: Response, action: string): never {
  logger.error("storage_failed", { outcome: action, status: res.status });
  throw new AppError("STORAGE_FAILED", "File storage didn't respond as expected. Try again.");
}

/** A 60 s URL the browser uploads the file to directly (PUT). */
export async function signUpload(path: string): Promise<{ uploadUrl: string; expiresAt: string }> {
  const c = config();
  const res = await call(
    `/object/upload/sign/${c.bucket}/${encodePath(path)}`,
    { method: "POST" },
    c,
  );
  if (!res.ok) failed(res, "sign_upload");
  const body = (await res.json()) as { url?: string };
  if (!body.url) failed(res, "sign_upload");
  return {
    uploadUrl: `${c.base}${body.url}`,
    expiresAt: new Date(Date.now() + UPLOAD_URL_SECONDS * 1000).toISOString(),
  };
}

/** A 1 h read URL, or null if signing fails (the card falls back to its icon). */
export async function signRead(path: string): Promise<string | null> {
  if (!storageConfigured()) return null;
  const c = config();
  const res = await call(
    `/object/sign/${c.bucket}/${encodePath(path)}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ expiresIn: READ_URL_SECONDS }),
    },
    c,
  ).catch(() => null);
  if (!res?.ok) return null;
  const body = (await res.json()) as { signedURL?: string };
  return body.signedURL ? `${c.base}${body.signedURL}` : null;
}

export interface StoredFileInfo {
  /** From the first bytes; null for any other type, or when too large to be worth reading. */
  type: AttachmentType | null;
  sizeBytes: number | null;
}

/**
 * The stored object's real type and size; null if it doesn't exist. Used
 * before a path is saved on a record. The signed upload URL can't cap the
 * size, so the stored size is checked after the upload.
 */
export async function inspectFile(path: string): Promise<StoredFileInfo | null> {
  const c = config();
  const res = await call(
    `/object/authenticated/${c.bucket}/${encodePath(path)}`,
    { method: "GET", headers: { range: `bytes=0-${SNIFF_BYTES - 1}` } },
    c,
  );
  if (res.status === 400 || res.status === 404) return null;
  if (!res.ok) failed(res, "inspect");
  // "bytes 0-11/123456" for a ranged reply; the whole body's length otherwise.
  const declared =
    res.headers.get("content-range")?.split("/")[1] ??
    (res.status === 206 ? null : res.headers.get("content-length"));
  const total = Number(declared);
  const sizeBytes = Number.isInteger(total) && total > 0 ? total : null;
  if (sizeBytes !== null && sizeBytes > MAX_ATTACHMENT_BYTES) return { type: null, sizeBytes };
  const bytes = new Uint8Array(await res.arrayBuffer()).slice(0, SNIFF_BYTES);
  return { type: sniffFileType(bytes), sizeBytes };
}

/** `inspectFile` for a vision picture, which is a JPEG, PNG or WebP of at most 5 MB. */
export async function inspectImage(
  path: string,
): Promise<ImageType | "other" | "too_large" | null> {
  const file = await inspectFile(path);
  if (!file) return null;
  if (file.sizeBytes !== null && file.sizeBytes > MAX_IMAGE_BYTES) return "too_large";
  return file.type && file.type !== "application/pdf" ? file.type : "other";
}

const LIST_PAGE = 100;
const DOWNLOAD_LIMIT_MS = 20_000;

/** The whole stored object; null when it doesn't exist or is over `maxBytes`. */
export async function downloadFile(path: string, maxBytes: number): Promise<Uint8Array | null> {
  const c = config();
  const res = await call(
    `/object/authenticated/${c.bucket}/${encodePath(path)}`,
    { method: "GET", signal: AbortSignal.timeout(DOWNLOAD_LIMIT_MS) },
    c,
  );
  if (res.status === 400 || res.status === 404) return null;
  if (!res.ok) failed(res, "download");
  if (Number(res.headers.get("content-length") ?? "0") > maxBytes) {
    await res.body?.cancel();
    return null;
  }
  const bytes = await res.arrayBuffer().catch(() => failed(res, "download"));
  return bytes.byteLength > maxBytes ? null : new Uint8Array(bytes);
}

export interface StoredFile {
  path: string;
  /** The later of created and last changed, in ms; null when Storage doesn't say. */
  changedAt: number | null;
}

interface ListedEntry {
  name: string;
  /** A subfolder is listed without an id or dates. */
  id: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

function changedAt(entry: ListedEntry): number | null {
  const created = Date.parse(entry.created_at ?? "");
  const updated = Date.parse(entry.updated_at ?? "");
  if (Number.isNaN(created)) return null;
  return Number.isNaN(updated) ? created : Math.max(created, updated);
}

/** Every object under a folder, its subfolders included; null when listing fails. */
async function listFolder(folder: string, c: StorageConfig): Promise<StoredFile[] | null> {
  const files: StoredFile[] = [];
  for (let offset = 0; ; offset += LIST_PAGE) {
    const res = await call(
      `/object/list/${c.bucket}`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          prefix: folder,
          limit: LIST_PAGE,
          offset,
          sortBy: { column: "name", order: "asc" },
        }),
      },
      c,
    ).catch(() => null);
    if (!res?.ok) return null;
    const entries = (await res.json().catch(() => null)) as ListedEntry[] | null;
    if (!Array.isArray(entries)) return null;
    for (const entry of entries) {
      const path = `${folder}/${entry.name}`;
      if (entry.id) {
        files.push({ path, changedAt: changedAt(entry) });
        continue;
      }
      const inside = await listFolder(path, c);
      if (inside === null) return null;
      files.push(...inside);
    }
    if (entries.length < LIST_PAGE) return files;
  }
}

/** The files under `{folder}/`; null when the list can't be read completely. */
export async function listFiles(folder: string): Promise<StoredFile[] | null> {
  if (!folder || !storageConfigured()) return null;
  return listFolder(folder, config());
}

/**
 * Removes everything under `{folder}/`, also files no record points at (an
 * upload that was never saved). Failures are logged, never thrown; false when
 * something may be left.
 */
export async function removeFolder(folder: string): Promise<boolean> {
  if (!folder || !storageConfigured()) return true;
  const files = await listFiles(folder);
  if (files === null) {
    logger.warn("storage_list_failed", { outcome: "remove_folder" });
    return false;
  }
  return removeObjects(files.map((f) => f.path));
}

/**
 * Removes objects; failures are logged, never thrown (the record is already gone). False
 * when something may be left.
 */
export async function removeObjects(paths: string[]): Promise<boolean> {
  if (paths.length === 0 || !storageConfigured()) return true;
  const c = config();
  let removed = true;
  for (let i = 0; i < paths.length; i += LIST_PAGE) {
    const batch = paths.slice(i, i + LIST_PAGE);
    const res = await call(
      `/object/${c.bucket}`,
      {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ prefixes: batch }),
      },
      c,
    ).catch(() => null);
    if (!res?.ok) {
      removed = false;
      logger.warn("storage_remove_failed", { count: batch.length });
    }
  }
  return removed;
}
