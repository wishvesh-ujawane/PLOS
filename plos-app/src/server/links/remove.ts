import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { LinkType } from "@/lib/validations/link";

/**
 * Removes a record's links (FR-LNK-02). The ends have no foreign keys, so every delete of
 * a linkable record calls this in its own transaction. A journal day is never deleted.
 */
export async function removeLinks(
  tx: Prisma.TransactionClient,
  userId: string,
  type: LinkType,
  id: string,
): Promise<void> {
  await tx.link.deleteMany({
    where: {
      userId,
      OR: [
        { fromType: type, fromId: id },
        { toType: type, toId: id },
      ],
    },
  });
}
