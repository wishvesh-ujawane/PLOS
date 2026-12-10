/**
 * Backup helper (ARCHITECTURE §16.5, IMPLEMENTATION-PLAN 13.5): copies every
 * object in the private Storage bucket into a local folder, which the backup
 * workflow then encrypts together with the database dump. Runs on the GitHub
 * runner with Node 24 (`node scripts/backup-storage.ts <out-dir>`); nothing is
 * written anywhere else, and file contents are never printed.
 *
 * Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, STORAGE_BUCKET.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

interface ListedObject {
  name: string;
  /** Folders have no id. */
  id: string | null;
}

const PAGE = 100;

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

const base = `${required("SUPABASE_URL").replace(/\/$/, "")}/storage/v1`;
const key = required("SUPABASE_SERVICE_ROLE_KEY");
const bucket = required("STORAGE_BUCKET");
const headers = { authorization: `Bearer ${key}`, apikey: key };
const encodePath = (path: string) => path.split("/").map(encodeURIComponent).join("/");

async function list(prefix: string): Promise<string[]> {
  const files: string[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const res = await fetch(`${base}/object/list/${bucket}`, {
      method: "POST",
      headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify({
        prefix,
        limit: PAGE,
        offset,
        sortBy: { column: "name", order: "asc" },
      }),
    });
    if (!res.ok) throw new Error(`Listing failed with HTTP ${res.status}`);
    const page = (await res.json()) as ListedObject[];
    for (const item of page) {
      const path = prefix ? `${prefix}/${item.name}` : item.name;
      if (item.id === null) files.push(...(await list(path)));
      else files.push(path);
    }
    if (page.length < PAGE) return files;
  }
}

async function main(outDir: string): Promise<void> {
  const files = await list("");
  for (const path of files) {
    const res = await fetch(`${base}/object/authenticated/${bucket}/${encodePath(path)}`, {
      headers,
    });
    if (!res.ok) throw new Error(`Download failed with HTTP ${res.status}`);
    const target = join(outDir, ...path.split("/"));
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, new Uint8Array(await res.arrayBuffer()));
  }
  console.log(`Copied ${files.length} files from Storage.`);
}

const outDir = process.argv[2];
if (!outDir) throw new Error("Usage: node scripts/backup-storage.ts <out-dir>");
await main(outDir);
