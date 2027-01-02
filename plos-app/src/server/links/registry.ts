import "server-only";
import { isIsoDate, todayIst } from "@/lib/dates";
import { prisma } from "@/lib/db";
import type { LinkType, RelatedItem } from "@/lib/validations/link";
import {
  businessHit,
  goalHit,
  inboxHit,
  journalHit,
  noteHit,
  personHit,
  projectHit,
  taskHit,
} from "@/server/search/hits";
import { endKey, type End } from "./rules";

/**
 * Every kind of record that can be linked (ADL #71): its search heading and how to look
 * up many ids at once. Every query carries the owner's id. A new kind is one entry here.
 */
type Found = Pick<RelatedItem, "title" | "href" | "mark"> & { id: string };
interface Kind {
  group: string;
  find: (userId: string, ids: string[]) => Promise<Found[]>;
}

const own = (userId: string, ids: string[]) => ({ userId, id: { in: ids } });

const KINDS: Record<LinkType, Kind> = {
  task: {
    group: "Tasks",
    find: async (userId, ids) =>
      (await prisma.task.findMany({ where: own(userId, ids) })).map(taskHit),
  },
  project: {
    group: "Projects",
    find: async (userId, ids) =>
      (await prisma.project.findMany({ where: own(userId, ids) })).map(projectHit),
  },
  goal: {
    group: "Goals",
    find: async (userId, ids) =>
      (await prisma.goal.findMany({ where: own(userId, ids) })).map(goalHit),
  },
  person: {
    group: "People",
    find: async (userId, ids) =>
      (await prisma.person.findMany({ where: own(userId, ids) })).map(personHit),
  },
  business: {
    group: "Businesses",
    find: async (userId, ids) =>
      (await prisma.business.findMany({ where: own(userId, ids) })).map(businessHit),
  },
  note: {
    group: "Library",
    find: async (userId, ids) =>
      (
        await prisma.note.findMany({ where: own(userId, ids), select: { id: true, title: true } })
      ).map(noteHit),
  },
  journal: {
    group: "Journal",
    // Every day of the owner's journal exists, written in or not.
    find: async (_userId, ids) => {
      const today = todayIst();
      return ids.filter(isIsoDate).map((day) => journalHit(day, today));
    },
  },
  inbox: {
    group: "Inbox",
    find: async (userId, ids) =>
      (await prisma.inboxItem.findMany({ where: own(userId, ids) })).map(inboxHit),
  },
};

export type Lookup = Found & { group: string };

/** What the owner has among these ends, by `endKey`: one query per kind. */
export async function lookUp(userId: string, ends: End[]): Promise<Map<string, Lookup>> {
  const ids = new Map<LinkType, string[]>();
  for (const { type, id } of ends) ids.set(type, [...(ids.get(type) ?? []), id]);
  const found = new Map<string, Lookup>();
  await Promise.all(
    [...ids].map(async ([type, list]) => {
      const { group, find } = KINDS[type];
      for (const hit of await find(userId, list)) {
        found.set(endKey({ type, id: hit.id }), { ...hit, group });
      }
    }),
  );
  return found;
}
