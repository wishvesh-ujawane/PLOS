import "server-only";
import type { FinanceCategory, FinanceClass, Prisma } from "@/generated/prisma/client";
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

type Tx = Prisma.TransactionClient;
type Db = Tx | typeof prisma;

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

export async function ownedCategory(
  userId: string,
  id: string,
  db: Db = prisma,
): Promise<FinanceCategory> {
  const category = await db.financeCategory.findFirst({ where: { id, userId } });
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

/** The owner's category with this name, whatever its capitals. */
function sameName(db: Db, userId: string, name: string, exceptId?: string) {
  return db.financeCategory.findFirst({
    where: {
      userId,
      name: { equals: name, mode: "insensitive" },
      ...(exceptId ? { NOT: { id: exceptId } } : {}),
    },
    select: { id: true, archivedAt: true },
  });
}

async function assertNameFree(db: Db, userId: string, name: string, exceptId?: string) {
  const clash = await sameName(db, userId, name, exceptId);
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
  await assertNameFree(prisma, userId, input.name);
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

/**
 * Import mapping's "new category": one with that name is used as it is (its
 * class stays, and an archived one comes back), so saving a mapping again
 * can't fail on a name it created itself. Returns the category id.
 */
export async function categoryForMapping(
  tx: Tx,
  userId: string,
  input: { name: string; class: FinanceClass },
): Promise<string> {
  const existing = await sameName(tx, userId, input.name);
  if (!existing) {
    return (await tx.financeCategory.create({ data: { userId, ...input }, select: { id: true } }))
      .id;
  }
  if (existing.archivedAt) {
    await tx.financeCategory.update({ where: { id: existing.id }, data: { archivedAt: null } });
  }
  return existing.id;
}

export function updateCategory(
  userId: string,
  id: string,
  input: CategoryUpdateInput,
): Promise<CategoryDto & { reclassifiedCount: number }> {
  return prisma.$transaction((tx) => updateCategoryIn(tx, userId, id, input));
}

/** The update inside the caller's transaction (import mappings change several at once). */
export async function updateCategoryIn(
  tx: Tx,
  userId: string,
  id: string,
  input: CategoryUpdateInput,
): Promise<CategoryDto & { reclassifiedCount: number }> {
  const current = await ownedCategory(userId, id, tx);
  const nextClass = input.class ?? current.class;
  const nextGoal =
    input.plannerGoalKey === undefined ? current.plannerGoalKey : input.plannerGoalKey;
  if (nextGoal && nextClass !== "SAVING_TRANSFER") {
    throw new AppError("VALIDATION_FAILED", GOAL_NEEDS_TRANSFER, {
      fields: { plannerGoalKey: GOAL_NEEDS_TRANSFER },
    });
  }
  if (input.name && input.name !== current.name) await assertNameFree(tx, userId, input.name, id);
  const { archived, ...fields } = input;
  const archivedAt =
    archived === undefined ? undefined : archived ? (current.archivedAt ?? new Date()) : null;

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
  db: Db = prisma,
): Promise<AliasDto> {
  await ownedCategory(userId, categoryId, db);
  return db.financeCategoryAlias.upsert({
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
