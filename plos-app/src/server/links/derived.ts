import "server-only";
import { prisma } from "@/lib/db";
import { isLinkType, type LinkType } from "@/lib/validations/link";
import type { End } from "./rules";

/**
 * Relations that are already stored elsewhere (API §7.6d): a task's project, goal and
 * person, and what an Inbox item was turned into, by hand or by accepting what "Sort with
 * AI" suggested. Both ends show them; nothing is copied.
 */
const TASKS_SHOWN = 50;

const FIELD_OF = { project: "projectId", goal: "goalId", person: "personId" } as const;

/** The tasks that belong to a project, goal or person: open ones first. */
async function tasksOf(userId: string, type: keyof typeof FIELD_OF, id: string): Promise<End[]> {
  const rows = await prisma.task.findMany({
    where: { userId, [FIELD_OF[type]]: id },
    orderBy: [{ completedAt: { sort: "desc", nulls: "first" } }, { updatedAt: "desc" }],
    take: TASKS_SHOWN,
    select: { id: true },
  });
  return rows.map((task) => ({ type: "task", id: task.id }));
}

async function parentsOf(userId: string, taskId: string): Promise<End[]> {
  const task = await prisma.task.findFirst({
    where: { id: taskId, userId },
    select: { projectId: true, goalId: true, personId: true },
  });
  return (Object.keys(FIELD_OF) as Array<keyof typeof FIELD_OF>).flatMap((type) => {
    const id = task?.[FIELD_OF[type]];
    return id ? [{ type, id }] : [];
  });
}

/** An accepted suggestion's `target_type`; "idea.create" makes an Inbox item. */
const ACTION_TARGET = (type: LinkType) => (type === "inbox" ? "inbox_item" : type);

/** The Inbox items this record came from. */
async function sourcesOf(userId: string, type: LinkType, id: string): Promise<End[]> {
  const [converted, suggested] = await Promise.all([
    prisma.inboxItem.findMany({
      where: { userId, state: "CONVERTED", convertedType: type, convertedId: id },
      select: { id: true },
    }),
    prisma.aiAction.findMany({
      where: { userId, sourceType: "INBOX", targetType: ACTION_TARGET(type), targetId: id },
      select: { sourceId: true },
    }),
  ]);
  const ids = [...converted.map((item) => item.id), ...suggested.flatMap((a) => a.sourceId ?? [])];
  return ids.map((itemId) => ({ type: "inbox", id: itemId }));
}

/** Everything that came from an Inbox item. */
async function targetsOf(userId: string, itemId: string): Promise<End[]> {
  const [item, accepted] = await Promise.all([
    prisma.inboxItem.findFirst({
      where: { id: itemId, userId, state: "CONVERTED" },
      select: { convertedType: true, convertedId: true },
    }),
    prisma.aiAction.findMany({
      where: { userId, sourceType: "INBOX", sourceId: itemId, targetId: { not: null } },
      orderBy: { createdAt: "asc" },
      select: { targetType: true, targetId: true },
    }),
  ]);
  const targets = [
    { type: item?.convertedType, id: item?.convertedId },
    ...accepted.map((a) => ({
      type: a.targetType === "inbox_item" ? "inbox" : a.targetType,
      id: a.targetId,
    })),
  ];
  return targets.flatMap(({ type, id }) => (type && id && isLinkType(type) ? [{ type, id }] : []));
}

export async function derivedRelations(userId: string, { type, id }: End): Promise<End[]> {
  switch (type) {
    case "task":
      return (await Promise.all([parentsOf(userId, id), sourcesOf(userId, type, id)])).flat();
    case "project":
      return (await Promise.all([tasksOf(userId, type, id), sourcesOf(userId, type, id)])).flat();
    case "goal":
    case "person":
      return (await Promise.all([tasksOf(userId, type, id), sourcesOf(userId, type, id)])).flat();
    case "note":
      return sourcesOf(userId, type, id);
    case "inbox":
      return (await Promise.all([sourcesOf(userId, type, id), targetsOf(userId, id)])).flat();
    case "business":
    case "journal":
      return [];
  }
}
