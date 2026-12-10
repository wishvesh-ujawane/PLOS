import "server-only";
import { addDays, diffDays, toDbDate, todayIst } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import type { FeedbackCreateInput } from "@/lib/validations/task";

/**
 * Snooze / "not relevant" for ranked candidates (API §7.5, DATABASE §9.7).
 * The Board (Phase 8) leaves out candidates with active feedback.
 */
export const NOT_RELEVANT_DAYS = 14;
const MAX_SNOOZE_DAYS = 366;

export async function addFeedback(
  userId: string,
  input: FeedbackCreateInput,
  today = todayIst(),
): Promise<{ id: string }> {
  let until = addDays(today, NOT_RELEVANT_DAYS);
  if (input.kind === "SNOOZE") {
    const days = diffDays(today, input.untilDate!);
    if (days < 1 || days > MAX_SNOOZE_DAYS) {
      throw new AppError("VALIDATION_FAILED", "Snooze until a day after today, within a year.", {
        fields: { untilDate: "Snooze until a day after today, within a year." },
      });
    }
    until = input.untilDate!;
  }
  const row = await prisma.rankingFeedback.create({
    data: {
      userId,
      candidateKey: input.candidateKey,
      kind: input.kind,
      untilDate: toDbDate(until),
    },
    select: { id: true },
  });
  return { id: row.id };
}

export async function removeFeedback(userId: string, id: string): Promise<null> {
  const { count } = await prisma.rankingFeedback.deleteMany({ where: { id, userId } });
  if (count === 0) throw new AppError("NOT_FOUND", "This feedback doesn't exist.");
  return null;
}
