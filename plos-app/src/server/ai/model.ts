import "server-only";
import { AppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import type { AiModelInput } from "@/lib/validations/ai";
import { getAiModel, setAiModel } from "@/server/user/service";
import { checkModel, defaultModel, isAiConfigured } from "./gateway";
import { AiError } from "./types";

/**
 * Settings → AI model (IMPLEMENTATION-PLAN F1). The saved slug overrides
 * `AI_MODEL` for this owner; keys stay in Portkey. A new slug is saved only
 * after a short test call answers, so a typo never breaks the AI features.
 */
export interface AiModelDto {
  /** The owner's choice, or null for the default. */
  model: string | null;
  /** `AI_MODEL` on this server. */
  defaultModel: string | null;
  /** The model calls use now. */
  activeModel: string | null;
  configured: boolean;
}

export async function getModelSetting(userId: string): Promise<AiModelDto> {
  const model = await getAiModel(userId);
  const fallback = defaultModel();
  return {
    model,
    defaultModel: fallback,
    activeModel: model ?? fallback,
    configured: isAiConfigured(),
  };
}

export async function saveModelSetting(userId: string, input: AiModelInput): Promise<AiModelDto> {
  if (input.model !== null) {
    if (!isAiConfigured()) {
      throw new AppError(
        "AI_UNAVAILABLE",
        "AI isn't set up on this server, so the model can't be checked.",
      );
    }
    try {
      await checkModel(userId, input.model);
    } catch (error) {
      if (!(error instanceof AiError)) throw error;
      logger.warn("ai_model_check_failed", { userId, errorCode: error.code });
      throw new AppError("VALIDATION_FAILED", undefined, {
        fields: {
          model:
            "This model didn't answer, so the previous one stays. Check the slug in Portkey's Model Catalog.",
        },
      });
    }
  }
  await setAiModel(userId, input.model);
  return getModelSetting(userId);
}
