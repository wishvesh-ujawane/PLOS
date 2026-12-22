import { describe, expect, it } from "vitest";
import type { QueuedChange } from "~/lib/sync/outbox";
import { changeFor, type QueueAction } from "~/lib/sync/registry";
import { checkTaskEdit, checkTaskForm, estimateLabel, formFromTask, storedTaskForm } from "./form";
import {
  addSubtask,
  completeTask,
  createTask,
  deleteSubtask,
  deleteTask,
  setSubtaskDone,
  uncompleteTask,
  updateTask,
} from "./offline";
import type { Task, TaskDetail } from "./schemas";
import { inView, withWaitingDetail, withWaitingTasks } from "./waiting";

const TODAY = "2026-12-18";
const AT = "2026-12-18T10:00:00.000Z";
let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;

function queued<I>(action: QueueAction<I>, input: I): QueuedChange {
  const { change } = changeFor(action, input, uuid);
  return {
    ...change,
    id: ++n,
    idempotencyKey: uuid(),
    createdAt: AT,
    attempts: 0,
    nextAttemptAt: null,
    issue: null,
  };
}

/** The change `updateTask` queues, without what the queue adds. */
const edited = (from?: Task) =>
  changeFor(updateTask, { id: "t1", title: "New", patch: { title: "New" }, from }, uuid).change;

const task = (id: string, over: Partial<Task> = {}): Task => ({
  id,
  title: `Made-up ${id}`,
  notes: null,
  priority: "P3",
  dueDate: TODAY,
  plannedFor: null,
  estimateMin: null,
  repeatRule: "NONE",
  completedAt: null,
  sortOrder: 0,
  source: "MANUAL",
  pillarId: null,
  projectId: null,
  goalId: null,
  personId: null,
  createdAt: AT,
  updatedAt: AT,
  isOverdue: false,
  aiBadge: null,
  subtaskCounts: { done: 0, total: 0 },
  project: null,
  ...over,
});

describe("task views (API §7.5)", () => {
  it("follow the server's rules", () => {
    const open = { dueDate: null, plannedFor: null, projectId: null, completedAt: null };
    expect(inView({ ...open, dueDate: "2026-12-10" }, "TODAY", TODAY)).toBe(true);
    expect(inView({ ...open, plannedFor: TODAY }, "TODAY", TODAY)).toBe(true);
    expect(inView({ ...open, dueDate: "2026-12-24" }, "WEEK", TODAY)).toBe(true);
    expect(inView({ ...open, dueDate: "2026-12-25" }, "WEEK", TODAY)).toBe(false);
    expect(inView({ ...open, dueDate: "2026-12-17" }, "OVERDUE", TODAY)).toBe(true);
    expect(inView({ ...open, plannedFor: "2026-12-01" }, "INBOX", TODAY)).toBe(true);
    expect(inView({ ...open, projectId: "p" }, "INBOX", TODAY)).toBe(false);
    expect(inView({ ...open, completedAt: AT }, "ALL", TODAY)).toBe(false);
    expect(inView({ ...open, completedAt: AT }, "DONE", TODAY)).toBe(true);
  });
});

describe("tasks with waiting changes (ARCHITECTURE §19.5)", () => {
  it("adds a new task to the views it belongs to and the filters it matches", () => {
    const create = queued(createTask, { title: "Renew passport", plannedFor: TODAY });
    const today = withWaitingTasks([task("a")], "TODAY", TODAY, [create]);
    expect(today.map((t) => [t.title, t.waiting])).toEqual([
      ["Made-up a", false],
      ["Renew passport", true],
    ]);
    expect(withWaitingTasks([], "INBOX", TODAY, [create])).toEqual([]);
    expect(withWaitingTasks([], "TODAY", TODAY, [create], { source: "AI" })).toEqual([]);
  });

  it("moves edited tasks out of a view they no longer belong to", () => {
    const later = queued(updateTask, { id: "a", title: "A", patch: { dueDate: "2027-01-10" } });
    expect(withWaitingTasks([task("a")], "TODAY", TODAY, [later])).toEqual([]);
    const renamed = queued(updateTask, { id: "a", title: "A", patch: { title: "Renamed" } });
    expect(withWaitingTasks([task("a")], "TODAY", TODAY, [renamed])[0]).toMatchObject({
      title: "Renamed",
      waiting: true,
    });
  });

  it("keeps a just-ticked task in place for the undo window, then lets it go", () => {
    const done = queued(completeTask, { id: "a", title: "A" });
    expect(
      withWaitingTasks([task("a")], "TODAY", TODAY, [done], {}, new Set(["a"]))[0],
    ).toMatchObject({ completedAt: AT, waiting: true });
    expect(withWaitingTasks([task("a")], "TODAY", TODAY, [done])).toEqual([]);
    const undo = queued(uncompleteTask, { id: "a", title: "A" });
    expect(withWaitingTasks([task("a")], "TODAY", TODAY, [done, undo])[0]?.completedAt).toBeNull();
  });

  it("drops deleted tasks", () => {
    const remove = queued(deleteTask, { id: "a", title: "A" });
    expect(
      withWaitingTasks([task("a"), task("b")], "ALL", TODAY, [remove]).map((t) => t.id),
    ).toEqual(["b"]);
  });
});

describe("task details with waiting changes", () => {
  const detail = (over: Partial<TaskDetail> = {}): TaskDetail => ({
    ...task("a"),
    subtasks: [{ id: "s1", taskId: "a", title: "Book slot", completedAt: null, sortOrder: 0 }],
    ...over,
  });

  it("shows a task made offline before the server has it", () => {
    const create = queued(createTask, { title: "Offline task" });
    const shown = withWaitingDetail(null, create.createsId as string, TODAY, [create]);
    expect(shown).toMatchObject({ title: "Offline task", subtasks: [], waiting: true });
  });

  it("adds, ticks and removes subtasks and recounts them", () => {
    const add = queued(addSubtask, { taskId: "a", title: "Print form" });
    const tick = queued(setSubtaskDone, { id: "s1", title: "Book slot", completed: true });
    const shown = withWaitingDetail(detail(), "a", TODAY, [add, tick]);
    expect(shown?.subtasks.map((s) => [s.title, s.completedAt !== null])).toEqual([
      ["Book slot", true],
      ["Print form", false],
    ]);
    expect(shown?.subtaskCounts).toEqual({ done: 1, total: 2 });
    const remove = queued(deleteSubtask, { id: "s1", title: "Book slot" });
    expect(withWaitingDetail(detail(), "a", TODAY, [remove])?.subtasks).toEqual([]);
  });

  it("is gone once deleted", () => {
    expect(
      withWaitingDetail(detail(), "a", TODAY, [queued(deleteTask, { id: "a", title: "A" })]),
    ).toBeNull();
  });
});

describe("editing a task", () => {
  it("sends only the fields the owner changed", () => {
    const saved = task("a", { notes: "Bring photos", dueDate: "2026-12-20" });
    const form = { ...formFromTask(saved, TODAY), title: " Renew passport ", notes: "" };
    expect(checkTaskEdit(form, ["title", "notes"], saved, TODAY)).toEqual({
      ok: true,
      title: "Renew passport",
      patch: { title: "Renew passport", notes: null },
    });
  });

  it("turns Add to Today into the planned day, and leaves another day's plan alone", () => {
    const saved = task("a", { plannedFor: TODAY });
    const off = { ...formFromTask(saved, TODAY), today: false };
    expect(checkTaskEdit(off, ["today"], saved, TODAY)).toMatchObject({
      patch: { plannedFor: null },
    });
    const other = task("b", { plannedFor: "2026-12-20" });
    expect(
      checkTaskEdit({ ...formFromTask(other, TODAY), priority: "P1" }, ["priority"], other, TODAY),
    ).toEqual({ ok: true, title: "Made-up b", patch: { priority: "P1" } });
  });

  it("settles on the values as stored", () => {
    const form = { ...formFromTask(task("a"), TODAY), title: " Renew ", estimateMin: "090" };
    expect(storedTaskForm(form)).toMatchObject({ title: "Renew", estimateMin: "90" });
  });
});

describe("task form", () => {
  it("builds the request body with Add to Today and the shared checks", () => {
    const form = {
      ...formFromTask(null, TODAY),
      title: "  Renew  ",
      today: true,
      estimateMin: "90",
    };
    const result = checkTaskForm(form, null, TODAY);
    expect(result).toEqual({
      ok: true,
      body: expect.objectContaining({
        title: "Renew",
        plannedFor: TODAY,
        estimateMin: 90,
        notes: null,
      }),
    });
  });

  it("keeps a plan for another day unless Add to Today replaces it", () => {
    const planned = task("a", { plannedFor: "2026-12-20" });
    const result = checkTaskForm(formFromTask(planned, TODAY), planned, TODAY);
    expect(result.ok && result.body.plannedFor).toBe("2026-12-20");
  });

  it("names the fields to fix", () => {
    const base = formFromTask(null, TODAY);
    expect(checkTaskForm({ ...base, title: " " }, null, TODAY)).toEqual({
      ok: false,
      fields: { title: "Enter a title." },
    });
    expect(checkTaskForm({ ...base, title: "A", dueDate: "2026-02-30" }, null, TODAY)).toEqual({
      ok: false,
      fields: { dueDate: "Enter a real date." },
    });
    expect(checkTaskForm({ ...base, title: "A", estimateMin: "1.5" }, null, TODAY)).toEqual({
      ok: false,
      fields: { estimateMin: "Use whole minutes." },
    });
  });

  it("writes estimates as the web does", () => {
    expect([estimateLabel(null), estimateLabel(30), estimateLabel(60), estimateLabel(95)]).toEqual([
      undefined,
      "30 min",
      "1 h",
      "1 h 35 min",
    ]);
  });
});

describe("a task edited in the form", () => {
  it("carries the version and values it was made on, and still shows at once", () => {
    const saved = task("t1", { notes: "Kept" });
    const change = edited(saved);
    expect(change.base).toEqual({ updatedAt: AT, fields: { title: "Made-up t1" } });
    expect(edited().base).toBeUndefined();
    const waiting = [{ ...queued(updateTask, { id: "t1", title: "New", patch: {} }), ...change }];
    expect(withWaitingTasks([saved], "ALL", TODAY, waiting)[0]).toMatchObject({
      title: "New",
      notes: "Kept",
      waiting: true,
    });
  });
});
