import "server-only";
import type { AiAction, ChatMessage, ChatSession } from "@/generated/prisma/client";
import { DEFAULT_PERSONA, legacyPersona } from "@/lib/chat";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import type { SessionCreateInput, SessionUpdateInput } from "@/lib/validations/chat";
import { getAction } from "@/server/ai/actions/registry";
import { memoryTexts } from "@/server/memory/retrieval";
import { getPersona } from "./personas";

/**
 * Chat sessions and history (PRD §7.15, API §7.15, DATABASE §9.1–9.2). Action
 * chips are read from `ai_actions` (source CHAT_MESSAGE = the assistant
 * message id), never copied onto the message.
 */
const NOT_FOUND = "This chat doesn't exist.";
const DEFAULT_LIMIT = 50;
export const TITLE_LENGTH = 60;

export interface ChatSessionDto {
  id: string;
  title: string;
  /** Readable by every released app; the persona in use is `personaId`. */
  persona: string;
  personaId: string;
  pinned: boolean;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ActionChip {
  id: string;
  type: string;
  tier: number;
  status: AiAction["status"];
  title: string;
  link: string;
  undoUntil: string | null;
}

export interface ChatMessageDto {
  id: string;
  role: ChatMessage["role"];
  content: string;
  errorCode: string | null;
  createdAt: string;
  actions: ActionChip[];
  /** The memories the reply was given and that still exist (FR-MEM-04). */
  memories: Array<{ id: string; content: string }>;
}

/** Where the owner finds what an action made. */
const TARGET_LINKS: Record<string, string> = {
  "task.create": "/tasks",
  "idea.create": "/inbox",
  "goal.create": "/goals",
  "goal_criterion.create": "/goals",
  "habit.create": "/habits",
  "habit.step": "/habits",
  "routine.block": "/settings/routine",
  "business.step": "/businesses",
  "person.create": "/relations",
  "key_date.create": "/relations",
  "note.create": "/library",
};

/** The page an action's chip opens: Approvals while it waits, then what it made. */
export function actionLink(
  a: Pick<AiAction, "type" | "status" | "payload" | "targetType" | "targetId">,
): string {
  if (a.status === "PENDING") return "/approvals";
  if (a.targetType === "person" && a.targetId) return `/relations/${a.targetId}`;
  if (a.targetType === "note" && a.targetId) return `/library?item=${a.targetId}`;
  if (a.type === "business.step") {
    const payload = a.payload as { businessId?: unknown } | null;
    if (typeof payload?.businessId === "string") return `/businesses/${payload.businessId}`;
  }
  return TARGET_LINKS[a.type] ?? "/approvals";
}
export function toChip(a: AiAction): ActionChip {
  const def = getAction(a.type);
  const parsed = def?.schema.safeParse(a.payload);
  // Empty once what it made, or came from, was deleted (C-07).
  const deleted = JSON.stringify(a.payload) === "{}";
  return {
    id: a.id,
    type: a.type,
    tier: a.tier,
    status: a.status,
    title: deleted ? "(deleted)" : def && parsed?.success ? def.title(parsed.data) : a.type,
    link: actionLink(a),
    undoUntil: a.undoUntil?.toISOString() ?? null,
  };
}

function toSessionDto(s: ChatSession): ChatSessionDto {
  const { id: personaId } = getPersona(s.persona);
  return {
    id: s.id,
    title: s.title,
    persona: legacyPersona(personaId),
    personaId,
    pinned: s.pinned,
    archived: s.archivedAt !== null,
    createdAt: s.createdAt.toISOString(),
    updatedAt: s.updatedAt.toISOString(),
  };
}

export async function ownedSession(userId: string, id: string): Promise<ChatSession> {
  const session = await prisma.chatSession.findFirst({ where: { id, userId } });
  if (!session) throw new AppError("NOT_FOUND", NOT_FOUND);
  return session;
}

/** Open chats, pinned first, then the most recently used; or the archived ones, newest first. */
export async function listSessions(
  userId: string,
  options: { archived?: boolean } = {},
): Promise<ChatSessionDto[]> {
  const rows = await prisma.chatSession.findMany({
    where: { userId, archivedAt: options.archived ? { not: null } : null },
    orderBy: options.archived
      ? [{ archivedAt: "desc" }, { id: "asc" }]
      : [{ pinned: "desc" }, { updatedAt: "desc" }, { id: "asc" }],
    take: 200,
  });
  return rows.map(toSessionDto);
}

/** F2: a chat unused this long is archived (hidden, kept, restorable). Pinned chats stay. */
export const CHAT_ARCHIVE_DAYS = 120;

/** Daily: archives every owner's idle, unpinned chats. Returns how many. */
export async function archiveIdleChats(now = new Date()): Promise<number> {
  const before = new Date(now.getTime() - CHAT_ARCHIVE_DAYS * 24 * 60 * 60 * 1000);
  const { count } = await prisma.chatSession.updateMany({
    where: { archivedAt: null, pinned: false, updatedAt: { lt: before } },
    data: { archivedAt: now },
  });
  return count;
}

export async function createSession(
  userId: string,
  input: SessionCreateInput,
): Promise<ChatSessionDto> {
  const row = await prisma.chatSession.create({
    data: {
      userId,
      ...(input.title ? { title: input.title } : {}),
      persona: input.persona ?? DEFAULT_PERSONA,
    },
  });
  return toSessionDto(row);
}

export async function updateSession(
  userId: string,
  id: string,
  input: SessionUpdateInput,
  now = new Date(),
): Promise<ChatSessionDto> {
  await ownedSession(userId, id);
  const row = await prisma.chatSession.update({
    where: { id },
    data: {
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.persona !== undefined ? { persona: input.persona } : {}),
      ...(input.pinned !== undefined ? { pinned: input.pinned } : {}),
      ...(input.archived !== undefined ? { archivedAt: input.archived ? now : null } : {}),
    },
  });
  return toSessionDto(row);
}

export async function deleteSession(userId: string, id: string): Promise<null> {
  const { count } = await prisma.chatSession.deleteMany({ where: { id, userId } });
  if (count === 0) throw new AppError("NOT_FOUND", NOT_FOUND);
  return null;
}

/** Chips for assistant messages, keyed by message id. */
export async function chipsFor(
  userId: string,
  messageIds: string[],
): Promise<Map<string, ActionChip[]>> {
  const actions = await prisma.aiAction.findMany({
    where: { userId, sourceType: "CHAT_MESSAGE", sourceId: { in: messageIds } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  const byMessage = new Map<string, ActionChip[]>();
  for (const a of actions) {
    if (!a.sourceId) continue;
    byMessage.set(a.sourceId, [...(byMessage.get(a.sourceId) ?? []), toChip(a)]);
  }
  return byMessage;
}

/** History, newest first (API §7.15), each assistant message with its action chips. */
export async function listMessages(
  userId: string,
  sessionId: string,
  query: { cursor?: string | undefined; limit?: number | undefined },
): Promise<{ items: ChatMessageDto[]; nextCursor: string | null }> {
  await ownedSession(userId, sessionId);
  const limit = query.limit ?? DEFAULT_LIMIT;
  const rows = await prisma.chatMessage.findMany({
    where: { sessionId, userId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit + 1,
    ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
  });
  const page = rows.slice(0, limit);
  const [chips, memories] = await Promise.all([
    chipsFor(
      userId,
      page.filter((m) => m.role === "ASSISTANT").map((m) => m.id),
    ),
    memoryTexts(userId, [...new Set(page.flatMap((m) => m.memoryIds))]),
  ]);
  return {
    items: page.map((m) => ({
      id: m.id,
      role: m.role,
      content: m.content,
      errorCode: m.errorCode,
      createdAt: m.createdAt.toISOString(),
      actions: chips.get(m.id) ?? [],
      memories: m.memoryIds.flatMap((id) => {
        const content = memories.get(id);
        return content === undefined ? [] : [{ id, content }];
      }),
    })),
    nextCursor: rows.length > limit ? (page.at(-1)?.id ?? null) : null,
  };
}
