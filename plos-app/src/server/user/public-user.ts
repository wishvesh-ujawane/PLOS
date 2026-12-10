import "server-only";
import type { Prisma, ThemePref } from "@/generated/prisma/client";
import { toMoneyString } from "@/lib/money";

/** Columns returned to the owner (API §7.2). Never the password hash. */
export const publicUserSelect = {
  id: true,
  email: true,
  firstName: true,
  lastName: true,
  timeZone: true,
  theme: true,
  quietStartMin: true,
  quietEndMin: true,
  aiLearnFromJournal: true,
  secondIncomeTarget: true,
  workModeByWeekday: true,
  onboardedAt: true,
  createdAt: true,
  updatedAt: true,
} as const satisfies Prisma.UserSelect;

type UserRow = Prisma.UserGetPayload<{ select: typeof publicUserSelect }>;

export interface PublicUser {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  timeZone: string;
  theme: ThemePref;
  quietStartMin: number;
  quietEndMin: number;
  aiLearnFromJournal: boolean;
  secondIncomeTarget: string | null;
  workModeByWeekday: Record<string, string>;
  onboardedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export function toPublicUser(row: UserRow): PublicUser {
  return {
    id: row.id,
    email: row.email,
    firstName: row.firstName,
    lastName: row.lastName,
    timeZone: row.timeZone,
    theme: row.theme,
    quietStartMin: row.quietStartMin,
    quietEndMin: row.quietEndMin,
    aiLearnFromJournal: row.aiLearnFromJournal,
    secondIncomeTarget: row.secondIncomeTarget ? toMoneyString(row.secondIncomeTarget) : null,
    workModeByWeekday: row.workModeByWeekday as Record<string, string>,
    onboardedAt: row.onboardedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
