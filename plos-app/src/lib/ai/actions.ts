/**
 * Applies AI actions to the database. Each action becomes a row in the
 * appropriate module table, scoped by userId.
 *
 * Returns a parallel array of "savedAs" receipts describing what landed
 * where, so the chat UI can render confirmation chips.
 */
import { prisma } from "@/lib/db";
import { istCurrentMonth, todayIsoIst, utcMonthStartDate } from "@/lib/utils";
import type { AiAction, LogExpenseAction, LogIncomeAction } from "./envelope";
import type {
  BacklogSource,
  BacklogStatus,
  FinanceTransactionKind,
  Priority,
  ProjectType,
  WorkMode,
} from "@/generated/prisma/client";

const VALID_BACKLOG_AREAS = new Set([
  "dashboard",
  "tasks",
  "projects",
  "habits",
  "goals",
  "planning",
  "journal",
  "ideas",
  "health",
  "learning",
  "finance",
  "relations",
  "chat",
  "backlog",
  "settings",
  "ai",
  "other",
]);

export type SavedAs =
  | { kind: "backlog"; id: string; title: string }
  | { kind: "task"; id: string; title: string }
  | { kind: "goal"; id: string; title: string }
  | { kind: "idea"; id: string; title: string }
  | { kind: "journal"; id: string; date: string }
  | { kind: "memory"; id: string; content: string }
  | { kind: "project"; id: string; title: string }
  | { kind: "habit"; id: string; title: string }
  | { kind: "habit_log"; id: string; title: string; date: string; completed: boolean }
  | { kind: "task_today"; id: string; title: string }
  | { kind: "task_done"; id: string; title: string }
  | {
      kind: "expense";
      id: string;
      amount: string;
      currency: string;
      account: string;
      category: string | null;
    }
  | {
      kind: "income";
      id: string;
      amount: string;
      currency: string;
      account: string;
      category: string | null;
    }
  | { kind: "budget"; id: string; amount: string; category: string; month: string }
  | { kind: "error"; error: string };

function parseLooseDate(input: string | undefined): Date | undefined {
  if (!input) return undefined;
  const s = input.trim();
  if (!s) return undefined;
  // YYYY-MM-DD
  const ymd = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  let parsed: Date | undefined;
  if (ymd) {
    parsed = new Date(`${s}T00:00:00.000Z`);
  } else {
    const d = new Date(s);
    parsed = isNaN(d.getTime()) ? undefined : d;
  }
  if (!parsed) return undefined;

  // Local LLMs (Llama 3.1, qwen2.5, etc.) frequently emit dates from their
  // training-data window (typically 2023–2024) even when the system prompt
  // states today's date. Guard the persistence layer: if a date is more
  // than 30 days in the past relative to the user's IST "today", drop the
  // year and rebase to the same month/day in the current or next calendar
  // year (whichever is closer in the future). This keeps "Friday" /
  // "next Monday" intent intact while refusing to silently file a 2024
  // due-date on a task created in 2026.
  //
  // Baseline is IST (Asia/Kolkata, +5:30) so a midnight-IST task created
  // in the 5h30m window before UTC midnight isn't accidentally judged
  // against yesterday's calendar.
  const istTodayIso = todayIsoIst();
  const istToday = new Date(`${istTodayIso}T00:00:00.000Z`);
  const istYear = Number(istTodayIso.slice(0, 4));
  const cutoff = istToday.getTime() - 30 * 86_400_000;
  if (parsed.getTime() >= cutoff) return parsed;

  const m = parsed.getUTCMonth();
  const d = parsed.getUTCDate();
  const candidateThisYear = new Date(Date.UTC(istYear, m, d));
  if (candidateThisYear.getTime() >= cutoff) return candidateThisYear;
  return new Date(Date.UTC(istYear + 1, m, d));
}

function tiptapDocFromText(text: string) {
  // Minimal Tiptap doc — a single paragraph with the text content.
  const trimmed = text.trim();
  if (!trimmed) {
    return { type: "doc", content: [{ type: "paragraph" }] };
  }
  return {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: trimmed }] }],
  };
}

export async function applyAction(opts: {
  userId: string;
  action: AiAction;
  sourceText: string;
  sourceSessionId?: string;
}): Promise<SavedAs> {
  const { userId, action, sourceText, sourceSessionId } = opts;

  try {
    switch (action.type) {
      case "feature_request": {
        const area = VALID_BACKLOG_AREAS.has(action.area) ? action.area : "other";
        const row = await prisma.backlogItem.create({
          data: {
            userId,
            title: action.title,
            description: action.description || null,
            area,
            priority: action.priority as Priority,
            status: "NEW" as BacklogStatus,
            source: "CHAT" as BacklogSource,
            sourceText,
          },
          select: { id: true, title: true },
        });
        return { kind: "backlog", id: row.id, title: row.title };
      }

      case "create_task": {
        // Resolve project by case-insensitive title match if provided.
        let projectId: string | null = null;
        if (action.projectTitle) {
          const proj = await prisma.project.findFirst({
            where: { userId, title: { equals: action.projectTitle, mode: "insensitive" } },
            select: { id: true },
          });
          projectId = proj?.id ?? null;
        }
        const row = await prisma.task.create({
          data: {
            userId,
            projectId,
            title: action.title,
            notes: action.description || null,
            priority: action.priority as Priority,
            dueDate: parseLooseDate(action.dueDate) ?? null,
          },
          select: { id: true, title: true },
        });
        return { kind: "task", id: row.id, title: row.title };
      }

      case "create_goal": {
        const row = await prisma.goal.create({
          data: {
            userId,
            title: action.title,
            description: action.description || null,
            category: action.category,
            horizon: action.horizon,
            targetDate: parseLooseDate(action.targetDate) ?? null,
          },
          select: { id: true, title: true },
        });
        return { kind: "goal", id: row.id, title: row.title };
      }

      case "create_idea": {
        // Idea schema has `content` (not title); store title on first line for
        // discoverability, then the body. Tags pass through.
        const body = action.content?.trim()
          ? `${action.title}\n\n${action.content.trim()}`
          : action.title;
        const row = await prisma.idea.create({
          data: {
            userId,
            content: body,
            tags: action.tags ?? [],
          },
          select: { id: true, content: true },
        });
        return { kind: "idea", id: row.id, title: action.title };
      }

      case "create_journal_entry": {
        const date = parseLooseDate(action.date) ?? new Date();
        const dateOnly = new Date(
          Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
        );
        // Upsert by (userId, date) — schema enforces unique.
        const row = await prisma.journal.upsert({
          where: { userId_date: { userId, date: dateOnly } },
          create: {
            userId,
            date: dateOnly,
            mood: action.mood ?? null,
            contentJson: tiptapDocFromText(action.content) as object,
            contentText: action.content,
          },
          update: {
            // Append to existing entry's plain text + replace contentJson.
            mood: action.mood ?? undefined,
            contentText: action.content,
            contentJson: tiptapDocFromText(action.content) as object,
          },
          select: { id: true, date: true },
        });
        return { kind: "journal", id: row.id, date: row.date.toISOString().slice(0, 10) };
      }

      case "remember": {
        const row = await prisma.aiMemory.create({
          data: {
            userId,
            kind: action.kind,
            content: action.content,
            salience: action.salience,
            source: "CHAT",
            sourceSessionId: sourceSessionId ?? null,
          },
          select: { id: true, content: true },
        });
        return { kind: "memory", id: row.id, content: row.content };
      }

      // ─── M2.5 — project / habit / task management ──────────────────────

      case "create_project": {
        const row = await prisma.project.create({
          data: {
            userId,
            title: action.title,
            description: action.description || null,
            type: action.projectType as ProjectType,
            color: action.color || null,
            emoji: action.emoji || null,
          },
          select: { id: true, title: true },
        });
        return { kind: "project", id: row.id, title: row.title };
      }

      case "create_habit": {
        const row = await prisma.habit.create({
          data: {
            userId,
            title: action.title,
            description: action.description || null,
            workModes: action.workModes as WorkMode[],
            isRitual: action.isRitual,
            ritualType: action.ritualType || null,
          },
          select: { id: true, title: true },
        });
        return { kind: "habit", id: row.id, title: row.title };
      }

      case "log_habit": {
        // Resolve habit by case-insensitive title within this user.
        const habit = await prisma.habit.findFirst({
          where: {
            userId,
            archivedAt: null,
            title: { equals: action.habitTitle, mode: "insensitive" },
          },
          select: { id: true, title: true },
        });
        if (!habit) {
          // Try a contains-match as a last resort.
          const fuzzy = await prisma.habit.findFirst({
            where: {
              userId,
              archivedAt: null,
              title: { contains: action.habitTitle, mode: "insensitive" },
            },
            select: { id: true, title: true },
            orderBy: { updatedAt: "desc" },
          });
          if (!fuzzy) {
            return { kind: "error", error: `No habit found matching "${action.habitTitle}".` };
          }
          return logHabitInternal(userId, fuzzy, action.date, action.completed, action.note);
        }
        return logHabitInternal(userId, habit, action.date, action.completed, action.note);
      }

      case "add_task_to_today": {
        const task = await findUserTask(userId, action.taskTitle, { onlyOpen: true });
        if (!task) {
          return { kind: "error", error: `No open task found matching "${action.taskTitle}".` };
        }
        if (task.todayFlag) {
          // Already on today — return success without rewriting.
          return { kind: "task_today", id: task.id, title: task.title };
        }
        const updated = await prisma.task.update({
          where: { id: task.id },
          data: { todayFlag: true },
          select: { id: true, title: true },
        });
        return { kind: "task_today", id: updated.id, title: updated.title };
      }

      case "complete_task": {
        const task = await findUserTask(userId, action.taskTitle, { onlyOpen: true });
        if (!task) {
          return { kind: "error", error: `No open task found matching "${action.taskTitle}".` };
        }
        const updated = await prisma.task.update({
          where: { id: task.id },
          data: { completed: true, completedAt: new Date() },
          select: { id: true, title: true },
        });
        return { kind: "task_done", id: updated.id, title: updated.title };
      }

      // ─── ADL #38 — Finance Tracker ────────────────────────────────────

      case "log_expense":
        return applyTransaction({ userId, action, kind: "EXPENSE" });

      case "log_income":
        return applyTransaction({ userId, action, kind: "INCOME" });

      case "set_budget": {
        let category = await prisma.financeCategory.findFirst({
          where: {
            userId,
            kind: "EXPENSE",
            name: { equals: action.category, mode: "insensitive" },
          },
          select: { id: true, name: true },
        });
        if (!category) {
          // ADL #38: budgets may auto-create their EXPENSE category on first use.
          category = await prisma.financeCategory.create({
            data: {
              userId,
              name: action.category.trim(),
              kind: "EXPENSE",
              color: "#64748b",
              icon: "circle",
            },
            select: { id: true, name: true },
          });
        }
        const month = action.month ?? istCurrentMonth();
        // Budget.monthStart is `@db.Date` — store as UTC midnight of the 1st
        // (matches the Finance API route which writes `utcMonthStartDate`).
        const monthStart = utcMonthStartDate(month);
        const row = await prisma.budget.upsert({
          where: {
            userId_categoryId_monthStart: {
              userId,
              categoryId: category.id,
              monthStart,
            },
          },
          create: {
            userId,
            categoryId: category.id,
            monthStart,
            amount: action.amount,
          },
          update: {
            amount: action.amount,
          },
          select: { id: true, amount: true },
        });
        return {
          kind: "budget",
          id: row.id,
          amount: row.amount.toFixed(2),
          category: category.name,
          month,
        };
      }
    }
  } catch (err) {
    console.warn(`[ai] applyAction(${action.type}) failed:`, err);
    return { kind: "error", error: err instanceof Error ? err.message : String(err) };
  }
}

// ─── Helpers ───────────────────────────────────────────────────────────────

async function logHabitInternal(
  userId: string,
  habit: { id: string; title: string },
  dateInput: string | undefined,
  completed: boolean,
  note: string | undefined,
): Promise<SavedAs> {
  const baseDate = parseLooseDate(dateInput) ?? new Date();
  const dateOnly = new Date(
    Date.UTC(baseDate.getUTCFullYear(), baseDate.getUTCMonth(), baseDate.getUTCDate()),
  );
  const row = await prisma.habitLog.upsert({
    where: { habitId_date: { habitId: habit.id, date: dateOnly } },
    create: {
      userId,
      habitId: habit.id,
      date: dateOnly,
      completed,
      note: note || null,
    },
    update: {
      completed,
      ...(note ? { note } : {}),
    },
    select: { id: true, date: true, completed: true },
  });
  return {
    kind: "habit_log",
    id: row.id,
    title: habit.title,
    date: row.date.toISOString().slice(0, 10),
    completed: row.completed,
  };
}

/**
 * Resolve a user-scoped Task by fuzzy title. Tries exact-equality first
 * (case-insensitive), then a `contains` fallback. Most recently updated
 * wins ties so the AI biases toward the user's current work.
 */
async function findUserTask(
  userId: string,
  title: string,
  opts: { onlyOpen: boolean },
): Promise<{ id: string; title: string; todayFlag: boolean; completed: boolean } | null> {
  const completedFilter = opts.onlyOpen ? { completed: false } : {};
  const exact = await prisma.task.findFirst({
    where: {
      userId,
      ...completedFilter,
      title: { equals: title, mode: "insensitive" },
    },
    orderBy: { updatedAt: "desc" },
    select: { id: true, title: true, todayFlag: true, completed: true },
  });
  if (exact) return exact;
  return prisma.task.findFirst({
    where: {
      userId,
      ...completedFilter,
      title: { contains: title, mode: "insensitive" },
    },
    orderBy: { updatedAt: "desc" },
    select: { id: true, title: true, todayFlag: true, completed: true },
  });
}

/**
 * Shared writer for log_expense / log_income (ADL #38).
 *
 * Account resolution: named lookup → most-recently-used → error.
 * Category resolution: best-effort name + kind match; null on miss
 *   (uncategorised). Categories are NEVER auto-created here — only the
 *   `set_budget` action may create categories on the fly.
 * Currency is always copied from the resolved account, never trusted from
 *   the action.
 */
async function applyTransaction(opts: {
  userId: string;
  action: LogExpenseAction | LogIncomeAction;
  kind: FinanceTransactionKind;
}): Promise<SavedAs> {
  const { userId, action, kind } = opts;

  let account: { id: string; name: string; currency: string } | null = null;
  if (action.account) {
    account = await prisma.financeAccount.findFirst({
      where: {
        userId,
        archived: false,
        name: { equals: action.account, mode: "insensitive" },
      },
      select: { id: true, name: true, currency: true },
    });
  }
  if (!account) {
    account = await prisma.financeAccount.findFirst({
      where: { userId, archived: false },
      orderBy: { updatedAt: "desc" },
      select: { id: true, name: true, currency: true },
    });
  }
  if (!account) {
    return {
      kind: "error",
      error: "No accounts yet. Create one in the Finance module first.",
    };
  }

  let category: { id: string; name: string } | null = null;
  if (action.category) {
    category = await prisma.financeCategory.findFirst({
      where: {
        userId,
        archived: false,
        kind: kind === "EXPENSE" ? "EXPENSE" : "INCOME",
        name: { equals: action.category, mode: "insensitive" },
      },
      select: { id: true, name: true },
    });
  }

  const occurredAt =
    parseLooseDate(action.occurredAt) ?? new Date(`${todayIsoIst()}T00:00:00.000Z`);

  const row = await prisma.financeTransaction.create({
    data: {
      userId,
      accountId: account.id,
      categoryId: category?.id ?? null,
      kind,
      amount: action.amount,
      currency: account.currency,
      occurredAt,
      note: action.note?.trim() || null,
      tags: action.tags?.map((t) => t.toLowerCase()) ?? [],
    },
    select: { id: true, amount: true },
  });

  return {
    kind: kind === "EXPENSE" ? "expense" : "income",
    id: row.id,
    amount: row.amount.toFixed(2),
    currency: account.currency,
    account: account.name,
    category: category?.name ?? null,
  };
}
