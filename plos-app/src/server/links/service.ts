import "server-only";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { isLinkType, type RelatedItem } from "@/lib/validations/link";
import { derivedRelations } from "./derived";
import { lookUp, type Lookup } from "./registry";
import { endKey, mergeRelations, pair, type End, type Relation } from "./rules";

/**
 * Related items (PRD FR-LNK-01..03, API §7.6d, ADL #71). Both ends are looked up with
 * the owner; anything not owned is NOT_FOUND (API §2.2).
 */
const NOT_FOUND = "This item doesn't exist or was deleted.";
const LINK_NOT_FOUND = "This link doesn't exist.";

function toItem(relation: Relation, found: Lookup): RelatedItem {
  const { end, linkId } = relation;
  const { id: itemId, ...shown } = found;
  return { ...shown, id: linkId, type: end.type, itemId, derived: linkId === null };
}

async function storedRelations(userId: string, { type, id }: End): Promise<Relation[]> {
  const rows = await prisma.link.findMany({
    where: {
      userId,
      OR: [
        { fromType: type, fromId: id },
        { toType: type, toId: id },
      ],
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  return rows.flatMap((row) => {
    const isFrom = row.fromType === type && row.fromId === id;
    const other = isFrom
      ? { type: row.toType, id: row.toId }
      : { type: row.fromType, id: row.fromId };
    // The column is text: a kind this version doesn't know is left out.
    return isLinkType(other.type)
      ? [{ end: { type: other.type, id: other.id }, linkId: row.id }]
      : [];
  });
}

export async function listRelated(userId: string, item: End): Promise<RelatedItem[]> {
  if (!(await lookUp(userId, [item])).has(endKey(item))) {
    throw new AppError("NOT_FOUND", NOT_FOUND);
  }
  const [stored, derived] = await Promise.all([
    storedRelations(userId, item),
    derivedRelations(userId, item),
  ]);
  const relations = mergeRelations(stored, derived);
  const found = await lookUp(
    userId,
    relations.map((r) => r.end),
  );
  return relations.flatMap((relation) => {
    const hit = found.get(endKey(relation.end));
    return hit ? [toItem(relation, hit)] : [];
  });
}

/** Links two of the owner's records; a pair that is already linked keeps its one link. */
export async function createLink(userId: string, from: End, to: End): Promise<RelatedItem> {
  const found = await lookUp(userId, [from, to]);
  const target = found.get(endKey(to));
  if (!found.has(endKey(from)) || !target) throw new AppError("NOT_FOUND", NOT_FOUND);
  const data = { userId, ...pair(from, to) };
  // The unique key decides, so two adds at once can't store the pair twice.
  await prisma.link.createMany({ data: [data], skipDuplicates: true });
  const link = await prisma.link.findUniqueOrThrow({
    where: { userId_fromType_fromId_toType_toId: data },
  });
  return toItem({ end: to, linkId: link.id }, target);
}

export async function deleteLink(userId: string, id: string): Promise<null> {
  const { count } = await prisma.link.deleteMany({ where: { id, userId } });
  if (count === 0) throw new AppError("NOT_FOUND", LINK_NOT_FOUND);
  return null;
}
