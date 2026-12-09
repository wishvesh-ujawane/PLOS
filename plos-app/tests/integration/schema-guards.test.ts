import { createPrismaClient } from "@/lib/prisma-client";
import { afterAll, describe, expect, it } from "vitest";

/**
 * Schema guards (DATABASE §14 and §17.1, IMPLEMENTATION-PLAN 2.5). Run in CI after
 * `prisma migrate deploy`; migration status and drift are separate CI steps.
 */
const prisma = createPrismaClient(process.env.DATABASE_URL ?? "");
afterAll(() => prisma.$disconnect());

/** Tables that are not user-owned (DATABASE §13) or are reshaped later (PD1). */
const NOT_USER_OWNED = new Set([
  "_prisma_migrations",
  "users",
  "rate_limits",
  // v1 child table; gains user_id when the Projects module is rebuilt (DATABASE §2).
  "SubTask",
]);
/** User-owned tables where the owner is optional (DATABASE §10; ai_usage is SET NULL). */
const OPTIONAL_OWNER = new Set(["job_runs", "ai_usage"]);
const USER_TABLES = new Set(["User", "users"]);
const USER_COLUMNS = ["userId", "user_id"];

async function publicTables(): Promise<string[]> {
  const rows = await prisma.$queryRaw<{ name: string }[]>`
    SELECT tablename AS name FROM pg_tables WHERE schemaname = 'public' ORDER BY 1`;
  return rows.map((row) => row.name);
}

describe("row-level security (DATABASE §14)", () => {
  it("is enabled on every public table", async () => {
    const rows = await prisma.$queryRaw<{ name: string }[]>`
      SELECT c.relname AS name
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND NOT c.relrowsecurity
      ORDER BY 1`;
    expect(rows.map((row) => row.name)).toEqual([]);
  });

  it("grants nothing to Supabase's anon and authenticated roles", async () => {
    const roles = await prisma.$queryRaw<{ name: string }[]>`
      SELECT rolname AS name FROM pg_roles WHERE rolname IN ('anon', 'authenticated')`;
    // CI creates both roles with Supabase's default grants so the REVOKEs are exercised.
    if (process.env.EXPECT_SUPABASE_ROLES === "1") expect(roles).toHaveLength(2);

    const grants = await prisma.$queryRaw<{ object: string; role: string }[]>`
      SELECT c.relname AS object, r.rolname AS role
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      CROSS JOIN pg_roles r
      WHERE n.nspname = 'public'
        AND r.rolname IN ('anon', 'authenticated')
        AND (
          (c.relkind IN ('r', 'p', 'v', 'm')
            AND has_table_privilege(r.oid, c.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER'))
          OR (c.relkind = 'S' AND has_sequence_privilege(r.oid, c.oid, 'USAGE, SELECT, UPDATE'))
        )
      ORDER BY 1, 2`;
    expect(grants).toEqual([]);
  });
});

describe("ownership (DATABASE §2 and §13)", () => {
  it("gives every user-owned table a cascading, indexed owner column", async () => {
    const tables = await publicTables();
    const columns = await prisma.$queryRaw<{ table: string; column: string; nullable: string }[]>`
      SELECT table_name AS "table", column_name AS "column", is_nullable AS nullable
      FROM information_schema.columns
      WHERE table_schema = 'public' AND column_name IN ('userId', 'user_id')`;
    const foreignKeys = await prisma.$queryRaw<
      { table: string; column: string; target: string; onDelete: string }[]
    >`
      SELECT cl.relname AS "table", a.attname AS "column", ref.relname AS target,
             con.confdeltype::text AS "onDelete"
      FROM pg_constraint con
      JOIN pg_class cl ON cl.oid = con.conrelid
      JOIN pg_namespace n ON n.oid = cl.relnamespace
      JOIN pg_class ref ON ref.oid = con.confrelid
      JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = con.conkey[1]
      WHERE con.contype = 'f' AND n.nspname = 'public' AND cardinality(con.conkey) = 1`;
    const leadingIndexColumns = await prisma.$queryRaw<{ table: string; column: string }[]>`
      SELECT t.relname AS "table", a.attname AS "column"
      FROM pg_index i
      JOIN pg_class t ON t.oid = i.indrelid
      JOIN pg_namespace n ON n.oid = t.relnamespace
      JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = i.indkey[0]
      WHERE n.nspname = 'public'`;

    const problems: string[] = [];
    for (const table of tables) {
      if (NOT_USER_OWNED.has(table)) continue;
      const owner = columns.find((c) => c.table === table && USER_COLUMNS.includes(c.column));
      if (!owner) {
        problems.push(`${table}: no user_id column`);
        continue;
      }
      if (owner.nullable !== "NO" && !OPTIONAL_OWNER.has(table)) {
        problems.push(`${table}.${owner.column}: nullable`);
      }
      const fk = foreignKeys.find((f) => f.table === table && f.column === owner.column);
      if (!fk || !USER_TABLES.has(fk.target)) {
        problems.push(`${table}.${owner.column}: no foreign key to users`);
      } else if (fk.onDelete !== "c" && !OPTIONAL_OWNER.has(table)) {
        problems.push(`${table}.${owner.column}: foreign key doesn't cascade`);
      }
      if (!leadingIndexColumns.some((i) => i.table === table && i.column === owner.column)) {
        problems.push(`${table}.${owner.column}: no index starting with it`);
      }
    }
    expect(problems).toEqual([]);
  });
});
