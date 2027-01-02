import { describe, expect, it, vi } from "vitest";
import { appRouteFor, openLink } from "./links";

// The links are pure apart from these native modules, which can't load in Node.
const opened = vi.hoisted(() => ({ pushed: [] as string[], browser: [] as string[] }));
vi.mock("expo-router", () => ({
  router: { push: (route: string) => void opened.pushed.push(route) },
}));
vi.mock("expo-linking", () => ({
  openURL: async (url: string) => void opened.browser.push(url),
}));
vi.mock("~/lib/build", () => ({ build: { apiUrl: "https://plos.example" } }));
vi.mock("lucide-react-native", () => {
  const names =
    "Activity BarChart3 Bell BookText Brain CalendarDays CheckCheck ClipboardCheck FolderKanban " +
    "GraduationCap HeartPulse Inbox LayoutGrid Link2 Lock MessageSquare Repeat Settings Sparkle " +
    "SquareCheck Store Target Users Wallet";
  return Object.fromEntries(names.split(" ").map((name) => [name, () => null]));
});

/** Each search type with the link the server gives it (API §7.6a, story B-05). */
const IN_THE_APP: [type: string, href: string][] = [
  ["task", "/tasks?item=a1"],
  ["project", "/projects/a1"],
  ["goal", "/goals?item=a1"],
  ["person", "/relations/a1"],
  ["business", "/businesses/a1"],
  ["memory", "/settings/memory"],
  ["journal", "/journal?item=2026-12-31"],
  ["inbox", "/inbox?item=a1"],
  ["habit", "/habits"],
  ["learning", "/learning"],
  ["key_date of a person", "/relations/a1"],
  ["key_date", "/relations"],
  ["life_event", "/profile"],
  ["vision and focus", "/board"],
  ["review", "/reviews/a1"],
  ["medicine and checkup", "/health"],
  ["transaction", "/finance?tab=transactions"],
  ["chat", "/chat?s=a1"],
];

describe("search result links (FR-SRC-03)", () => {
  it.each(IN_THE_APP)("%s opens the app's own screen", async (_type, href) => {
    opened.pushed.length = 0;
    await openLink(href);
    expect(opened.pushed).toEqual([href]);
    expect(opened.browser).toEqual([]);
  });

  it("opens the Library, which has no screen yet, on the website", async () => {
    opened.pushed.length = 0;
    opened.browser.length = 0;
    expect(appRouteFor("/library?item=a1")).toBeNull();
    await openLink("/library?item=a1");
    expect(opened.browser).toEqual(["https://plos.example/library?item=a1"]);
    expect(opened.pushed).toEqual([]);
  });

  it("opens a kind this app has never heard of wherever its link leads", async () => {
    opened.pushed.length = 0;
    opened.browser.length = 0;
    await openLink("/something-new/a1");
    await openLink("/tasks?item=b2");
    expect(opened.browser).toEqual(["https://plos.example/something-new/a1"]);
    expect(opened.pushed).toEqual(["/tasks?item=b2"]);
  });
});
