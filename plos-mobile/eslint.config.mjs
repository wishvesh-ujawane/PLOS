import { defineConfig, globalIgnores } from "eslint/config";
import expo from "eslint-config-expo/flat.js";
import prettier from "eslint-config-prettier/flat";

/**
 * What this app may import from the web app (ARCHITECTURE §19.3): validators
 * and pure rules as values, response shapes as types only. Everything else
 * under `@/` (plos-app/src) is refused, so server code, web components and web
 * hooks can never reach the bundle.
 */
const SHARED_VALUE_IMPORTS = [
  "validations/*",
  "dates",
  "money",
  "tasks",
  "planning",
  "habits",
  "goals",
  "health",
  "reviews",
  "learning",
  "projects",
  "businesses",
  "relations",
  "focus",
  "chat",
  "tiptap",
  "pillars",
  "notifications",
  "errors",
  "mobile-client",
  "notes",
  "note-format",
  "links",
];

const SHARED_TYPE_IMPORTS = "features/[^/]+/use-[^/]+";
// Pure plain-words text: Settings, approved by the owner 18 Dec 2026 (ADL #56), and what a
// proposal sets, approved 22 Dec 2026. The Library's form rules (what "To Library" fills
// in) are pure too (story C-06).
const SHARED_FEATURE_TEXT =
  "features/(data/health-text|metrics/metrics-text|approvals/proposal-facts|library/note-form)";
const sharedValues = SHARED_VALUE_IMPORTS.map((p) => p.replace("*", "[^/]+")).join("|");
// The TypeScript setup eslint-config-expo already registered; reused so the
// rules below, and the .mts script, get the same plugin instance and parser.
const typescript = expo.find((entry) => entry.plugins?.["@typescript-eslint"]);

const eslintConfig = defineConfig([
  ...expo,
  {
    files: ["**/*.ts", "**/*.tsx", "**/*.mts"],
    plugins: { "@typescript-eslint": typescript.plugins["@typescript-eslint"] },
    languageOptions: typescript.languageOptions,
    rules: {
      // AGENTS.md §9: no `any`; `@ts-expect-error` only with a reason; no `@ts-ignore`.
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/ban-ts-comment": [
        "error",
        { "ts-expect-error": "allow-with-description", "ts-ignore": true },
      ],
      // AGENTS.md §5.1: no console debugging in commits.
      "no-console": ["error", { allow: ["warn", "error"] }],
      // AGENTS.md §11: nothing is read from the environment at run time; build
      // values arrive through app.config.ts.
      "no-restricted-properties": [
        "error",
        { object: "process", property: "env", message: "Use the build values in app.config.ts." },
      ],
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              regex: `^@/(?!lib/(${sharedValues})$)(?!${SHARED_FEATURE_TEXT}$)(?!${SHARED_TYPE_IMPORTS}$)`,
              message:
                "Only the validators and pure rules listed in ARCHITECTURE §19.3 may be imported from plos-app.",
            },
            {
              regex: `^@/${SHARED_TYPE_IMPORTS}$`,
              allowTypeImports: true,
              message: "Import the web app's response shapes as types only (ARCHITECTURE §19.3).",
            },
            {
              regex: "(^|/)plos-app/",
              message: "Import shared code through the @/ alias (ARCHITECTURE §19.3).",
            },
          ],
        },
      ],
    },
  },
  {
    // Build configuration reads the build environment.
    files: ["*.config.*"],
    rules: { "no-restricted-properties": "off" },
  },
  // Must stay last: turns off stylistic rules that Prettier owns.
  prettier,
  globalIgnores([
    "node_modules/**",
    ".expo/**",
    "dist/**",
    "android/**",
    "ios/**",
    "expo-env.d.ts",
  ]),
]);

export default eslintConfig;
