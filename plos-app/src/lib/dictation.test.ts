import { describe, expect, it } from "vitest";
import { appendSpoken, dictationProblem, nextToSpeak, reveal, speakable } from "./dictation";

describe("appendSpoken", () => {
  it("adds what was heard after what's there", () => {
    expect(appendSpoken("", " call mum ")).toBe("call mum");
    expect(appendSpoken("call mum", "today")).toBe("call mum today");
    expect(appendSpoken("list:\n", "tent")).toBe("list:\ntent");
    expect(appendSpoken("kept", "  ")).toBe("kept");
  });
});

describe("dictationProblem", () => {
  it("says nothing for silence or a stop, and how to fix the rest", () => {
    expect(dictationProblem("no-speech")).toBeNull();
    expect(dictationProblem("aborted")).toBeNull();
    expect(dictationProblem("not-allowed")).toContain("Allow the microphone");
    expect(dictationProblem("something-new")).toContain("type instead");
  });
});

describe("reading a reply aloud", () => {
  it("drops Markdown marks", () => {
    expect(speakable("- **Call** [the bank](/tasks)")).toBe("Call the bank");
  });

  it("speaks whole sentences as they arrive, then the rest", () => {
    const first = nextToSpeak("Yes. It costs 2.5 la", 0, false);
    expect(first).toEqual({ say: "Yes.", upto: 4 });
    expect(nextToSpeak("Yes. It costs 2.5 lakh", first.upto, false).say).toBe("");
    expect(nextToSpeak("Yes. It costs 2.5 lakh", first.upto, true).say).toBe("It costs 2.5 lakh");
  });
});

describe("reveal", () => {
  it("moves forward a little at a time and stops at the end", () => {
    expect(reveal(0, 1000, 16)).toBeLessThan(10);
    expect(reveal(0, 5, 16)).toBe(1);
    expect(reveal(4, 5, 1000)).toBe(5);
  });
});
