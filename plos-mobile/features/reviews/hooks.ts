import type { ReviewPillar, ReviewSummary } from "@/features/reviews/use-reviews";
import { PILLAR_KEYS } from "@/lib/pillars";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { useCreateRequest } from "~/features/shared/use-create-request";
import { useApi } from "~/lib/sync/provider";

/**
 * Weekly reviews (API §7.9). Changes to reviews are online-only (PRD FR-MOB-06);
 * saved reviews still show offline.
 */
const pillarKey = z.enum(PILLAR_KEYS);
export const summarySchema: z.ZodType<ReviewSummary> = z.object({
  id: z.string(),
  weekStart: z.string(),
  weekEnd: z.string(),
  status: z.enum(["DRAFT", "FINAL"]),
  focusPillars: z.array(pillarKey),
  finalisedAt: z.string().nullable(),
  averageScore: z.number().nullable(),
});
const reviewPillarSchema: z.ZodType<ReviewPillar> = z.object({
  id: z.string(),
  pillarId: z.string(),
  pillarKey,
  name: z.string(),
  score: z.number().nullable(),
  nowText: z.string().nullable(),
  targetText: z.string().nullable(),
  nextText: z.string().nullable(),
  summary: z.string().nullable(),
  updatedAt: z.string(),
});
/** Only what the phone's review shows is read; the rest of the answer is ignored. */
export const reviewSchema = z.object({
  id: z.string(),
  weekStart: z.string(),
  weekEnd: z.string(),
  status: z.enum(["DRAFT", "FINAL"]),
  focusPillars: z.array(pillarKey),
  averageScore: z.number().nullable(),
  aiDraftStatus: z.enum(["PENDING", "READY", "FAILED"]),
  aiDraft: z
    .object({
      pillars: z.array(z.object({ pillarKey, summary: z.string(), next: z.string().nullable() })),
    })
    .nullable(),
  pillars: z.array(reviewPillarSchema),
  weekStats: z.object({
    overall: z.object({
      tasksDone: z.number(),
      tasksSlipped: z.number(),
      habitsDone: z.number(),
      habitsDue: z.number(),
      oneThingSet: z.number(),
      oneThingDone: z.number(),
      journalDays: z.number(),
    }),
    pillars: z.array(
      z.object({
        pillarKey,
        tasksDone: z.number(),
        tasksSlipped: z.number(),
        habitsDone: z.number(),
        habitsDue: z.number(),
        metrics: z.array(z.object({ key: z.string(), label: z.string(), value: z.string() })),
      }),
    ),
  }),
});
export type Review = z.infer<typeof reviewSchema>;
export type { ReviewPillar, ReviewSummary };

export const REVIEWS_KEY = ["reviews"] as const;
const DRAFT_POLL_MS = 3000;

export function useReviewHistory() {
  const api = useApi();
  return useInfiniteQuery({
    queryKey: [...REVIEWS_KEY, "list"],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam, signal }) => {
      const { data, meta } = await api.request(
        `/api/reviews?limit=20${pageParam ? `&cursor=${pageParam}` : ""}`,
        {
          schema: z.array(summarySchema),
          signal,
        },
      );
      return {
        items: data,
        nextCursor: typeof meta?.nextCursor === "string" ? meta.nextCursor : null,
      };
    },
    getNextPageParam: (last) => last.nextCursor,
  });
}

/** A review; while the AI draft is being written, it's checked again every 3 s. */
export function useReview(id: string) {
  const api = useApi();
  return useQuery({
    queryKey: [...REVIEWS_KEY, "detail", id],
    queryFn: async ({ signal }) =>
      (await api.request(`/api/reviews/${id}`, { schema: reviewSchema, signal })).data,
    refetchInterval: (q) => (q.state.data?.aiDraftStatus === "PENDING" ? DRAFT_POLL_MS : false),
  });
}

export function useReviewChanges(id: string | null) {
  const api = useApi();
  const create = useCreateRequest();
  const client = useQueryClient();
  const refresh = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: REVIEWS_KEY }),
      client.invalidateQueries({ queryKey: ["board"] }),
    ]);
  return {
    start: useMutation({
      mutationFn: (weekStart: string) =>
        create("/api/reviews", { weekStart }, z.object({ id: z.string() }).passthrough()).then(
          (r) => r.data,
        ),
      onSettled: refresh,
    }),
    savePillar: useMutation({
      mutationFn: ({ pillarId, body }: { pillarId: string; body: Record<string, unknown> }) =>
        api
          .request(`/api/reviews/${id}/pillars/${pillarId}`, {
            method: "PUT",
            body,
            schema: reviewPillarSchema,
          })
          .then((r) => r.data),
      // The saved pillar shows at once, so the next step doesn't wait for a refresh.
      onSuccess: (saved) =>
        client.setQueryData<Review>([...REVIEWS_KEY, "detail", id], (review) =>
          review
            ? { ...review, pillars: review.pillars.map((p) => (p.id === saved.id ? saved : p)) }
            : review,
        ),
      onSettled: () => void refresh(),
    }),
    focus: useMutation({
      mutationFn: (focusPillars: string[]) =>
        api.request(`/api/reviews/${id}`, {
          method: "PATCH",
          body: { focusPillars },
          schema: z.unknown(),
        }),
      onSettled: () => void refresh(),
    }),
    redraft: useMutation({
      mutationFn: () =>
        api.request(`/api/reviews/${id}/draft`, { method: "POST", schema: z.unknown() }),
      onSettled: refresh,
    }),
    finalise: useMutation({
      mutationFn: () =>
        api.request(`/api/reviews/${id}/finalise`, { method: "POST", schema: z.unknown() }),
      onSettled: () => {
        void refresh();
        void client.invalidateQueries({ queryKey: ["pillars"] });
      },
    }),
  };
}
