import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/**
 * Unit tests for the app's pure logic (ARCHITECTURE §15): sync engine,
 * reminders, API client, update check. They run in Node, so code under test
 * takes its storage and network as parameters instead of importing native modules.
 */
export default defineConfig({
  resolve: {
    alias: {
      "~": fileURLToPath(new URL(".", import.meta.url)),
      "@": fileURLToPath(new URL("../plos-app/src", import.meta.url)),
      // Shared files resolve their packages from this project (see metro.config.js).
      zod: fileURLToPath(new URL("./node_modules/zod", import.meta.url)),
      "lucide-react": fileURLToPath(new URL("./tests/lucide-react.ts", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["lib/**/*.test.ts", "features/**/*.test.ts", "tests/**/*.test.ts"],
  },
});
