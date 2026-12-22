import type { Task } from "@/features/tasks/use-tasks";
import { WORK_MODES, type WorkMode } from "@/lib/planning";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { proposalSchema, type Proposal } from "~/features/planning/schemas";
import { useCreateRequest } from "~/features/shared/use-create-request";
import { taskSchema } from "~/features/tasks/schemas";
import { useApi } from "~/lib/sync/provider";

/**
 * "Plan your day" (PRD FR-PLN-10, API §7.8). Every step needs the server
 * (its brief, its proposals), so the flow is online-only on the phone.
 */
export const startSchema = z.object({
  date: z.string(),
  started: z.boolean(),
  skipped: z.boolean(),
  workMode: z.enum(WORK_MODES),
  brief: z.object({
    firstName: z.string().nullable(),
    firstFixed: z.object({ title: z.string(), startMin: z.number() }).nullable(),
    overdueCount: z.number(),
    habitsDue: z.number(),
    keyDatesToday: z.array(z.string()),
    nudges: z.array(
      z.object({ id: z.string(), title: z.string(), linkUrl: z.string().nullable() }),
    ),
    summary: z.string().nullable(),
  }),
  oneThing: z.string().nullable(),
  oneThingSuggestion: z.string().nullable(),
  candidates: z.array(taskSchema),
});
export type StartData = z.infer<typeof startSchema>;

export function useStart(date: string) {
  const api = useApi();
  return useQuery({
    queryKey: ["planning", "start", date],
    queryFn: async ({ signal }) =>
      (await api.request(`/api/planning/days/${date}/start`, { schema: startSchema, signal })).data,
  });
}

export function useStartChanges(date: string) {
  const api = useApi();
  const create = useCreateRequest();
  const client = useQueryClient();
  const day = `/api/planning/days/${date}`;
  const post = <T>(
    path: string,
    schema: z.ZodType<T>,
    body: unknown,
    method: "POST" | "PUT" | "PATCH" = "POST",
  ) => api.request(path, { method, body, schema }).then((r) => r.data);
  return {
    workMode: useMutation({
      mutationFn: (workMode: WorkMode) =>
        post(`${day}/work-mode`, z.unknown(), { workMode }, "PUT"),
    }),
    addTask: useMutation({
      mutationFn: (body: { title: string; estimateMin?: number }): Promise<Task> =>
        create("/api/tasks", { ...body, plannedFor: date }, taskSchema).then((r) => r.data),
    }),
    place: useMutation({
      mutationFn: async (list: { task: Task; minutes: number | null }[]): Promise<Proposal> => {
        // An estimate typed here is saved on the task too (as on the web).
        await Promise.all(
          list
            .filter((l) => l.minutes !== null && l.minutes !== l.task.estimateMin)
            .map((l) =>
              post(`/api/tasks/${l.task.id}`, z.unknown(), { estimateMin: l.minutes }, "PATCH"),
            ),
        );
        return post(`${day}/fill`, proposalSchema, {
          tasks: list.map((l) => ({ taskId: l.task.id, minutes: l.minutes ?? l.task.estimateMin })),
        });
      },
    }),
    finish: useMutation({
      mutationFn: async (input: {
        skip: boolean;
        oneThing?: string;
        proposalId?: string | null;
        changeIds?: string[];
      }) => {
        if (!input.skip && input.proposalId) {
          await post(`/api/planning/proposals/${input.proposalId}/apply`, z.unknown(), {
            changeIds: input.changeIds ?? [],
          });
        }
        await post(
          `${day}/start`,
          z.unknown(),
          input.skip ? { skip: true } : { oneThing: input.oneThing ?? "" },
        );
      },
      onSettled: () =>
        Promise.all(
          ["planning", "tasks", "board", "journal"].map((key) =>
            client.invalidateQueries({ queryKey: [key] }),
          ),
        ),
    }),
  };
}
