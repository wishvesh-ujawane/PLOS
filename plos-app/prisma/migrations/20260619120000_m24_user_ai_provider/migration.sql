-- ADL #34 (2026-06-19): per-user AI provider override.
-- NULL = use server default chain. Otherwise: ollama | gemini | openai | anthropic | groq.
ALTER TABLE "User" ADD COLUMN "aiProvider" TEXT;
