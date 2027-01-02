import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { GET } from "@/app/api/search/route";
import { toDbDate } from "@/lib/dates";
import { prisma } from "@/lib/db";
import type { SearchResult } from "@/lib/validations/search";
import { createSession } from "@/server/auth/session";
import { SOURCES } from "@/server/search/sources";

/** Universal search (FR-SRC-01/02, API §7.6a). Made-up data only. */
const ORIGIN = "http://localhost:3000";

let token = "";
let userId = "";
let otherId = "";

async function find(q: string, cookie = token) {
  const res = await GET(
    new NextRequest(`${ORIGIN}/api/search?${new URLSearchParams({ q })}`, {
      headers: { origin: ORIGIN, cookie: `plos_session=${cookie}` },
    }),
  );
  const json = (await res.json()) as { data?: SearchResult[]; meta?: { partial: boolean } };
  return { status: res.status, results: json.data ?? [], partial: json.meta?.partial };
}

/** The made-up word put into one field of one record, e.g. "zzdose". */
const word = (field: string) => `zz${field.toLowerCase()}`;
const day = toDbDate("2026-11-12");

interface Made {
  id: string;
  href: string;
}
interface Case {
  type: string;
  /** The fields that are searched; each gets its own word. */
  fields: string[];
  make: (owner: string) => Promise<Made>;
}

const session = (owner: string, over: { title?: string; archivedAt?: Date } = {}) =>
  prisma.chatSession.create({ data: { userId: owner, ...over } });

const transaction = async (owner: string, over: { note: string | null; category: string }) => {
  const batch = await prisma.importBatch.create({
    data: { userId: owner, source: "FINANCE_CLARITY_CSV", contentHash: `h-${owner}` },
  });
  const category = await prisma.financeCategory.create({
    data: { userId: owner, name: over.category, class: "SPEND" },
  });
  return prisma.financeTransaction.create({
    data: {
      userId: owner,
      importBatchId: batch.id,
      categoryId: category.id,
      occurredOn: day,
      direction: "EXPENSE",
      amount: "4321.09",
      sourceCategory: over.category,
      class: "SPEND",
      classSource: "CATEGORY",
      note: over.note,
      fingerprint: `fp-${owner}`,
    },
  });
};

const review = async (owner: string, answers: Record<string, string>) => {
  const pillar = await prisma.pillar.create({
    data: { userId: owner, key: "HEALTH", name: "Health", icon: "heart-pulse", sortOrder: 1 },
  });
  return prisma.review.create({
    data: {
      userId: owner,
      weekStart: toDbDate("2026-11-09"),
      pillars: { create: { userId: owner, pillarId: pillar.id, ...answers } },
    },
  });
};

const words = (fields: string[]) => Object.fromEntries(fields.map((f) => [f, word(f)]));

const CASES: Case[] = [
  {
    type: "task",
    fields: ["title", "notes"],
    make: async (userId) => {
      const row = await prisma.task.create({
        data: { userId, title: word("title"), notes: word("notes") },
      });
      return { id: row.id, href: `/tasks?item=${row.id}` };
    },
  },
  {
    type: "project",
    fields: ["title", "description", "notes"],
    make: async (userId) => {
      const row = await prisma.project.create({
        data: {
          userId,
          title: word("title"),
          description: word("description"),
          notes: word("notes"),
        },
      });
      return { id: row.id, href: `/projects/${row.id}` };
    },
  },
  {
    type: "goal",
    fields: ["title", "description"],
    make: async (userId) => {
      const row = await prisma.goal.create({
        data: { userId, title: word("title"), description: word("description") },
      });
      return { id: row.id, href: `/goals?item=${row.id}` };
    },
  },
  {
    type: "habit",
    fields: ["title", "description"],
    make: async (userId) => {
      const row = await prisma.habit.create({
        data: { userId, title: word("title"), description: word("description") },
      });
      return { id: row.id, href: "/habits" };
    },
  },
  {
    type: "inbox",
    fields: ["content"],
    make: async (userId) => {
      const row = await prisma.inboxItem.create({ data: { userId, content: word("content") } });
      return { id: row.id, href: `/inbox?item=${row.id}` };
    },
  },
  {
    type: "note",
    fields: ["title", "body", "url", "options", "reasoning", "expected"],
    make: async (userId) => {
      const row = await prisma.note.create({
        data: {
          userId,
          kind: "DECISION",
          title: word("title"),
          body: word("body"),
          url: `https://example.test/${word("url")}`,
          options: word("options"),
          reasoning: word("reasoning"),
          expected: word("expected"),
        },
      });
      return { id: row.id, href: `/library?item=${row.id}` };
    },
  },
  {
    type: "file",
    fields: ["name", "text"],
    make: async (userId) => {
      const note = await prisma.note.create({ data: { userId, title: "Papers" } });
      const row = await prisma.attachment.create({
        data: {
          userId,
          noteId: note.id,
          name: word("name"),
          contentType: "application/pdf",
          sizeBytes: 1,
          path: `${userId}/files/${randomUUID()}`,
          textStatus: "DONE",
          textSource: "PDF",
          text: word("text"),
        },
      });
      return { id: row.id, href: `/library?item=${note.id}` };
    },
  },
  {
    type: "journal",
    fields: ["contentText", "oneThing", "did", "offTrack"],
    make: async (userId) => {
      await prisma.journal.create({
        data: { userId, date: day, contentJson: {}, contentText: word("contentText") },
      });
      await prisma.dailyEntry.create({
        data: {
          userId,
          date: day,
          oneThing: word("oneThing"),
          did: word("did"),
          offTrack: word("offTrack"),
        },
      });
      return { id: "2026-11-12", href: "/journal?item=2026-11-12" };
    },
  },
  {
    type: "person",
    fields: ["name", "relationship", "city", "notes"],
    make: async (userId) => {
      const row = await prisma.person.create({
        data: { userId, ...words(["relationship", "city", "notes"]), name: word("name") },
      });
      return { id: row.id, href: `/relations/${row.id}` };
    },
  },
  {
    type: "key_date",
    fields: ["title"],
    make: async (userId) => {
      const row = await prisma.keyDate.create({
        data: { userId, title: word("title"), date: day },
      });
      return { id: row.id, href: "/relations" };
    },
  },
  {
    type: "business",
    fields: ["name"],
    make: async (userId) => {
      const row = await prisma.business.create({
        data: { userId, name: word("name"), slug: "made-up", type: "SAAS" },
      });
      return { id: row.id, href: `/businesses/${row.id}` };
    },
  },
  {
    type: "learning",
    fields: ["title", "provider", "notes", "url"],
    make: async (userId) => {
      const row = await prisma.learningItem.create({
        data: {
          userId,
          title: word("title"),
          provider: word("provider"),
          notes: word("notes"),
          url: `https://example.test/${word("url")}`,
        },
      });
      return { id: row.id, href: "/learning" };
    },
  },
  {
    type: "review",
    fields: ["summary", "nowText", "targetText", "nextText"],
    make: async (userId) => {
      const row = await review(userId, words(["summary", "nowText", "targetText", "nextText"]));
      return { id: row.id, href: `/reviews/${row.id}` };
    },
  },
  {
    type: "vision",
    fields: ["title"],
    make: async (userId) => {
      const row = await prisma.vision.create({
        data: { userId, title: word("title"), sortOrder: 0 },
      });
      return { id: row.id, href: "/board" };
    },
  },
  {
    type: "focus",
    fields: ["text", "why"],
    make: async (userId) => {
      const row = await prisma.focus.create({
        data: {
          userId,
          text: word("text"),
          why: word("why"),
          startDate: toDbDate("2026-11-01"),
          endDate: toDbDate("2027-01-29"),
        },
      });
      return { id: row.id, href: "/board" };
    },
  },
  {
    type: "life_event",
    fields: ["title", "notes"],
    make: async (userId) => {
      const row = await prisma.lifeEvent.create({
        data: { userId, date: day, kind: "HOME", title: word("title"), notes: word("notes") },
      });
      return { id: row.id, href: "/profile" };
    },
  },
  {
    type: "memory",
    fields: ["content"],
    make: async (userId) => {
      const row = await prisma.aiMemory.create({
        data: {
          userId,
          kind: "FACT",
          content: word("content"),
          status: "ACTIVE",
          sourceType: "MANUAL",
        },
      });
      return { id: row.id, href: "/settings/memory" };
    },
  },
  {
    type: "medicine",
    fields: ["name", "dose", "notes"],
    make: async (userId) => {
      const row = await prisma.medication.create({
        data: {
          userId,
          name: word("name"),
          dose: word("dose"),
          notes: word("notes"),
          timesMin: [480],
          startDate: day,
        },
      });
      return { id: row.id, href: "/health" };
    },
  },
  {
    type: "checkup",
    fields: ["type", "notes"],
    make: async (userId) => {
      const row = await prisma.checkup.create({
        data: { userId, type: word("type"), notes: word("notes") },
      });
      return { id: row.id, href: "/health" };
    },
  },
  {
    type: "transaction",
    fields: ["note", "category"],
    make: async (userId) => {
      const row = await transaction(userId, { note: word("note"), category: word("category") });
      return { id: row.id, href: "/finance?tab=transactions&month=2026-11" };
    },
  },
  {
    type: "chat",
    fields: ["content"],
    make: async (userId) => {
      const chat = await session(userId);
      await prisma.chatMessage.create({
        data: { userId, sessionId: chat.id, role: "USER", content: word("content") },
      });
      return { id: chat.id, href: `/chat?s=${chat.id}` };
    },
  },
];

beforeEach(async () => {
  await prisma.user.deleteMany();
  userId = (await prisma.user.create({ data: { email: "find@example.test", passwordHash: "x" } }))
    .id;
  otherId = (await prisma.user.create({ data: { email: "find2@example.test", passwordHash: "x" } }))
    .id;
  token = (await createSession(userId, "vitest")).token;
});

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe("GET /api/search", () => {
  it("finds the owner's records and never another user's", async () => {
    await prisma.task.create({ data: { userId, title: "Renew the Zebra permit" } });
    await prisma.inboxItem.create({ data: { userId, content: "zebra crossing idea" } });
    await prisma.task.create({ data: { userId: otherId, title: "Zebra secret" } });

    const { status, results, partial } = await find("zebra");

    expect(status).toBe(200);
    expect(partial).toBe(false);
    expect(results.map((r) => r.title).sort()).toEqual([
      "Renew the Zebra permit",
      "zebra crossing idea",
    ]);
  });

  it("needs every word and leaves out converted inbox items", async () => {
    await prisma.task.create({ data: { userId, title: "Zebra permit" } });
    await prisma.inboxItem.create({
      data: { userId, content: "zebra permit", state: "CONVERTED", convertedType: "task" },
    });

    expect((await find("zebra permit")).results.map((r) => r.type)).toEqual(["task"]);
    expect((await find("zebra giraffe")).results).toEqual([]);
  });

  it("refuses a short query and a missing session", async () => {
    expect((await find("z")).status).toBe(422);
    expect((await find("zebra", "nope")).status).toBe(401);
  });

  it("has a case here for every kind it searches", () => {
    expect(CASES.map((c) => c.type).sort()).toEqual(SOURCES.map((s) => s.type).sort());
  });

  it.each(CASES)(
    "finds a $type by each field, for its owner only",
    async ({ type, fields, make }) => {
      await make(otherId);
      for (const field of fields) {
        expect((await find(word(field))).results, field).toEqual([]);
      }

      const { id, href } = await make(userId);
      for (const field of fields) {
        const { results, partial } = await find(word(field).toUpperCase());
        expect(partial, field).toBe(false);
        expect(
          results.map((r) => [r.type, r.id, r.href]),
          field,
        ).toContainEqual([type, id, href]);
        expect(results.filter((r) => r.type === type)).toHaveLength(1);
      }
    },
  );

  it("marks what is finished or archived, and still finds it", async () => {
    const at = new Date();
    await prisma.task.create({ data: { userId, title: "quokka", completedAt: at } });
    await prisma.project.create({ data: { userId, title: "quokka", stage: "ARCHIVED" } });
    await prisma.goal.create({ data: { userId, title: "quokka", completedAt: at } });
    await prisma.habit.create({ data: { userId, title: "quokka", archivedAt: at } });
    await prisma.person.create({ data: { userId, name: "quokka", archivedAt: at } });
    await prisma.business.create({
      data: { userId, name: "quokka", slug: "quokka", type: "SAAS", archivedAt: at },
    });
    await prisma.learningItem.create({ data: { userId, title: "quokka", status: "COMPLETED" } });
    await prisma.vision.create({
      data: { userId, title: "quokka", sortOrder: 0, archivedAt: at },
    });
    await prisma.focus.create({
      data: {
        userId,
        text: "quokka",
        status: "ABANDONED",
        startDate: toDbDate("2026-11-01"),
        endDate: toDbDate("2027-01-29"),
      },
    });
    await prisma.medication.create({
      data: { userId, name: "quokka", dose: "1", timesMin: [480], startDate: day, active: false },
    });
    const chat = await session(userId, { title: "Old chat", archivedAt: at });
    await prisma.chatMessage.create({
      data: { userId, sessionId: chat.id, role: "ASSISTANT", content: "About a **quokka**" },
    });

    const { results } = await find("quokka");

    expect(Object.fromEntries(results.map((r) => [r.type, r.mark]))).toEqual({
      task: "Done",
      project: "Archived",
      goal: "Completed",
      habit: "Archived",
      person: "Archived",
      business: "Archived",
      learning: "Completed",
      vision: "Archived",
      focus: "Abandoned",
      medicine: "Stopped",
      chat: "Archived",
    });
    expect(results.find((r) => r.type === "chat")?.excerpt).toBe("About a quokka");
  });

  it("finds only memories in use", async () => {
    for (const status of ["PENDING", "REJECTED", "SUPERSEDED"] as const) {
      await prisma.aiMemory.create({
        data: { userId, kind: "FACT", content: `quokka ${status}`, status, sourceType: "MANUAL" },
      });
    }
    expect((await find("quokka")).results).toEqual([]);
  });

  it("shows a transaction's note, category and date, never its amount", async () => {
    const row = await transaction(userId, { note: "quokka food", category: "Pets" });

    const { results } = await find("quokka pets");

    expect(results).toEqual([
      {
        type: "transaction",
        group: "Transactions",
        id: row.id,
        title: "quokka food",
        excerpt: expect.stringMatching(/^Pets · .*12 Nov/),
        href: "/finance?tab=transactions&month=2026-11",
        pillarKey: null,
        mark: null,
      },
    ]);
    expect(JSON.stringify(results)).not.toMatch(/4,?321/);
  });

  it("links a key date to its person, and gives one result per review and chat", async () => {
    const person = await prisma.person.create({ data: { userId, name: "Asha" } });
    await prisma.keyDate.create({
      data: { userId, personId: person.id, title: "quokka day", date: day },
    });
    const done = await review(userId, { summary: "quokka week" });
    const career = await prisma.pillar.create({
      data: { userId, key: "CAREER", name: "Career", icon: "briefcase", sortOrder: 2 },
    });
    await prisma.reviewPillar.create({
      data: { userId, reviewId: done.id, pillarId: career.id, nextText: "more quokka" },
    });
    const chat = await session(userId);
    await prisma.chatMessage.createMany({
      data: ["quokka one", "quokka two"].map((content) => ({
        userId,
        sessionId: chat.id,
        role: "USER" as const,
        content,
      })),
    });

    const { results } = await find("quokka");

    expect(results.map((r) => [r.type, r.href]).sort()).toEqual([
      ["chat", `/chat?s=${chat.id}`],
      ["key_date", `/relations/${person.id}`],
      ["review", `/reviews/${done.id}`],
    ]);
  });

  it("finds Hindi and Marathi words as whole words", async () => {
    await prisma.task.create({ data: { userId, title: "कौशल विकास" } });
    await prisma.task.create({ data: { userId, title: "क श ल" } });

    expect((await find("कौशल")).results.map((r) => r.title)).toEqual(["कौशल विकास"]);
  });

  it("answers in under a second with 5,000 tasks and 1,000 notes", async () => {
    const filler = "made-up words about an ordinary day ".repeat(8);
    await prisma.task.createMany({
      data: Array.from({ length: 5_000 }, (_, i) => ({
        userId,
        title: `Task ${i}`,
        notes: filler,
      })),
    });
    await prisma.note.createMany({
      data: Array.from({ length: 1_000 }, (_, i) => ({
        userId,
        title: `Note ${i}`,
        body: filler,
      })),
    });
    // A word that is nowhere makes every row be read. The best of three, so a
    // busy CI runner doesn't fail it.
    const times: number[] = [];
    for (let run = 0; run < 3; run++) {
      const started = performance.now();
      const { status, partial } = await find("nowhere ordinary");
      times.push(performance.now() - started);
      expect([status, partial]).toEqual([200, false]);
    }
    expect((await find("ordinary")).results.length).toBe(10);
    expect(Math.min(...times)).toBeLessThan(1_000);
  }, 60_000);
});
