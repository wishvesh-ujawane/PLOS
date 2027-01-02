import { describe, expect, it, vi } from "vitest";
import { searchLibrary } from "./library";

const findMany = vi.hoisted(() => vi.fn<(args: { where: object }) => Promise<object[]>>());
vi.mock("@/lib/db", () => ({ prisma: { note: { findMany } } }));

const note = (over: object) => ({
  id: "n1",
  kind: "NOTE",
  title: "Flat",
  body: "",
  url: null,
  options: null,
  reasoning: null,
  expected: null,
  reviewOn: null,
  outcome: null,
  createdAt: new Date("2027-01-02T06:00:00.000Z"),
  attachments: [],
  ...over,
});

describe("searchLibrary (FR-LIB-05)", () => {
  it("asks the database only for the owner's items that the AI may use", async () => {
    findMany.mockResolvedValueOnce([]);
    await searchLibrary("u1", "flat", "DECISION");
    expect(findMany.mock.calls.at(-1)![0].where).toMatchObject({
      userId: "u1",
      useWithAi: true,
      kind: "DECISION",
    });
  });

  it("gives a decision's reasons, cut short, and a note no decision fields", async () => {
    findMany.mockResolvedValueOnce([
      note({
        id: "d",
        kind: "DECISION",
        reasoning: "Flat prices. ".repeat(100),
        outcome: "Reviewed 2027-03-10\nSame again: Yes\nThe rent held.",
      }),
      note({ id: "n", body: "About the flat" }),
    ]);
    const { items } = await searchLibrary("u1", "flat");
    expect(items[0]).toMatchObject({
      date: "2027-01-02",
      link: "/library?item=d",
      pastReviews: expect.stringContaining("The rent held."),
    });
    expect(items[0]!.reasoning!.length).toBeLessThanOrEqual(502);
    expect(items[1]).not.toHaveProperty("reasoning");
  });

  it("gives short excerpts of a Library item's files, marked as data", async () => {
    findMany.mockResolvedValueOnce([
      note({
        title: "Lease",
        attachments: [{ name: "lease.pdf", text: `${"filler ".repeat(100)}the deposit is paid` }],
      }),
    ]);
    const { items } = await searchLibrary("u1", "deposit");
    const [file] = items[0]!.files!;
    expect(file!.name).toBe("lease.pdf");
    expect(file!.excerpt).toMatch(/^<data name="file_text">\n…/);
    expect(file!.excerpt).toContain("deposit is paid");
    expect(file!.excerpt.length).toBeLessThan(400);
    // Files are only looked at through items the AI may use.
    expect(findMany.mock.calls.at(-1)![0].where).toMatchObject({ useWithAi: true });
  });

  it("finds nothing without asking when there is nothing to look for", async () => {
    const calls = findMany.mock.calls.length;
    expect(await searchLibrary("u1", "?!")).toEqual({ items: [] });
    expect(findMany.mock.calls).toHaveLength(calls);
  });
});
