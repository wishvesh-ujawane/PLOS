-- F1: the AI model chosen in Settings → AI model (a Portkey model-catalog slug).
-- NULL means the server's AI_MODEL is used.
ALTER TABLE "users" ADD COLUMN "ai_model" TEXT;

ALTER TABLE "users" ADD CONSTRAINT "users_ai_model_check" CHECK ("ai_model" IS NULL OR char_length("ai_model") BETWEEN 3 AND 120);