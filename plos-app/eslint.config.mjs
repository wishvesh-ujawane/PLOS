import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import prettier from "eslint-config-prettier/flat";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // AGENTS.md §9: no `any`; `@ts-expect-error` only with a reason; no `@ts-ignore`.
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/ban-ts-comment": [
        "error",
        { "ts-expect-error": "allow-with-description", "ts-ignore": true },
      ],
      // AGENTS.md §11: model output and user content are never rendered as HTML.
      "react/no-danger": "error",
      // AGENTS.md §5.1: no console debugging in commits.
      "no-console": ["error", { allow: ["warn", "error"] }],
      // AGENTS.md §11 / ARCHITECTURE §11.2: environment only through src/lib/env*.ts.
      "no-restricted-properties": [
        "error",
        {
          object: "process",
          property: "env",
          message: "Read environment variables through @/lib/env (server) or @/lib/env-public.",
        },
      ],
    },
  },
  {
    // The env modules themselves, plus build/test tooling outside the app.
    files: [
      "src/lib/env.ts",
      "src/lib/env-public.ts",
      "*.config.*",
      "prisma/**",
      "e2e/**",
      "tests/**",
      "scripts/**",
    ],
    rules: { "no-restricted-properties": "off" },
  },
  {
    // Command-line maintenance scripts and seeds report progress on stdout.
    files: ["scripts/**", "prisma/seed.ts", "e2e/**"],
    rules: { "no-console": "off" },
  },
  {
    // Playwright fixtures call `use()`, which is not a React hook.
    files: ["e2e/**"],
    rules: { "react-hooks/rules-of-hooks": "off" },
  },
  {
    // TEMPORARY (IMPLEMENTATION-PLAN Phase 1 note): React Compiler rules report v1
    // components that are rebuilt in Phases 4–6. They stay visible as warnings; each
    // module's rebuild must leave zero warnings, and they return to "error" by Phase 14.
    rules: {
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/purity": "warn",
      "react-hooks/static-components": "warn",
    },
  },
  // Must stay last: turns off stylistic rules that Prettier owns.
  prettier,
  globalIgnores([
    ".next/**",
    "src/generated/**",
    "out/**",
    "build/**",
    "coverage/**",
    "playwright-report/**",
    "test-results/**",
    "blob-report/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
