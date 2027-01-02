/**
 * The part of Supabase Storage's REST API that PLOS uses (API §10.4), in memory, for the
 * files spec. The app's server signs, inspects and deletes; the browser PUTs and reads.
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { STORAGE_PORT } from "../helpers/paths";

export interface StoredObject {
  bytes: Buffer;
  type: string;
}

async function bodyOf(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}

function json(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

export async function startFakeStorage() {
  const objects = new Map<string, StoredObject>();

  async function handle(req: IncomingMessage, res: ServerResponse) {
    res.setHeader("access-control-allow-origin", "*");
    res.setHeader("access-control-allow-methods", "GET, PUT");
    res.setHeader("access-control-allow-headers", "content-type");
    if (req.method === "OPTIONS") return void res.writeHead(204).end();

    const path = decodeURIComponent(new URL(req.url ?? "/", "http://storage").pathname).replace(
      /^\/storage\/v1\/object\//,
      "",
    );
    const body = await bodyOf(req);
    const [first = "", second = ""] = path.split("/");

    if (first === "upload") {
      const key = path.replace(/^upload\/sign\//, "");
      if (req.method === "POST") return json(res, 200, { url: `/object/${path}?token=e2e` });
      objects.set(key, { bytes: body, type: req.headers["content-type"] ?? "" });
      return json(res, 200, { Key: key });
    }
    if (first === "sign" && req.method === "POST") {
      return json(res, 200, { signedURL: `/object/${path}?token=e2e` });
    }
    if (first === "sign" || first === "authenticated") {
      const found = objects.get(path.slice(first.length + 1));
      if (!found) return json(res, 404, { message: "Object not found" });
      // Inspecting asks for the first bytes; reading a file's text asks for all of it.
      const ranged = first === "authenticated" && req.headers.range !== undefined;
      const bytes = ranged ? found.bytes.subarray(0, 12) : found.bytes;
      res.writeHead(ranged ? 206 : 200, {
        "content-type": found.type,
        "content-length": bytes.length,
        ...(ranged ? { "content-range": `bytes 0-11/${found.bytes.length}` } : {}),
      });
      return void res.end(bytes);
    }
    if (req.method === "DELETE") {
      const { prefixes } = JSON.parse(body.toString()) as { prefixes: string[] };
      prefixes.forEach((name) => objects.delete(`${first}/${name}`));
      return json(res, 200, []);
    }
    if (first === "list" && second) return json(res, 200, []);
    return json(res, 404, { message: "Not faked" });
  }

  const server = createServer((req, res) => {
    handle(req, res).catch(() => json(res, 500, { message: "Fake storage failed" }));
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(STORAGE_PORT, "127.0.0.1", resolve);
  });
  return {
    objects,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
