import { describe, expect, it, vi } from "vitest";
import type { QueuedChange } from "~/lib/sync/outbox";
import { doneTaskIds, plural } from "./waiting";

vi.mock("expo-router", () => ({ router: { push: vi.fn() } }));
// Icons are React Native components; the link rules only need the routes.
vi.mock("lucide-react-native", () => {
  const icon = () => null;
  const names = [
    "Activity",
    "BarChart3",
    "Bell",
    "BookText",
    "Brain",
    "CalendarDays",
    "CheckCheck",
    "ClipboardCheck",
    "FolderKanban",
    "GraduationCap",
    "HeartPulse",
    "Inbox",
    "LayoutGrid",
    "Library",
    "Link2",
    "Lock",
    "MessageSquare",
    "Repeat",
    "Settings",
    "Sparkle",
    "SquareCheck",
    "Store",
    "Target",
    "Users",
    "Wallet",
  ];
  return Object.fromEntries(names.map((name) => [name, icon]));
});
vi.mock("expo-linking", () => ({ openURL: vi.fn() }));
vi.mock("~/lib/build", () => ({ build: { apiUrl: "https://plos.example" } }));

const change = (action: string, path: string, id: number): QueuedChange => ({
  id,
  action,
  method: "POST",
  path,
  body: null,
  label: "Task",
  createsId: null,
  idempotencyKey: `k${id}`,
  createdAt: "2026-12-18T10:00:00.000Z",
  attempts: 0,
  nextAttemptAt: null,
  issue: null,
});

describe("Board with waiting changes", () => {
  it("shows tasks ticked on this phone as done, unless undone after", () => {
    const done = doneTaskIds([
      change("task.complete", "/api/tasks/a/complete", 1),
      change("task.complete", "/api/tasks/b/complete", 2),
      change("task.uncomplete", "/api/tasks/b/uncomplete", 3),
    ]);
    expect([...done]).toEqual(["a"]);
  });

  it("writes counts in words", () => {
    expect([plural(1, "block"), plural(3, "block")]).toEqual(["1 block", "3 blocks"]);
  });
});

describe("links from the server", () => {
  it("opens screens the app has in the app, and the rest on the website", async () => {
    const { appRouteFor, choiceFrom } = await import("~/features/shell/links");
    // The query comes along, so the screen opens on what the link is about.
    expect(appRouteFor("/tasks?view=OVERDUE")).toBe("/tasks?view=OVERDUE");
    expect(appRouteFor("/finance?tab=budgets#top")).toBe("/finance?tab=budgets");
    expect(choiceFrom("budgets", ["overview", "budgets"], "overview")).toBe("budgets");
    expect(choiceFrom("nonsense", ["overview", "budgets"], "overview")).toBe("overview");
    expect(choiceFrom(undefined, ["overview", "budgets"], "overview")).toBe("overview");
    expect(appRouteFor("/inbox")).toBe("/inbox");
    expect(appRouteFor("/relations/abc")).toBe("/relations/abc");
    expect(appRouteFor("/reviews/r1")).toBe("/reviews/r1");
    expect(appRouteFor("/settings/data/export")).toBe("/settings");
    expect(appRouteFor("/settings/ai")).toBe("/settings/ai");
    expect(appRouteFor("/settings/unknown")).toBe("/settings");
    expect(appRouteFor("/profile")).toBe("/profile");
    expect(appRouteFor("/today")).toBe("/today");
    expect(appRouteFor("/board")).toBe("/board");
    expect(appRouteFor("/pillars/health")).toBe("/pillars/health");
  });

  it("opens other links on the PLOS website, never on another site", async () => {
    const { openLink } = await import("~/features/shell/links");
    const Linking = await import("expo-linking");
    await openLink("//elsewhere.test/page");
    expect(Linking.openURL).toHaveBeenLastCalledWith("https://plos.example/elsewhere.test/page");
  });
});
