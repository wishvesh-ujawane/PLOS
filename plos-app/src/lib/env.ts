import { z } from "zod";

/**
 * Server-only env validation. Import only from server code.
 * Throws at boot if required vars are missing.
 */
const serverSchema = z.object({
  DATABASE_URL: z.string().url(),
  DIRECT_URL: z.string().url().optional(),
  NEXTAUTH_SECRET: z.string().min(16),
  NEXTAUTH_URL: z.string().url().optional(),

  RESEND_API_KEY: z.string().optional().default(""),
  EMAIL_FROM: z.string().optional().default("PLOS <onboarding@resend.dev>"),

  DEFAULT_AI_PROVIDER: z.string().default("gemini"),
  DEFAULT_AI_MODEL: z.string().default("gemini-flash-latest"),
  AI_FALLBACK_CHAIN: z.string().optional().default(""),

  GEMINI_API_KEY: z.string().optional().default(""),
  OPENAI_API_KEY: z.string().optional().default(""),
  ANTHROPIC_API_KEY: z.string().optional().default(""),
  OLLAMA_BASE_URL: z.string().optional().default(""),
  GROQ_API_KEY: z.string().optional().default(""),

  DAILY_GEMINI_CALL_BUDGET: z.coerce.number().int().positive().default(800),
  RPM_BUDGET: z.coerce.number().int().positive().default(12),

  CRON_SECRET: z.string().min(8).optional().default("dev-cron-secret"),
  PERSONA_SEED_DIR: z.string().default("prisma/personas"),

  // Supabase JS client (public, safe to expose)
  NEXT_PUBLIC_SUPABASE_URL: z.string().url().optional().default(""),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().optional().default(""),

  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
});

const parsed = serverSchema.safeParse(process.env);
if (!parsed.success) {
  // eslint-disable-next-line no-console
  console.error("Invalid environment variables:", parsed.error.flatten().fieldErrors);
  throw new Error("Invalid environment variables. See .env.example.");
}

export const env = parsed.data;
