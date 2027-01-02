import { describe, expect, it } from "vitest";
import { findLink, sharedLink, siteName } from "./links";

const url = (text: string) => findLink(text)?.url ?? null;

describe("finding a link in a text", () => {
  it("finds a link on its own, after a title and inside a sentence", () => {
    expect(findLink("https://www.example.com/tides?day=2#am")).toEqual({
      url: "https://www.example.com/tides?day=2#am",
      site: "example.com",
    });
    expect(url("Tide tables\nhttps://example.com/tides")).toBe("https://example.com/tides");
    expect(url("Look at HTTP://Example.com/a before Friday")).toBe("HTTP://Example.com/a");
  });

  it("takes the first of several links", () => {
    expect(url("https://one.example/a then https://two.example/b")).toBe("https://one.example/a");
  });

  it.each([
    ["Read https://example.com/tides.", "https://example.com/tides"],
    ["Is it https://example.com/tides?!", "https://example.com/tides"],
    ["(see https://example.com/tides).", "https://example.com/tides"],
    ["[https://example.com/tides]", "https://example.com/tides"],
    ["<https://example.com/tides>", "https://example.com/tides"],
    ['"https://example.com/tides",', "https://example.com/tides"],
    ["'https://example.com/tides';", "https://example.com/tides"],
    ["**https://example.com/tides**", "https://example.com/tides"],
    ["[tides](https://example.com/tides)", "https://example.com/tides"],
    ["site: https://example.com:", "https://example.com"],
  ])("leaves punctuation and brackets out of %s", (text, expected) => {
    expect(url(text)).toBe(expected);
  });

  it("keeps the brackets and marks that belong to the address", () => {
    expect(url("(https://example.com/Tide_(sea))")).toBe("https://example.com/Tide_(sea)");
    expect(url("https://example.com/o'brien/")).toBe("https://example.com/o'brien/");
    expect(url("http://[::1]/a")).toBe("http://[::1]/a");
  });

  it.each([
    "No link here.",
    "example.com and www.example.com",
    "javascript:alert(1)",
    "javascript://example.com/%0aalert(1)",
    "ftp://example.com/file",
    "mailto:someone@example.com",
    "data:text/html,<b>hi</b>",
    "git+https://example.com/repo",
    "https:// and http://.",
  ])("finds nothing in %s", (text) => {
    expect(findLink(text)).toBeNull();
  });

  it("goes on past something that only looks like a link", () => {
    expect(url("https://[oops then https://example.com")).toBe("https://example.com");
  });

  it("names the site that would really open", () => {
    expect(findLink("https://bank.example@other.example/login")?.site).toBe("other.example");
  });

  it("stays quick on a very long run of closing brackets", () => {
    expect(url(`https://example.com/${")".repeat(100_000)}`)).toBe("https://example.com/");
  });
});

describe("the site name", () => {
  it("is the host without www.", () => {
    expect(siteName("https://www.Example.com/a")).toBe("example.com");
    expect(siteName("https://news.example.co.in")).toBe("news.example.co.in");
    expect(siteName("https://www.com")).toBe("www.com");
  });

  it("is nothing for an address that isn't a web page", () => {
    expect(siteName("javascript:alert(1)")).toBeNull();
    expect(siteName("https://")).toBeNull();
  });
});

describe("an item that is a saved link", () => {
  it("is only a link", () => {
    expect(sharedLink("  https://example.com/tides  ")).toMatchObject({
      url: "https://example.com/tides",
      title: null,
    });
    expect(sharedLink("<https://example.com/tides>.")?.url).toBe("https://example.com/tides");
  });

  it("is a title and a link, as the phone's share sends it", () => {
    expect(sharedLink("Tide tables\nhttps://example.com/tides")).toMatchObject({
      url: "https://example.com/tides",
      title: "Tide tables",
    });
    expect(sharedLink("Tide tables\r\n\r\nhttps://example.com/tides\n")?.title).toBe("Tide tables");
  });

  it.each([
    "No link",
    "Read https://example.com/tides today",
    "https://example.com/tides\nHigh water at six",
    "https://one.example\nhttps://two.example",
    "Compare https://one.example\nhttps://two.example",
    "Tide tables\nFor June\nhttps://example.com/tides",
  ])("isn't %j", (text) => {
    expect(sharedLink(text)).toBeNull();
  });
});
