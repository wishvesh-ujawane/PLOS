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

  // AI providers
  //   ADL #21 (2026-06-14): Ollama is the default for local dev.
  //   ADL #32 (2026-06-15): briefly collapsed to Ollama-only.
  //   ADL #34 (2026-06-19): cloud providers reinstated for hosted environments
  //     (Vercel can't reach localhost). Local dev defaults remain Ollama;
  //     hosted prod sets DEFAULT_AI_PROVIDER=gemini and configures cloud keys.
  //     Per-user override lives on User.aiProvider and overrides this chain.
  DEFAULT_AI_PROVIDER: z.string().default("ollama"),
  AI_FALLBACK_CHAIN: z.string().optional().default(""),

  OLLAMA_BASE_URL: z.string().optional().default("http://localhost:11434"),
  OLLAMA_MODEL: z.string().optional().default("llama3.1:8b"),

  GEMINI_API_KEY: z.string().optional().default(""),
  GEMINI_MODEL: z.string().optional().default("gemini-2.0-flash"),

  OPENAI_API_KEY: z.string().optional().default(""),
  OPENAI_MODEL: z.string().optional().default("gpt-4o-mini"),
  OPENAI_BASE_URL: z.string().optional().default("https://api.openai.com/v1"),

  ANTHROPIC_API_KEY: z.string().optional().default(""),
  ANTHROPIC_MODEL: z.string().optional().default("claude-3-5-haiku-latest"),

  GROQ_API_KEY: z.string().optional().default(""),

  RPM_BUDGET: z.coerce.number().int().positive().default(12),

  CRON_SECRET: z.string().min(8).optional().default("dev-cron-secret"),
  // ADL #36 (2026-06-19): admin password-reset bearer token. Required only
  // in production; absence in dev/test silently no-ops the gate.
  RESET_SECRET: z.string().optional().default(""),
  PERSONA_SEED_DIR: z.string().default("prisma/personas"),

  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
});

const parsed = serverSchema.safeParse(process.env);
if (!parsed.success) {
  // eslint-disable-next-line no-console
  console.error("Invalid environment variables:", parsed.error.flatten().fieldErrors);
  throw new Error("Invalid environment variables. See .env.example.");
}

export const env = parsed.data;
