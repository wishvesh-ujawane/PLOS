import "server-only";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { MAX_GOAL_CRITERIA, type CriterionUpdateInput } from "@/lib/validations/goal";
import { toCriterionDto, type GoalCriterionDto } from "./service";

/**
 * Goal criteria (PRD FR-GOL-03, API §7.6, IMPLEMENTATION-PLAN F7): what has to
 * be true for a goal to be done, each ticked met or open. A change counts as
 * activity on the goal, so `goals.updated_at` moves with it (stale-goal nudge,
 * ranking refresh).
 */
const CRITERION_NOT_FOUND = "This criterion doesn't exist.";

export async function addCriterion(
  userId: string,
  goalId: string,
  text: string,
): Promise<GoalCriterionDto> {
  const goal = await prisma.goal.findFirst({
    where: { id: goalId, userId },
    select: { _count: { select: { criteria: true } } },
  });
  if (!goal) throw new AppError("NOT_FOUND", "This goal doesn't exist.");
  if (goal._count.criteria >= MAX_GOAL_CRITERIA) {
    const message = `A goal can have at most ${MAX_GOAL_CRITERIA} criteria.`;
    throw new AppError("VALIDATION_FAILED", message, { fields: { text: message } });
  }
  const last = await prisma.goalCriterion.findFirst({
    where: { goalId },
    orderBy: { sortOrder: "desc" },
    select: { sortOrder: true },
  });
  const [criterion] = await prisma.$transaction([
    prisma.goalCriterion.create({
      data: { userId, goalId, text, sortOrder: last ? last.sortOrder + 1 : 0 },
    }),
    prisma.goal.update({ where: { id: goalId }, data: { updatedAt: new Date() } }),
  ]);
  return toCriterionDto(criterion);
}

export async function updateCriterion(
  userId: string,
  id: string,
  input: CriterionUpdateInput,
): Promise<GoalCriterionDto> {
  const current = await prisma.goalCriterion.findFirst({ where: { id, userId } });
  if (!current) throw new AppError("NOT_FOUND", CRITERION_NOT_FOUND);
  const metAt =
    input.met === undefined ? undefined : input.met ? (current.metAt ?? new Date()) : null;
  const [criterion] = await prisma.$transaction([
    prisma.goalCriterion.update({
      where: { id },
      data: {
        ...(input.text === undefined ? {} : { text: input.text }),
        ...(metAt === undefined ? {} : { metAt }),
      },
    }),
    prisma.goal.update({ where: { id: current.goalId }, data: { updatedAt: new Date() } }),
  ]);
  return toCriterionDto(criterion);
}

export async function deleteCriterion(userId: string, id: string): Promise<null> {
  const current = await prisma.goalCriterion.findFirst({
    where: { id, userId },
    select: { goalId: true },
  });
  if (!current) throw new AppError("NOT_FOUND", CRITERION_NOT_FOUND);
  await prisma.$transaction([
    prisma.goalCriterion.deleteMany({ where: { id, userId } }),
    prisma.goal.update({ where: { id: current.goalId }, data: { updatedAt: new Date() } }),
  ]);
  return null;
}
