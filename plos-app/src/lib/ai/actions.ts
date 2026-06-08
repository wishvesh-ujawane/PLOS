/**
 * Applies AI actions to the database. Each action becomes a row in the
 * appropriate module table, scoped by userId.
 *
 * Returns a parallel array of "savedAs" receipts describing what landed
 * where, so the chat UI can render confirmation chips.
 */
import { prisma } from "@/lib/db";
import type { AiAction } from "./envelope";
import type { Priority, BacklogStatus, BacklogSource } from "@prisma/client";

const VALID_BACKLOG_AREAS = new Set([
  "dashboard", "tasks", "projects", "habits", "goals", "planning",
  "journal", "ideas", "health", "learning", "finance", "relations",
  "chat", "backlog", "settings", "ai", "other",
]);

export type SavedAs =
  | { kind: "backlog"; id: string; title: string }
  | { kind: "task"; id: string; title: string }
  | { kind: "goal"; id: string; title: string }
  | { kind: "idea"; id: string; title: string }
  | { kind: "journal"; id: string; date: string }
  | { kind: "memory"; id: string; content: string }
  | { kind: "error"; error: string };

function parseLooseDate(input: string | undefined): Date | undefined {
  if (!input) return undefined;
  const s = input.trim();
  if (!s) return undefined;
  // YYYY-MM-DD
  const ymd = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (ymd) return new Date(`${s}T00:00:00.000Z`);
  // Try ISO / Date constructor
  const d = new Date(s);
  return isNaN(d.getTime()) ? undefined : d;
}

function tiptapDocFromText(text: string) {
  // Minimal Tiptap doc — a single paragraph with the text content.
  const trimmed = text.trim();
  if (!trimmed) {
    return { type: "doc", content: [{ type: "paragraph" }] };
  }
  return {
    type: "doc",
    content: [
      { type: "paragraph", content: [{ type: "text", text: trimmed }] },
    ],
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
    }
  } catch (err) {
    console.warn(`[ai] applyAction(${action.type}) failed:`, err);
    return { kind: "error", error: err instanceof Error ? err.message : String(err) };
  }
}
