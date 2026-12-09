import "server-only";
import type { WorkMode } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import type { RoutineInput } from "@/lib/validations/onboarding";
import { ensureStarterRoutine } from "@/server/planning/service";
import { publicUserSelect, toPublicUser, type PublicUser } from "@/server/user/public-user";
import { routineChanges, routineProblem, type ExistingBlock } from "./routine";

/**
 * Onboarding (PRD FR-ONB-01, API §7.2, §7.19). Days already planned keep
 * their own copy of the blocks (FR-PLN-03); only the templates change.
 */
export async function saveRoutine(
  userId: string,
  input: RoutineInput,
): Promise<{ user: PublicUser }> {
  const problem = routineProblem(input);
  if (problem) throw new AppError("VALIDATION_FAILED", undefined, { fields: problem });
  const user = await prisma.$transaction(async (tx) => {
    await ensureStarterRoutine(userId, tx);
    const rows = await tx.templateBlock.findMany({
      where: { userId },
      select: { id: true, workMode: true, startMin: true, endMin: true, kind: true },
    });
    const existing: Record<WorkMode, ExistingBlock[]> = {
      WFH: [],
      WFO: [],
      SATURDAY: [],
      SUNDAY: [],
    };
    for (const row of rows) existing[row.workMode].push(row);
    for (const change of routineChanges(input, existing)) {
      await tx.templateBlock.deleteMany({
        where: { userId, workMode: change.workMode, id: { notIn: change.keepIds } },
      });
      await tx.templateBlock.createMany({
        data: change.create.map((b) => ({
          userId,
          workMode: change.workMode,
          ...b,
          locked: false,
        })),
      });
    }
    return tx.user.update({
      where: { id: userId },
      data: { quietStartMin: input.quietStartMin, quietEndMin: input.quietEndMin },
      select: publicUserSelect,
    });
  });
  return { user: toPublicUser(user) };
}

/** Marks onboarding done (the first time only); the wizard can still be opened again later. */
export async function completeOnboarding(
  userId: string,
  now = new Date(),
): Promise<{ user: PublicUser }> {
  await prisma.user.updateMany({
    where: { id: userId, onboardedAt: null },
    data: { onboardedAt: now },
  });
  const user = await prisma.user.findUnique({ where: { id: userId }, select: publicUserSelect });
  if (!user) throw new AppError("NOT_FOUND");
  return { user: toPublicUser(user) };
}
