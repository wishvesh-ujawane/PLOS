import "server-only";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import type { DeleteAccountInput } from "@/lib/validations/data";
import { verifyPassword } from "@/server/auth/password";
import { removeObjects } from "@/server/storage";

/**
 * Delete the account (PRD FR-DAT-03, API §7.18): password + typed DELETE.
 * The user row's cascade removes every table, sessions and push devices
 * included. Stored pictures are removed afterwards: a Storage failure is
 * logged, never undoes the deletion.
 */
export async function deleteAccount(
  userId: string,
  input: DeleteAccountInput,
  removeFiles: (paths: string[]) => Promise<void> = removeObjects,
): Promise<null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { passwordHash: true },
  });
  if (!user || !(await verifyPassword(input.password, user.passwordHash))) {
    throw new AppError("VALIDATION_FAILED", undefined, {
      fields: { password: "The password is wrong." },
    });
  }
  const pictures = await prisma.vision.findMany({
    where: { userId, imagePath: { not: null } },
    select: { imagePath: true },
  });
  await prisma.user.delete({ where: { id: userId } });
  await removeFiles(pictures.map((p) => p.imagePath!));
  return null;
}
