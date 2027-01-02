import { describe, expect, it, vi } from "vitest";
import { createNote } from "./service";

vi.mock("@/lib/db", () => ({
  prisma: {
    note: {
      create: vi.fn(async ({ data }: { data: object }) => ({
        url: null,
        pillarId: null,
        useWithAi: true,
        ...data,
        id: "n1",
        createdAt: new Date("2027-01-02T06:00:00.000Z"),
        updatedAt: new Date("2027-01-02T06:00:00.000Z"),
      })),
    },
  },
}));

/** Devanagari takes three bytes a letter, the worst a kept answer has to hold. */
const long = (length: number) => "क".repeat(length);

describe("createNote", () => {
  it("answers with a preview small enough to be kept for a repeat (API §3.6)", async () => {
    const note = await createNote("u1", {
      kind: "DECISION",
      title: long(200),
      body: long(100_000),
      options: long(10_000),
      reasoning: long(10_000),
      expected: long(10_000),
    });
    expect(note.truncated).toBe(true);
    expect(note.body).toHaveLength(300);
    // MAX_STORED_BYTES in server/auth/idempotency.ts.
    expect(Buffer.byteLength(JSON.stringify({ ok: true, data: note }))).toBeLessThan(64 * 1024);
  });

  it("leaves a short item whole", async () => {
    const note = await createNote("u1", { title: "Rent, not buy", body: "Flexibility" });
    expect(note).toMatchObject({ body: "Flexibility", truncated: false, reasoning: null });
  });
});
