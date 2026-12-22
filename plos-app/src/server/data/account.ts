import "server-only";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import type { DeleteAccountInput } from "@/lib/validations/data";
import { verifyPassword } from "@/server/auth/password";
import { removeFolder } from "@/server/storage";

/**
 * Delete the account (PRD FR-DAT-03, API §7.18): password + typed DELETE.
 * The user row's cascade removes every table, sessions and push devices
 * included. Everything stored under `{userId}/` is removed afterwards, also
 * uploads no record points at: a Storage failure is logged, never undoes the
 * deletion.
 */
export async function deleteAccount(
  userId: string,
  input: DeleteAccountInput,
  removeFiles: (folder: string) => Promise<void> = removeFolder,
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
  await prisma.user.delete({ where: { id: userId } });
  await removeFiles(userId);
  return null;
}
