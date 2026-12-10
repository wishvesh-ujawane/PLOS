import { PrismaPg } from "@prisma/adapter-pg";
import type { PoolConfig } from "pg";
import { PrismaClient } from "@/generated/prisma/client";

/**
 * Prisma 7 client factory (ARCHITECTURE §6.1): the `pg` driver adapter with a
 * small pool. Shared by the app (`@/lib/db`), integration tests, the seed and
 * the E2E setup, so every client is configured the same way. No `server-only`
 * import and no env module: callers pass the connection string.
 */
const DEFAULT_POOL_MAX = 3;
/** Parameters understood by Prisma 6's engine but not by `pg`. */
const PRISMA_ONLY_PARAMS = [
  "pgbouncer",
  "connection_limit",
  "pool_timeout",
  "statement_cache_size",
];

/**
 * Turns a Prisma-style URL into `pg` pool settings.
 * - `connection_limit` becomes the pool size (default 3).
 * - `sslmode=require` keeps Prisma 6's meaning: encrypted, certificate not
 *   verified (Supabase's CA isn't in Node's trust store). Use
 *   `sslmode=verify-full` with `NODE_EXTRA_CA_CERTS` for full verification.
 * - `channel_binding=require|prefer` turns on SCRAM-SHA-256-PLUS, which ties the
 *   login to this TLS connection, so a man in the middle can't relay it.
 *   `pg` ignores the URL parameter on its own (Neon URLs carry it).
 */
export function poolConfig(connectionString: string): PoolConfig {
  const url = new URL(connectionString);
  const limit = Number(url.searchParams.get("connection_limit"));
  const sslmode = url.searchParams.get("sslmode");
  const channelBinding = url.searchParams.get("channel_binding");
  for (const name of [...PRISMA_ONLY_PARAMS, "sslmode", "channel_binding"]) {
    url.searchParams.delete(name);
  }

  let ssl: PoolConfig["ssl"];
  if (sslmode === "verify-full" || sslmode === "verify-ca") ssl = { rejectUnauthorized: true };
  else if (sslmode === "require" || sslmode === "prefer" || sslmode === "no-verify") {
    ssl = { rejectUnauthorized: false };
  } else if (sslmode === "disable") ssl = false;
  const bind = Boolean(ssl) && (channelBinding === "require" || channelBinding === "prefer");

  return {
    connectionString: url.toString(),
    max: Number.isInteger(limit) && limit > 0 ? limit : DEFAULT_POOL_MAX,
    // Prisma 6 gave up connecting after 5 s; `pg` would wait forever.
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 10_000,
    ...(ssl === undefined ? {} : { ssl }),
    ...(bind ? { enableChannelBinding: true } : {}),
  };
}

export function createPrismaClient(
  connectionString: string,
  log: Array<"warn" | "error"> = ["error"],
): PrismaClient {
  return new PrismaClient({ adapter: new PrismaPg(poolConfig(connectionString)), log });
}
