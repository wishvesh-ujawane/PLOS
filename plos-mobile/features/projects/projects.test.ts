import { describe, expect, it } from "vitest";
import { changeFor } from "~/lib/sync/registry";
import { withWaitingEdits } from "~/lib/sync/overlay";
import type { QueuedChange } from "~/lib/sync/outbox";
import {
  checkProjectForm,
  editProject,
  formFromProject,
  projectEdits,
  type Project,
} from "./schemas";

const project: Project = {
  id: "p1",
  title: "Kitchen",
  description: null,
  notes: null,
  type: "PERSONAL",
  stage: "IDEA",
  pillarId: null,
  milestones: [],
  emoji: null,
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
  taskCounts: { open: 2, done: 1 },
};

describe("projects", () => {
  it("reads milestones one per line and checks with the shared schema", () => {
    const form = { ...formFromProject(null), title: "Garden", milestones: " Dig \n\nPlant " };
    expect(checkProjectForm(form)).toMatchObject({
      ok: true,
      body: { title: "Garden", milestones: ["Dig", "Plant"], description: null },
    });
    expect(checkProjectForm({ ...form, title: "" })).toEqual({
      ok: false,
      fields: { title: "Enter a title." },
    });
  });

  it("shows an offline edit, keeping counts the edit doesn't touch", () => {
    const { change } = changeFor(
      editProject,
      { id: "p1", title: "Kitchen", patch: { stage: "FOCUS" } },
      () => "u",
    );
    const queued: QueuedChange = {
      ...change,
      id: 1,
      idempotencyKey: "k",
      createdAt: "2026-12-18T10:00:00.000Z",
      attempts: 0,
      nextAttemptAt: null,
      issue: null,
    };
    expect(withWaitingEdits([project], [queued], projectEdits)[0]).toMatchObject({
      stage: "FOCUS",
      taskCounts: { open: 2, done: 1 },
      waiting: true,
    });
  });
});
