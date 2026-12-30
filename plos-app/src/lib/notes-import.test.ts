import { describe, expect, it } from "vitest";
import { inBatches, notesFromFile, splitLong } from "./notes-import";

describe("splitLong", () => {
  it("cuts at line ends and loses nothing", () => {
    const whole = "one\ntwo\nthree\n";
    const parts = splitLong(whole, 9);
    expect(parts).toEqual(["one\ntwo\n", "three\n"]);
    expect(splitLong("x".repeat(25), 10).join("")).toBe("x".repeat(25));
  });

  it("keeps a two-unit character whole", () => {
    expect(splitLong("ab😀cd", 3)).toEqual(["ab", "😀c", "d"]);
  });
});

describe("notesFromFile", () => {
  it("takes a text or Markdown file as written", () => {
    expect(notesFromFile("Ideas.MD", "\uFEFF# Made up\n\n text ")).toEqual(["# Made up\n\n text "]);
    expect(notesFromFile("empty.txt", " \n")).toEqual([]);
  });

  it("reads a Keep note and skips a trashed one", () => {
    const note = {
      title: "Packing",
      listContent: [
        { text: "Tent", isChecked: true },
        { text: "Torch", isChecked: false },
      ],
    };
    expect(notesFromFile("a.json", JSON.stringify(note))).toEqual([
      "Packing\n\n- [x] Tent\n- [ ] Torch",
    ]);
    expect(
      notesFromFile("b.json", JSON.stringify({ textContent: "old", isTrashed: true })),
    ).toEqual([]);
  });

  it("reads the shown branch of a ChatGPT conversation", () => {
    const say = (role: string, words: string, parent: string | null) => ({
      parent,
      message: { author: { role }, content: { parts: [words] } },
    });
    const chats = [
      {
        title: "Trip",
        current_node: "c",
        mapping: {
          a: say("user", "Where to?", null),
          b: say("assistant", "An unused answer", "a"),
          c: say("assistant", "The hills.", "a"),
        },
      },
    ];
    expect(notesFromFile("conversations.json", JSON.stringify(chats))).toEqual([
      "Trip\n\nYou: Where to?\n\nChatGPT: The hills.",
    ]);
  });

  it("keeps any other JSON file as one note", () => {
    expect(notesFromFile("a.json", '{"other":1}')).toEqual(['{"other":1}']);
  });

  it("refuses what it can't read", () => {
    for (const [name, body] of [
      ["a.pdf", "x"],
      ["a.json", "not json"],
    ] as const) {
      expect(notesFromFile(name, body)).toBeNull();
    }
  });
});

describe("inBatches", () => {
  it("limits each group by count and size", () => {
    expect(inBatches(Array.from({ length: 120 }, () => "a")).map((b) => b.length)).toEqual([
      50, 50, 20,
    ]);
    const big = "x".repeat(600_000);
    expect(inBatches([big, big]).map((b) => b.length)).toEqual([1, 1]);
  });
});
