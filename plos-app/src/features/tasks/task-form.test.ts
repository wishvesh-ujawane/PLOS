import { describe, expect, it } from "vitest";
import { edit, receive, startSync } from "@/components/ui/use-synced-form";
import { addDays, todayIst } from "@/lib/dates";
import { bodyFromForm, describeField, formFromTask } from "./TaskForm";
import type { Task } from "./use-tasks";

const today = todayIst();
const task = (plannedFor: string | null) =>
  ({ title: "Call", priority: "P3", repeatRule: "NONE", plannedFor }) as Task;

describe("the planned day in the task form", () => {
  it("clashes when both sides planned it for another day", () => {
    const mine = edit(startSync(formFromTask(task(addDays(today, 3)))), { plannedFor: today });
    const theirs = formFromTask(task(addDays(today, 5)));
    const now = receive(mine, theirs);
    expect(now.clashes).toEqual(["plannedFor"]);
    expect(now.form.plannedFor).toBe(today);
    expect(describeField(now.base, "plannedFor").label).toBe("Planned day");
  });

  it("follows another day set elsewhere when it wasn't touched here", () => {
    const mine = edit(startSync(formFromTask(task(null))), { title: "Call Asha" });
    const now = receive(mine, formFromTask(task(addDays(today, 5))));
    expect(now.clashes).toEqual([]);
    expect(bodyFromForm(now.form)).toMatchObject({
      title: "Call Asha",
      plannedFor: addDays(today, 5),
    });
  });

  it("starts a new task for today when asked, else without a day", () => {
    expect(bodyFromForm(formFromTask(null, { today: true })).plannedFor).toBe(today);
    expect(bodyFromForm(formFromTask()).plannedFor).toBeNull();
  });
});
