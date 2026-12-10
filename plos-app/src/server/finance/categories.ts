import "server-only";
import type { FinanceCategory } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import type {
  CategoryCreateInput,
  CategoryUpdateInput,
  NoteRuleCreateInput,
  NoteRuleUpdateInput,
} from "@/lib/validations/finance";

/**
 * Finance categories and source-name aliases (PRD FR-FIN-03, API §7.10). A
 * class change re-classifies only the rows whose class came from the category.
 */
const NOT_FOUND = "This category doesn't exist.";
const GOAL_NEEDS_TRANSFER = "Only a savings transfer category can fund a goal.";

export interface CategoryDto {
  id: string;
  name: string;
  class: FinanceCategory["class"];
  planLineKey: string | null;
  plannerGoalKey: string | null;
  archivedAt: string | null;
  updatedAt: string;
}

export function toCategoryDto(c: FinanceCategory): CategoryDto {
  return {
    id: c.id,
    name: c.name,
    class: c.class,
    planLineKey: c.planLineKey,
    plannerGoalKey: c.plannerGoalKey,
    archivedAt: c.archivedAt?.toISOString() ?? null,
    updatedAt: c.updatedAt.toISOString(),
  };
}

export async function ownedCategory(userId: string, id: string): Promise<FinanceCategory> {
  const category = await prisma.financeCategory.findFirst({ where: { id, userId } });
  if (!category) throw new AppError("NOT_FOUND", NOT_FOUND);
  return category;
}

export async function listCategories(userId: string): Promise<CategoryDto[]> {
  const rows = await prisma.financeCategory.findMany({
    where: { userId },
    orderBy: [{ archivedAt: { sort: "asc", nulls: "first" } }, { name: "asc" }],
  });
  return rows.map(toCategoryDto);
}

async function assertNameFree(userId: string, name: string, exceptId?: string) {
  const clash = await prisma.financeCategory.findFirst({
    where: {
      userId,
      name: { equals: name, mode: "insensitive" },
      ...(exceptId ? { NOT: { id: exceptId } } : {}),
    },
    select: { id: true },
  });
  if (clash) {
    throw new AppError("CONFLICT", "A category with this name already exists.", {
      fields: { name: "A category with this name already exists." },
    });
  }
}

export async function createCategory(
  userId: string,
  input: CategoryCreateInput,
): Promise<CategoryDto> {
  if (input.plannerGoalKey && input.class !== "SAVING_TRANSFER") {
    throw new AppError("VALIDATION_FAILED", GOAL_NEEDS_TRANSFER, {
      fields: { plannerGoalKey: GOAL_NEEDS_TRANSFER },
    });
  }
  await assertNameFree(userId, input.name);
  const category = await prisma.financeCategory.create({
    data: {
      userId,
      name: input.name,
      class: input.class,
      planLineKey: input.planLineKey ?? null,
      plannerGoalKey: input.plannerGoalKey ?? null,
    },
  });
  return toCategoryDto(category);
}

export async function updateCategory(
  userId: string,
  id: string,
  input: CategoryUpdateInput,
): Promise<CategoryDto & { reclassifiedCount: number }> {
  const current = await ownedCategory(userId, id);
  const nextClass = input.class ?? current.class;
  const nextGoal =
    input.plannerGoalKey === undefined ? current.plannerGoalKey : input.plannerGoalKey;
  if (nextGoal && nextClass !== "SAVING_TRANSFER") {
    throw new AppError("VALIDATION_FAILED", GOAL_NEEDS_TRANSFER, {
      fields: { plannerGoalKey: GOAL_NEEDS_TRANSFER },
    });
  }
  if (input.name && input.name !== current.name) await assertNameFree(userId, input.name, id);
  const { archived, ...fields } = input;
  const archivedAt =
    archived === undefined ? undefined : archived ? (current.archivedAt ?? new Date()) : null;

  return prisma.$transaction(async (tx) => {
    const category = await tx.financeCategory.update({
      where: { id },
      data: { ...fields, ...(archivedAt === undefined ? {} : { archivedAt }) },
    });
    const reclassified =
      nextClass === current.class
        ? { count: 0 }
        : await tx.financeTransaction.updateMany({
            where: { userId, categoryId: id, classSource: "CATEGORY" },
            data: { class: nextClass },
          });
    return { ...toCategoryDto(category), reclassifiedCount: reclassified.count };
  });
}

export interface AliasDto {
  id: string;
  sourceName: string;
  categoryId: string;
}

export async function listAliases(userId: string): Promise<AliasDto[]> {
  return prisma.financeCategoryAlias.findMany({
    where: { userId },
    orderBy: { sourceName: "asc" },
    select: { id: true, sourceName: true, categoryId: true },
  });
}

/** Maps a source name to a category; an existing alias for that name is updated. */
export async function upsertAlias(
  userId: string,
  sourceName: string,
  categoryId: string,
): Promise<AliasDto> {
  await ownedCategory(userId, categoryId);
  return prisma.financeCategoryAlias.upsert({
    where: { userId_sourceName: { userId, sourceName } },
    create: { userId, sourceName, categoryId },
    update: { categoryId },
    select: { id: true, sourceName: true, categoryId: true },
  });
}

export async function deleteAlias(userId: string, id: string): Promise<null> {
  const { count } = await prisma.financeCategoryAlias.deleteMany({ where: { id, userId } });
  if (count === 0) throw new AppError("NOT_FOUND", "This mapping doesn't exist.");
  return null;
}

export interface NoteRuleDto {
  id: string;
  pattern: string;
  class: FinanceCategory["class"];
  categoryId: string | null;
  priority: number;
}

const RULE_SELECT = { id: true, pattern: true, class: true, categoryId: true, priority: true };

/** v1-format note rules, lowest priority first (FR-FIN-03). */
export async function listNoteRules(userId: string): Promise<NoteRuleDto[]> {
  return prisma.financeNoteRule.findMany({
    where: { userId },
    orderBy: [{ priority: "asc" }, { createdAt: "asc" }],
    select: RULE_SELECT,
  });
}

export async function createNoteRule(
  userId: string,
  input: NoteRuleCreateInput,
): Promise<NoteRuleDto> {
  if (input.categoryId) await ownedCategory(userId, input.categoryId);
  return prisma.financeNoteRule.create({
    data: {
      userId,
      pattern: input.pattern,
      class: input.class,
      categoryId: input.categoryId ?? null,
      priority: input.priority ?? 0,
    },
    select: RULE_SELECT,
  });
}

export async function updateNoteRule(
  userId: string,
  id: string,
  input: NoteRuleUpdateInput,
): Promise<NoteRuleDto> {
  const rule = await prisma.financeNoteRule.findFirst({ where: { id, userId } });
  if (!rule) throw new AppError("NOT_FOUND", "This rule doesn't exist.");
  if (input.categoryId) await ownedCategory(userId, input.categoryId);
  return prisma.financeNoteRule.update({ where: { id }, data: input, select: RULE_SELECT });
}

export async function deleteNoteRule(userId: string, id: string): Promise<null> {
  const { count } = await prisma.financeNoteRule.deleteMany({ where: { id, userId } });
  if (count === 0) throw new AppError("NOT_FOUND", "This rule doesn't exist.");
  return null;
}
