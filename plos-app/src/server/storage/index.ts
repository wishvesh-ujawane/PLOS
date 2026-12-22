import "server-only";
import { env } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { MAX_IMAGE_BYTES, SNIFF_BYTES, sniffImageType, type ImageType } from "./sniff";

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
    throw new AppError("STORAGE_FAILED", "Image uploads aren't set up on this server yet.");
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
    throw new AppError("STORAGE_FAILED", "Couldn't reach image storage. Try again.");
  }
}

function failed(res: Response, action: string): never {
  logger.error("storage_failed", { outcome: action, status: res.status });
  throw new AppError("STORAGE_FAILED", "Image storage didn't respond as expected. Try again.");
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

/**
 * The stored object's real type from its first bytes; null if it doesn't
 * exist. Used before a path is saved on a record. The signed upload URL can't
 * cap the size, so the stored size is checked here too (API §4: images ≤ 5 MB).
 */
export async function inspectImage(
  path: string,
): Promise<ImageType | "other" | "too_large" | null> {
  const c = config();
  const res = await call(
    `/object/authenticated/${c.bucket}/${encodePath(path)}`,
    { method: "GET", headers: { range: `bytes=0-${SNIFF_BYTES - 1}` } },
    c,
  );
  if (res.status === 400 || res.status === 404) return null;
  if (!res.ok) failed(res, "inspect");
  // "bytes 0-15/123456" for a ranged reply; the whole body's length otherwise.
  const total = Number(
    res.headers.get("content-range")?.split("/")[1] ?? res.headers.get("content-length"),
  );
  if (Number.isFinite(total) && total > MAX_IMAGE_BYTES) return "too_large";
  const bytes = new Uint8Array(await res.arrayBuffer()).slice(0, SNIFF_BYTES);
  return sniffImageType(bytes) ?? "other";
}

const LIST_PAGE = 100;

/** Every object path under a folder, its subfolders included; null when listing fails. */
async function listFolder(folder: string, c: StorageConfig): Promise<string[] | null> {
  const paths: string[] = [];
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
    // A subfolder is listed as an entry without an id.
    const entries = (await res.json()) as Array<{ name: string; id: string | null }>;
    for (const entry of entries) {
      const path = `${folder}/${entry.name}`;
      if (entry.id) {
        paths.push(path);
        continue;
      }
      const inside = await listFolder(path, c);
      if (inside === null) return null;
      paths.push(...inside);
    }
    if (entries.length < LIST_PAGE) return paths;
  }
}

/**
 * Removes everything under `{folder}/`, also files no record points at (an
 * upload that was never saved). Failures are logged, never thrown.
 */
export async function removeFolder(folder: string): Promise<void> {
  if (!folder || !storageConfigured()) return;
  const paths = await listFolder(folder, config());
  if (paths === null) {
    logger.warn("storage_list_failed", { outcome: "remove_folder" });
    return;
  }
  for (let i = 0; i < paths.length; i += LIST_PAGE) {
    await removeObjects(paths.slice(i, i + LIST_PAGE));
  }
}

/** Removes objects; failures are logged, never thrown (the record is already gone). */
export async function removeObjects(paths: string[]): Promise<void> {
  if (paths.length === 0 || !storageConfigured()) return;
  const c = config();
  const res = await call(
    `/object/${c.bucket}`,
    {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ prefixes: paths }),
    },
    c,
  ).catch(() => null);
  if (!res?.ok) logger.warn("storage_remove_failed", { count: paths.length });
}
