import type { PillarKey, Prisma } from "@/generated/prisma/client";

/**
 * The 8 default pillars (PRD FR-PIL-01, DATABASE §6.1). Created at sign-up and
 * by the seed. Plain module (no `server-only`) so `prisma/seed.ts` can use it;
 * the migration backfill uses the same values.
 */
export const DEFAULT_PILLARS: ReadonlyArray<{ key: PillarKey; name: string; icon: string }> = [
  { key: "HEALTH", name: "Health", icon: "heart-pulse" },
  { key: "FINANCE", name: "Finance", icon: "wallet" },
  { key: "CAREER", name: "Career", icon: "briefcase" },
  { key: "BUSINESS", name: "Business", icon: "store" },
  { key: "RELATIONSHIPS", name: "Relationships", icon: "users" },
  { key: "LEARNING", name: "Learning", icon: "book-open" },
  { key: "MIND", name: "Mind", icon: "leaf" },
  { key: "HOME", name: "Home", icon: "house" },
];

/** Creates any missing default pillars for a user (safe to repeat). */
export async function ensureDefaultPillars(
  db: Pick<Prisma.TransactionClient, "pillar">,
  userId: string,
): Promise<void> {
  await db.pillar.createMany({
    data: DEFAULT_PILLARS.map((p, i) => ({
      userId,
      key: p.key,
      name: p.name,
      icon: p.icon,
      sortOrder: i,
    })),
    skipDuplicates: true,
  });
}
