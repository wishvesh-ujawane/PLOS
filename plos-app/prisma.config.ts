import { defineConfig } from "prisma/config";

/**
 * Prisma 7 CLI config (ARCHITECTURE §6.1). The CLI no longer reads `.env`
 * files: npm scripts load them with `dotenv-cli`, CI sets variables directly.
 * Migrations use the direct connection (`DIRECT_URL`) when it's set.
 * `prisma generate` needs no database, so the datasource is optional.
 */
const url = process.env.DIRECT_URL || process.env.DATABASE_URL;

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  ...(url ? { datasource: { url } } : {}),
});
