import { NextRequest, NextResponse } from "next/server";
import { requireUserId, toErrorResponse, HttpError } from "@/lib/api";
import { planProposeRequestSchema } from "@/lib/validations/planner";
import { proposeDayPlan, AiPlannerError } from "@/lib/ai/planner";

export const dynamic = "force-dynamic";
export const maxDuration = 60; // Local LLM planning can be slow.

/**
 * POST /api/daily-plan/ai-propose
 *
 * Generates an AI-proposed day plan for the given date. Read-only: this
 * endpoint NEVER writes to the DB. The client is responsible for posting
 * the user-approved subset to /api/daily-plan/ai-accept.
 *
 * Body: { date: "YYYY-MM-DD", workMode?: WorkMode, hint?: string }
 * Returns: { proposal: PlanProposal }
 */
export async function POST(req: NextRequest) {
  try {
    const userId = await requireUserId();
    const body = await req.json().catch(() => ({}));
    const input = planProposeRequestSchema.parse(body);

    const proposal = await proposeDayPlan({
      userId,
      date: input.date,
      workMode: input.workMode,
      hint: input.hint,
    });

    return NextResponse.json({ proposal });
  } catch (err) {
    if (err instanceof AiPlannerError) {
      // Planner reached the LLM but couldn't get a usable answer.
      return toErrorResponse(new HttpError(502, err.message));
    }
    return toErrorResponse(err);
  }
}
