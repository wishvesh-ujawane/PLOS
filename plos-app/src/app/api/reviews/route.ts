import { NextResponse } from "next/server";
import { defineRoute, withMeta } from "@/lib/http";
import { reviewListQuerySchema, reviewStartSchema } from "@/lib/validations/review";
import { listReviews, startReview } from "@/server/reviews/service";

/** GET /api/reviews: history, newest week first (API §7.9). */
export const GET = defineRoute(
  { auth: "session", query: reviewListQuerySchema },
  async ({ userId, query }) => {
    const { items, nextCursor } = await listReviews(userId!, query);
    return withMeta(items, { nextCursor });
  },
);

/** POST /api/reviews: start the week's review (201), or return its existing draft (200). */
export const POST = defineRoute(
  { auth: "session", body: reviewStartSchema },
  async ({ userId, body }) => {
    const { review, created } = await startReview(userId!, body.weekStart);
    return NextResponse.json({ ok: true, data: review }, { status: created ? 201 : 200 });
  },
);
