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

const serverSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  VERCEL: optionalText,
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

  // AI (v2: Portkey only, PRD D5; v1 providers kept until Phase 10)
  AI_PROVIDER: z.enum(["portkey", "fake"]).optional(),
  PORTKEY_API_KEY: optionalText,
  PORTKEY_BASE_URL: z.string().url().optional(),
  PORTKEY_CONFIG_ID: optionalText,
  AI_MODEL_SMALL: optionalText,
  AI_MODEL_LARGE: optionalText,
  DEFAULT_AI_PROVIDER: optionalText,
  AI_FALLBACK_CHAIN: optionalText,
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
  GROQ_API_KEY: optionalText,

  // Web Push and Storage (Phases 6 and 12)
  VAPID_PUBLIC_KEY: optionalText,
  VAPID_PRIVATE_KEY: optionalText,
  VAPID_SUBJECT: optionalText,
  SUPABASE_URL: z.string().url().optional(),
  SUPABASE_SERVICE_ROLE_KEY: optionalText,
  STORAGE_BUCKET: optionalText,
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
