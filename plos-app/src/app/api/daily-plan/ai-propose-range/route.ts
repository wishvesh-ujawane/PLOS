import { NextRequest, NextResponse } from "next/server";
import { requireUserId, toErrorResponse, HttpError } from "@/lib/api";
import { planRangeRequestSchema } from "@/lib/validations/planner";
import { proposeDayPlanRange, AiPlannerError } from "@/lib/ai/planner";

export const dynamic = "force-dynamic";
// Range planning is N × single-day; allow up to 4 minutes for a full week
// on a slow local model. Vercel hobby caps at 60s — fine for office-PC
// research but the home PC running its own Next dev server has no cap.
export const maxDuration = 240;

/**
 * POST /api/daily-plan/ai-propose-range  (ADL #26)
 *
 * Generates AI proposals for a range of dates (max 7 days). Read-only:
 * NEVER writes to the DB. Returns one PlanProposal per day; a day that
 * fails LLM validation returns an empty proposal with a note rather
 * than aborting the whole range.
 *
 * Body: PlanRangeRequest
 * Returns: { proposals: PlanProposal[] }
 */
export async function POST(req: NextRequest) {
  try {
    const userId = await requireUserId();
    const body = await req.json().catch(() => ({}));
    const input = planRangeRequestSchema.parse(body);

    const proposals = await proposeDayPlanRange({
      userId,
      startDate: input.startDate,
      endDate: input.endDate,
      workModeByDate: input.workModeByDate,
      hint: input.hint,
    });

    return NextResponse.json({ proposals });
  } catch (err) {
    if (err instanceof AiPlannerError) {
      return toErrorResponse(new HttpError(502, err.message));
    }
    return toErrorResponse(err);
  }
}
