import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { forgetActionTarget, withdrawSuggestions } from "@/server/approvals/withdraw";
import { removeLinks } from "@/server/links/remove";

/**
 * Deletes an Inbox item and what only existed because of it (C-07). Its file records go with
 * the row; the caller removes the files (`deleteWithFiles`). False when it isn't there.
 */
export async function removeItem(
  tx: Prisma.TransactionClient,
  userId: string,
  id: string,
): Promise<boolean> {
  const { count } = await tx.inboxItem.deleteMany({ where: { id, userId } });
  if (count === 0) return false;
  await removeLinks(tx, userId, "inbox", id);
  await withdrawSuggestions(tx, userId, "INBOX", id);
  await forgetActionTarget(tx, userId, "inbox_item", id);
  return true;
}

/** "To Library" keeps the item, out of sight, beside its note: the same words go together. */
export async function removeItemsFiledAs(
  tx: Prisma.TransactionClient,
  userId: string,
  noteId: string,
): Promise<void> {
  const filed = await tx.inboxItem.findMany({
    where: { userId, convertedType: "note", convertedId: noteId },
    select: { id: true },
  });
  for (const { id } of filed) await removeItem(tx, userId, id);
}
