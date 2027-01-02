import { describe, expect, it } from "vitest";
import { inboxConvertSchema } from "@/lib/validations/inbox";
import { noteCreateSchema } from "@/lib/validations/note";
import { bodyFrom, formErrors, formFrom, showsLink } from "./note-form";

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
  it("shows a bad link's field whatever the type, and reads To Library's field names", () => {
    expect(showsLink("NOTE", undefined)).toBe(false);
    expect(showsLink("NOTE", "Use a web address starting with https://")).toBe(true);
    const form = { ...formFrom(null), title: "Tides", url: "example.com" };
    expect(noteCreateSchema.safeParse(bodyFrom(form)).error?.issues[0]?.path).toEqual(["url"]);
    const sent = inboxConvertSchema.safeParse({ to: "NOTE", fields: bodyFrom(form) });
    const key = sent.error!.issues[0]!.path.join(".");
    expect(formErrors({ [key]: "Bad link", _root: "Check it" })).toEqual({
      url: "Bad link",
      _root: "Check it",
    });
  });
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
