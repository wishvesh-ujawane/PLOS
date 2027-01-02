import { describe, expect, it } from "vitest";
import { noteCreateSchema } from "@/lib/validations/note";
import { bodyFrom, formFrom } from "./note-form";

const inbox = (content: string) => ({ id: "i1", content });

describe("a new Library item from the Inbox", () => {
  it("takes a short single line as the title, with no text", () => {
    expect(formFrom(null, inbox("Read about tides"))).toMatchObject({
      title: "Read about tides",
      body: "",
    });
  });

  it("keeps anything longer word for word as the text", () => {
    const content = "# Tides\n\nHigh water at six.  ";
    expect(formFrom(null, inbox(content))).toMatchObject({ title: "Tides", body: content });
  });
});

describe("a saved link from the Inbox", () => {
  const link = "https://www.example.com/tides";

  it("becomes a resource named after its site when it is only a link", () => {
    expect(formFrom(null, inbox(link))).toMatchObject({
      kind: "RESOURCE",
      title: "example.com",
      url: link,
      body: "",
    });
  });

  it("takes the title and the link that the phone's share sends", () => {
    expect(formFrom(null, inbox(`Tide tables\n${link}`))).toMatchObject({
      kind: "RESOURCE",
      title: "Tide tables",
      url: link,
      body: "",
    });
  });

  it("keeps the words of a title that doesn't fit the title field", () => {
    const content = `${"tide ".repeat(60)}\n${link}`;
    expect(formFrom(null, inbox(content))).toMatchObject({
      kind: "RESOURCE",
      url: link,
      body: content,
    });
  });

  it.each([`Read ${link} before Friday`, `Tides\n\nHigh water at six: ${link}\nThen lunch.`])(
    "stays a note, word for word, with a link inside: %j",
    (content) => {
      expect(formFrom(null, inbox(content))).toMatchObject({
        kind: "NOTE",
        url: "",
        body: content,
      });
    },
  );

  it("fills the link field only with what it can hold", () => {
    const fits = `https://example.com/${"a".repeat(1980)}`;
    const tooLong = `${fits}a`;
    expect(formFrom(null, inbox(fits))).toMatchObject({ kind: "RESOURCE", url: fits });
    expect(noteCreateSchema.safeParse(bodyFrom(formFrom(null, inbox(fits)))).success).toBe(true);
    expect(formFrom(null, inbox(tooLong))).toMatchObject({
      kind: "NOTE",
      url: "",
      body: tooLong,
    });
    expect(noteCreateSchema.safeParse({ title: "t", url: tooLong }).success).toBe(false);
  });
});

describe("what an item saves", () => {
  it("drops the decision's fields for any other kind", () => {
    const form = {
      ...formFrom(null),
      title: "Rent",
      reasoning: "Flexibility",
      reviewOn: "2027-06-01",
    };
    expect(bodyFrom(form)).toMatchObject({ reasoning: null, reviewOn: null, pillarId: null });
    expect(bodyFrom({ ...form, kind: "DECISION" })).toMatchObject({
      reasoning: "Flexibility",
      reviewOn: "2027-06-01",
    });
  });
});
