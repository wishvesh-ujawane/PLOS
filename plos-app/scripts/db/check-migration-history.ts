/**
 * Refuses a database this repo didn't create, before `prisma migrate deploy` runs
 * (ARCHITECTURE §16.2, IMPLEMENTATION-PLAN PD4). Used by CI's production migration job.
 *
 *   npx tsx scripts/db/check-migration-history.ts     (reads DIRECT_URL, else DATABASE_URL)
 *
 * OK:     an empty database, or one whose migration history only has migrations from
 *         prisma/migrations (some may still be pending).
 * Refuse: migrations that aren't in this repo (the v1 production database), or tables
 *         without any migration history. Prints names and counts only, never the URL.
 */
import { readdirSync } from "node:fs";
import path from "node:path";
import { createPrismaClient } from "../../src/lib/prisma-client";

const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
if (!url) {
  console.error("Set DIRECT_URL (or DATABASE_URL).");
  process.exit(2);
}

const migrationsDir = path.join(process.cwd(), "prisma", "migrations");
const local = new Set(
  readdirSync(migrationsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name),
);

const prisma = createPrismaClient(url);

async function check(): Promise<{ ok: boolean; message: string }> {
  const [history] = await prisma.$queryRaw<{ present: boolean }[]>`
    SELECT to_regclass('public._prisma_migrations') IS NOT NULL AS present`;
  if (!history?.present) {
    const [tables] = await prisma.$queryRaw<{ n: bigint }[]>`
      SELECT count(*) AS n FROM information_schema.tables WHERE table_schema = 'public'`;
    const n = Number(tables?.n ?? 0);
    return n === 0
      ? { ok: true, message: "Empty database: every migration will be applied." }
      : { ok: false, message: `${n} tables but no migration history: not this app's database.` };
  }
  const rows = await prisma.$queryRaw<{ migration_name: string }[]>`
    SELECT migration_name FROM _prisma_migrations WHERE rolled_back_at IS NULL`;
  const unknown = rows.map((r) => r.migration_name).filter((name) => !local.has(name));
  if (unknown.length > 0) {
    return {
      ok: false,
      message: `${unknown.length} applied migration(s) aren't in this repo (first: ${unknown[0]}): not this app's database.`,
    };
  }
  const pending = [...local].filter((name) => !rows.some((r) => r.migration_name === name));
  return {
    ok: true,
    message: `Known history: ${rows.length} applied, ${pending.length} pending of ${local.size}.`,
  };
}

check()
  .then(async ({ ok, message }) => {
    await prisma.$disconnect();
    if (ok) {
      console.log(message);
    } else {
      console.error(`Refusing to migrate. ${message} Nothing was changed.`);
      process.exit(1);
    }
  })
  .catch(async (err: unknown) => {
    await prisma.$disconnect().catch(() => undefined);
    console.error(
      `Couldn't read the migration history (${err instanceof Error ? err.name : "error"}).`,
    );
    process.exit(1);
  });
