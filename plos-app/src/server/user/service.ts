import "server-only";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import type { MeUpdateInput } from "@/lib/validations/user";
import { publicUserSelect, toPublicUser, type PublicUser } from "./public-user";

export async function getMe(userId: string): Promise<PublicUser> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: publicUserSelect });
  if (!user) throw new AppError("NOT_FOUND");
  return toPublicUser(user);
}

/** Updates profile and settings fields (API §7.2). Blank names are stored as `null`. */
export async function updateMe(userId: string, input: MeUpdateInput): Promise<PublicUser> {
  const blankToNull = (value: string | null | undefined) =>
    value === undefined ? undefined : value?.trim() ? value.trim() : null;

  const user = await prisma.user.update({
    where: { id: userId },
    data: {
      firstName: blankToNull(input.firstName),
      lastName: blankToNull(input.lastName),
      theme: input.theme,
      quietStartMin: input.quietStartMin,
      quietEndMin: input.quietEndMin,
      aiLearnFromJournal: input.aiLearnFromJournal,
      secondIncomeTarget: input.secondIncomeTarget,
      workModeByWeekday: input.workModeByWeekday,
    },
    select: publicUserSelect,
  });
  return toPublicUser(user);
}

/** F1: the AI model the owner chose in Settings, or null for the server default. */
export async function getAiModel(userId: string): Promise<string | null> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { aiModel: true } });
  return user?.aiModel ?? null;
}

export async function setAiModel(userId: string, model: string | null): Promise<void> {
  await prisma.user.update({ where: { id: userId }, data: { aiModel: model } });
}
