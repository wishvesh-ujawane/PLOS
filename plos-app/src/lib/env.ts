import "server-only";
import { z } from "zod";

/**
 * Server environment (ARCHITECTURE §11.2, API §12). The only module that may
 * read `process.env` on the server; browser code uses `./env-public`.
 *
 * Variables are validated once, on first import. v2 variables that later phases
 * make mandatory are optional until then. v1 variables stay optional *without*
 * defaults so code that checks whether a variable is set keeps its behaviour.
 */
const optionalText = z.string().trim().min(1).optional();

const serverSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    VERCEL: optionalText,
    /** Set by Vercel: `production`, `preview` (stage) or `development`. */
    VERCEL_ENV: z.enum(["production", "preview", "development"]).optional(),
    VERCEL_GIT_COMMIT_SHA: optionalText,
    /** Shows the `/_design` component page in a production build (CI E2E only). */
    ENABLE_DESIGN_PAGE: z.enum(["0", "1"]).optional(),

    // Database
    DATABASE_URL: z.string().url(),
    DIRECT_URL: z.string().url().optional(),

    // App
    APP_URL: z.string().url().optional(),
    APP_SECRET: z.string().min(32).optional(),
    CRON_SECRET: z.string().min(16).optional(),

    // Email
    RESEND_API_KEY: optionalText,
    EMAIL_FROM: optionalText,

    // AI (PRD D5): "portkey" hosted, "fake" in tests; the other adapters are kept but unused
    AI_PROVIDER: z.enum(["portkey", "fake"]).optional(),
    PORTKEY_API_KEY: optionalText,
    PORTKEY_BASE_URL: z.string().url().optional(),
    PORTKEY_CONFIG_ID: optionalText,
    AI_MODEL: optionalText,
    OLLAMA_BASE_URL: optionalText,
    OLLAMA_MODEL: optionalText,
    OLLAMA_KEEP_ALIVE: optionalText,
    OLLAMA_NUM_CTX: optionalText,
    GEMINI_API_KEY: optionalText,
    GEMINI_MODEL: optionalText,
    OPENAI_API_KEY: optionalText,
    OPENAI_MODEL: optionalText,
    OPENAI_BASE_URL: optionalText,
    ANTHROPIC_API_KEY: optionalText,
    ANTHROPIC_MODEL: optionalText,

    // Web Push and Storage (Phases 6 and 12)
    VAPID_PUBLIC_KEY: optionalText,
    VAPID_PRIVATE_KEY: optionalText,
    VAPID_SUBJECT: optionalText,
    SUPABASE_URL: z.string().url().optional(),
    SUPABASE_SERVICE_ROLE_KEY: optionalText,
    STORAGE_BUCKET: optionalText,

    // Android app (R3): Firebase service account for server-sent notifications (API §10.6)
    FCM_PROJECT_ID: optionalText,
    FCM_CLIENT_EMAIL: optionalText,
    FCM_PRIVATE_KEY: optionalText,
    /** Read-only GitHub token (this repo, Contents: read) for the app's update check (API §10.7). */
    GITHUB_RELEASES_TOKEN: optionalText,
  })
  .superRefine((e, ctx) => {
    // ARCHITECTURE §11.2: the production deployment refuses to start half-configured.
    // Without these, password-reset links, planner tokens and scheduled jobs fail later.
    if (e.VERCEL_ENV !== "production") return;
    const fail = (path: string, message: string) =>
      ctx.addIssue({ code: "custom", path: [path], message });
    if (!e.APP_URL) fail("APP_URL", "Required in production.");
    else if (!e.APP_URL.startsWith("https://")) fail("APP_URL", "Use https:// in production.");
    if (!e.APP_SECRET) fail("APP_SECRET", "Required in production.");
    if (!e.CRON_SECRET) fail("CRON_SECRET", "Required in production.");
    if (e.AI_PROVIDER === "fake") fail("AI_PROVIDER", "The fake provider is for tests only.");
    if (e.ENABLE_DESIGN_PAGE === "1") fail("ENABLE_DESIGN_PAGE", "Test-only page.");
  });

export type ServerEnv = z.infer<typeof serverSchema>;

/** Parses an environment object. Exported for tests; app code uses `env`. */
export function parseServerEnv(source: Record<string, string | undefined>): ServerEnv {
  // Blank values (common in hosting dashboards) count as unset.
  const cleaned = Object.fromEntries(
    Object.entries(source).filter(([, value]) => value !== undefined && value.trim() !== ""),
  );
  const parsed = serverSchema.safeParse(cleaned);
  if (!parsed.success) {
    // Names only: values may be secrets.
    const names = Object.keys(parsed.error.flatten().fieldErrors).sort().join(", ");
    throw new Error(`Invalid or missing environment variables: ${names}. See .env.example.`);
  }
  return parsed.data;
}

export const env: ServerEnv = parseServerEnv(process.env);
