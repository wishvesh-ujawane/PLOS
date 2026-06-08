import path from "node:path";
import { defineConfig } from "prisma/config";

/**
 * Prisma 6+ config (replaces the deprecated `prisma` key in package.json).
 * Env vars (DATABASE_URL / DIRECT_URL) are loaded by the npm scripts in
 * package.json via `dotenv-cli` (`dotenv -e .env.local -- ...`).
 */
export default defineConfig({
  schema: path.resolve(__dirname, "prisma", "schema.prisma"),
  migrations: {
    seed: "tsx prisma/seed.ts",
  },
});
