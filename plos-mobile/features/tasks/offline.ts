import type { TaskCreateInput, TaskUpdateInput } from "@/lib/validations/task";
import { madeOn, queueAction } from "~/lib/sync/registry";
import type { Task } from "./schemas";

/**
 * Task changes that work offline (ARCHITECTURE §19.5, PRD FR-MOB-04). Each one
 * names the task's title for Sync issues. Undoing an AI-made task and reading
 * why it was made are online-only.
 */
export const createTask = queueAction<TaskCreateInput>("task.create", {
  creates: true,
  build: (input) => ({
    method: "POST",
    path: "/api/tasks",
    body: input,
    label: `Task: ${input.title}`,
  }),
});

export const updateTask = queueAction<{
  id: string;
  title: string;
  patch: TaskUpdateInput;
  /** The task as the form showed it. */
  from?: Task;
}>("task.update", {
  build: ({ id, title, patch, from }) => ({
    method: "PATCH",
    path: `/api/tasks/${id}`,
    body: patch,
    label: `Task: ${title}`,
    ...madeOn(from, patch),
  }),
});

export const deleteTask = queueAction<{ id: string; title: string }>("task.delete", {
  build: ({ id, title }) => ({
    method: "DELETE",
    path: `/api/tasks/${id}`,
    label: `Delete task: ${title}`,
  }),
});

export const completeTask = queueAction<{ id: string; title: string }>("task.complete", {
  build: ({ id, title }) => ({
    method: "POST",
    path: `/api/tasks/${id}/complete`,
    label: `Done: ${title}`,
  }),
});

export const uncompleteTask = queueAction<{ id: string; title: string }>("task.uncomplete", {
  build: ({ id, title }) => ({
    method: "POST",
    path: `/api/tasks/${id}/uncomplete`,
    label: `Not done: ${title}`,
  }),
});

export const addSubtask = queueAction<{ taskId: string; title: string }>("subtask.create", {
  creates: true,
  build: ({ taskId, title }) => ({
    method: "POST",
    path: `/api/tasks/${taskId}/subtasks`,
    body: { title },
    label: `Subtask: ${title}`,
  }),
});

export const setSubtaskDone = queueAction<{ id: string; title: string; completed: boolean }>(
  "subtask.done",
  {
    build: ({ id, title, completed }) => ({
      method: "PATCH",
      path: `/api/subtasks/${id}`,
      body: { completed },
      label: `Subtask: ${title}`,
    }),
  },
);

export const deleteSubtask = queueAction<{ id: string; title: string }>("subtask.delete", {
  build: ({ id, title }) => ({
    method: "DELETE",
    path: `/api/subtasks/${id}`,
    label: `Delete subtask: ${title}`,
  }),
});
