import { describe, expect, it } from "vitest";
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
