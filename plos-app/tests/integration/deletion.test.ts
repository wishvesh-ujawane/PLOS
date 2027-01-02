import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { todayIst } from "@/lib/dates";
import { AppError } from "@/lib/errors";
import type { AttachmentType } from "@/lib/validations/attachment";
import { buildContext } from "@/server/ai/context";
import { setAiProviderForTesting } from "@/server/ai/gateway";
import { fakeProvider } from "@/server/ai/providers/fake";
import { runTool } from "@/server/ai/tools";
import {
  approveAction,
  listApprovals,
  proposeAction,
  rejectAction,
} from "@/server/approvals/service";
import { attachFile, attachmentUrl, deleteAttachment } from "@/server/attachments/service";
import { deleteSession, listMessages } from "@/server/chat/service";
import { exportData } from "@/server/data/export";
import { captureItem, convertItem, deleteItem, getItem } from "@/server/inbox/service";
import { sortItem } from "@/server/inbox/sort";
import { createLink, listRelated } from "@/server/links/service";
import { getMemory } from "@/server/memory/detail";
import { proposeMemories } from "@/server/memory/propose";
import { deleteMemory, rejectMemory } from "@/server/memory/service";
import { deleteNote, getNote } from "@/server/notes/service";
import { DECISION_DETECTORS } from "@/server/nudges/decision-detectors";
import { listOpenNudges, runNudgeDetectors } from "@/server/nudges/service";
import { ensureDefaultPillars } from "@/server/pillars/defaults";
import { getRanking } from "@/server/ranking/service";
import { search } from "@/server/search/service";

/** Story C-07: deleted means deleted. Made-up words only. */
const storage = vi.hoisted(() => ({
  objects: new Map<string, { type: AttachmentType; sizeBytes: number }>(),
}));

vi.mock("@/server/storage", () => ({
  storageConfigured: () => true,
  signUpload: async () => ({ uploadUrl: "https://storage.test/upload", expiresAt: "" }),
  signRead: async (path: string) =>
    storage.objects.has(path) ? `https://storage.test/read/${path}` : null,
  inspectFile: async (path: string) => storage.objects.get(path) ?? null,
  removeObjects: async (paths: string[]) => {
    for (const path of paths) storage.objects.delete(path);
  },
  listFiles: async () => [],
}));

/** Each thing is recognised by a word of its own (and files and memories also by their ids). */
const WORD = { note: "quokka", inbox: "axolotl", memory: "nightjar", file: "pangolin" };
type Thing = keyof typeof WORD;
const THINGS = Object.keys(WORD) as Thing[];

let userId = "";

beforeEach(async () => {
  storage.objects.clear();
  await prisma.user.deleteMany();
  userId = (await prisma.user.create({ data: { email: "del@example.test", passwordHash: "x" } }))
    .id;
  await ensureDefaultPillars(prisma, userId);
});

afterEach(() => setAiProviderForTesting(null));

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

async function attach(inboxItemId: string) {
  const path = `${userId}/files/${randomUUID()}`;
  storage.objects.set(path, { type: "application/pdf", sizeBytes: 10 });
  const file = await attachFile(userId, { path, name: `${WORD.file}.pdf`, inboxItemId });
  return { ...file, path };
}

const proposeFromItem = async (itemId: string, title: string) =>
  (await proposeAction(userId, {
    type: "task.create",
    payload: { title },
    reason: `From the ${WORD.inbox} note`,
    sourceType: "INBOX",
    sourceId: itemId,
  }))!;

const remember = (content: string, source: { type: "JOURNAL" | "INBOX"; id: string }) =>
  proposeMemories(
    userId,
    [{ kind: "PREFERENCE", pillarKey: null, content, salience: 3, sensitivity: "NORMAL" }],
    source,
    new Date(),
    { allPending: source.type === "INBOX" },
  );

/** One of each, made findable everywhere, and quoted by a chat reply. */
async function makeEverything() {
  const today = todayIst();
  const project = await prisma.project.create({ data: { userId, title: "Made-up project" } });

  // A note that went to the Library from the Inbox, with its file, and due to be looked back on.
  const captured = await captureItem(userId, `Keep the ${WORD.note} flat`);
  await attach(captured.id);
  const { created } = await convertItem(userId, captured.id, {
    to: "NOTE",
    fields: { kind: "DECISION", title: `Keep the ${WORD.note} flat`, reviewOn: today },
  });
  const noteId = created.id;

  const item = await captureItem(userId, `Clean the ${WORD.inbox} tank`);
  await attach(item.id);
  await proposeFromItem(item.id, `Buy a ${WORD.inbox} filter`);
  await rejectAction(userId, (await proposeFromItem(item.id, `Sell the ${WORD.inbox}`)).id);
  const accepted = await proposeFromItem(item.id, `Call about the ${WORD.inbox}`);
  const { target: task } = await approveAction(userId, accepted.id, { title: "Call the plumber" });
  await remember(`Keeps an ${WORD.inbox} at home`, { type: "INBOX", id: item.id });

  const holder = await captureItem(userId, "Made-up holder");
  const file = await attach(holder.id);

  await remember(`Prefers the ${WORD.memory} route`, { type: "JOURNAL", id: "journal-1" });
  const memoryId = (await prisma.aiMemory.findFirstOrThrow({ where: { userId, status: "ACTIVE" } }))
    .id;

  await createLink(userId, { type: "project", id: project.id }, { type: "note", id: noteId });
  await createLink(userId, { type: "project", id: project.id }, { type: "inbox", id: item.id });
  await runNudgeDetectors(userId, { detectors: DECISION_DETECTORS });
  await getRanking(userId, today);

  const chat = await prisma.chatSession.create({ data: { userId, title: "Made-up chat" } });
  const reply = await prisma.chatMessage.create({
    data: {
      userId,
      sessionId: chat.id,
      role: "ASSISTANT",
      content: `You wrote: ${Object.values(WORD).join(", ")}.`,
      memoryIds: [memoryId],
    },
  });
  // The chip under a reply that saved the note.
  await prisma.aiAction.create({
    data: {
      userId,
      type: "note.create",
      tier: 2,
      status: "APPROVED",
      payload: { kind: "DECISION", title: `Keep the ${WORD.note} flat` },
      sourceType: "CHAT_MESSAGE",
      sourceId: reply.id,
      targetType: "note",
      targetId: noteId,
    },
  });

  return {
    today,
    projectId: project.id,
    noteId,
    itemId: item.id,
    memoryId,
    holderId: holder.id,
    file,
    taskId: task!.id,
    chatId: chat.id,
  };
}
type Made = Awaited<ReturnType<typeof makeEverything>>;

const orError = (read: Promise<unknown>) =>
  read.catch((error: unknown) => {
    if (error instanceof AppError) return error.code;
    throw error;
  });

const toolResult = (name: string, query: string) =>
  runTool(userId, { id: "call", name, arguments: JSON.stringify({ query }) });

/**
 * Every place a deleted thing could still be found or fetched (PRD §9). `holds` is what is
 * there before deleting; afterwards no place may hold anything. Add a new place here.
 * Not here: chat replies (they stay, below), idempotency keys (7 days) and backups.
 */
const PLACES: Array<{ name: string; holds: Thing[]; read: (made: Made) => Promise<unknown> }> = [
  {
    name: "opening it by id",
    holds: THINGS,
    read: (made) =>
      Promise.all([
        orError(getNote(userId, made.noteId)),
        orError(getItem(userId, made.itemId)),
        orError(getMemory(userId, made.memoryId)),
        orError(attachmentUrl(userId, made.file.id)),
        orError(getItem(userId, made.holderId)),
      ]),
  },
  {
    name: "search",
    holds: THINGS,
    read: async () => {
      const found = await Promise.all(Object.values(WORD).map((word) => search(userId, word)));
      return found.flatMap((f) => f.results).filter((hit) => hit.type !== "chat");
    },
  },
  {
    name: "the chat's tools",
    holds: ["note", "memory"],
    read: () =>
      Promise.all([
        toolResult("search_library", WORD.note),
        toolResult("search_library", WORD.file),
        toolResult("search_memories", WORD.memory),
      ]),
  },
  {
    name: "what the AI is told",
    holds: ["memory"],
    read: () => buildContext(userId, { feature: "chat" }),
  },
  {
    name: "related items",
    holds: ["note", "inbox"],
    read: (made) =>
      Promise.all([
        listRelated(userId, { type: "project", id: made.projectId }),
        listRelated(userId, { type: "task", id: made.taskId }),
      ]),
  },
  {
    name: "suggestions waiting",
    holds: ["inbox"],
    read: () => listApprovals(userId, {}),
  },
  {
    name: "reminders",
    holds: ["note"],
    read: () => listOpenNudges(userId),
  },
  {
    name: "the Board's day list",
    holds: ["note"],
    read: (made) => getRanking(userId, made.today),
  },
  {
    name: "chips and used memories under chat replies",
    holds: ["note", "memory"],
    read: async (made) =>
      (await listMessages(userId, made.chatId, {})).items.map((m) => [m.actions, m.memories]),
  },
  {
    name: "memory ids kept with replies",
    holds: ["memory"],
    read: () => prisma.chatMessage.findMany({ where: { userId }, select: { memoryIds: true } }),
  },
  {
    name: "the export's tables",
    holds: THINGS,
    read: async () => {
      const { chat_messages: _replies, ...tables } = (await exportData(userId)).tables;
      void _replies;
      return tables;
    },
  },
  {
    name: "Storage",
    holds: ["file"],
    read: async () => [...storage.objects.keys()],
  },
];

describe("a deleted item never comes back (C-07)", () => {
  it("is in every place before, and in none after", async () => {
    const made = await makeEverything();
    const marks: Record<Thing, string[]> = {
      note: [WORD.note],
      inbox: [WORD.inbox],
      memory: [WORD.memory, made.memoryId],
      file: [WORD.file, ...storage.objects.keys()],
    };
    const read = async (place: (typeof PLACES)[number]) =>
      JSON.stringify(await place.read(made)).toLowerCase();

    for (const place of PLACES) {
      const text = await read(place);
      for (const thing of place.holds) {
        const found = marks[thing].some((mark) => text.includes(mark.toLowerCase()));
        expect(found, `${thing} in ${place.name} before deleting`).toBe(true);
      }
    }

    await deleteMemory(userId, made.memoryId);
    await deleteNote(userId, made.noteId);
    await deleteItem(userId, made.itemId);
    await deleteAttachment(userId, made.file.id);

    for (const place of PLACES) {
      const text = await read(place);
      for (const mark of Object.values(marks).flat()) {
        expect(text, `"${mark}" in ${place.name} after deleting`).not.toContain(mark.toLowerCase());
      }
    }

    // A chat reply that quoted it is a record of what was said (O-6), until its chat goes.
    const replies = async () => JSON.stringify((await exportData(userId)).tables.chat_messages);
    for (const word of Object.values(WORD)) expect(await replies()).toContain(word);
    await deleteSession(userId, made.chatId);
    expect((await exportData(userId)).tables.chat_messages).toEqual([]);
  });

  it("withdraws what still waits from a deleted Inbox item, and keeps what was accepted", async () => {
    const made = await makeEverything();
    await rejectMemory(
      userId,
      (await prisma.aiMemory.findFirstOrThrow({ where: { userId, status: "PENDING" } })).id,
    );
    await remember("Feeds it on Fridays", { type: "INBOX", id: made.itemId });

    await deleteItem(userId, made.itemId);

    const actions = await prisma.aiAction.findMany({
      where: { userId, sourceType: "INBOX", sourceId: made.itemId },
    });
    expect(actions).toHaveLength(3);
    expect(actions.map((a) => [a.status, a.payload, a.proposedPayload, a.reason])).toEqual(
      expect.arrayContaining([
        ["EXPIRED", {}, null, null],
        ["REJECTED", {}, null, null],
        ["APPROVED", { title: "Call the plumber" }, null, null],
      ]),
    );
    expect(await prisma.task.count({ where: { userId, id: made.taskId } })).toBe(1);
    // The waiting memory goes; the one marked "Never remember this" is the block list's.
    const memories = await prisma.aiMemory.findMany({
      where: { userId, sourceType: "INBOX" },
      select: { status: true },
    });
    expect(memories).toEqual([{ status: "REJECTED" }]);
  });

  it("doesn't suggest a deleted note again when its Inbox item is sorted again", async () => {
    const item = await captureItem(userId, "Keep the made-up bench");
    const answer = {
      tasks: [],
      decisions: [],
      notes: [{ title: "Keep the bench", body: "It is made-up", pillar: null }],
      ideas: [],
      people: [],
      memories: [],
    };
    const asked: string[] = [];
    setAiProviderForTesting({
      ...fakeProvider,
      async complete(request) {
        asked.push(JSON.stringify(request.messages));
        return { ...(await fakeProvider.complete(request)), content: JSON.stringify(answer) };
      },
    });
    const first = await sortItem(userId, item.id);
    expect(first.suggestions.map((s) => s.title)).toEqual(["Keep the bench"]);
    const { target } = await approveAction(userId, first.suggestions[0]!.id, undefined);
    await deleteNote(userId, target!.id);

    expect((await sortItem(userId, item.id)).suggestions).toEqual([]);
    expect(asked[1]).not.toContain("Keep the bench");
  });

  it("leaves nothing waiting when the item is deleted while the AI reads it", async () => {
    const item = await captureItem(userId, "Water the made-up ferns");
    setAiProviderForTesting({
      ...fakeProvider,
      async complete(request) {
        await deleteItem(userId, item.id);
        return fakeProvider.complete(request);
      },
    });

    await expect(sortItem(userId, item.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await listApprovals(userId, {})).total).toBe(0);
    expect(await prisma.aiAction.count({ where: { userId, status: "PENDING" } })).toBe(0);
  });
});

describe("a deleted memory (C-07)", () => {
  const ITEM = { type: "JOURNAL", id: "journal-1" } as const;
  const memories = () => prisma.aiMemory.findMany({ where: { userId } });

  async function forgotten(content: string) {
    await remember(content, ITEM);
    await deleteMemory(userId, (await memories())[0]!.id);
  }

  it("isn't proposed again from the same source, but can be from another", async () => {
    await forgotten("Prefers the nightjar route.");

    expect(await remember("prefers the Nightjar route!", ITEM)).toMatchObject({ blocked: 1 });
    expect(await memories()).toEqual([]);

    const other = { type: "JOURNAL", id: "journal-2" } as const;
    expect(await remember("Prefers the nightjar route.", other)).toMatchObject({ created: 1 });
  });

  it("keeps only a hash of the words", async () => {
    await forgotten("Prefers the nightjar route.");

    const rows = await prisma.forgottenMemory.findMany({ where: { userId } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ sourceType: "JOURNAL", sourceId: "journal-1" });
    expect(rows[0]!.contentHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(rows)).not.toContain("nightjar");
  });

  it("covers its earlier versions", async () => {
    await remember("Prefers the nightjar route", ITEM);
    const old = (await memories())[0]!;
    await prisma.aiMemory.update({ where: { id: old.id }, data: { status: "SUPERSEDED" } });
    const current = await prisma.aiMemory.create({
      data: {
        userId,
        kind: "PREFERENCE",
        content: "Prefers the heron route",
        status: "ACTIVE",
        sourceType: "MANUAL",
        supersedesId: old.id,
      },
    });

    await deleteMemory(userId, current.id);

    expect(await remember("Prefers the nightjar route", ITEM)).toMatchObject({ blocked: 1 });
    // Typed by hand: there is no source it could come from again.
    expect(await prisma.forgottenMemory.count({ where: { userId } })).toBe(1);
  });

  it("stays blocked from every source after “Never remember this”", async () => {
    await remember("Prefers the nightjar route", ITEM);
    await rejectMemory(userId, (await memories())[0]!.id);

    const other = { type: "JOURNAL", id: "journal-2" } as const;
    expect(await remember("Prefers the nightjar route", other)).toMatchObject({ blocked: 1 });
  });
});
