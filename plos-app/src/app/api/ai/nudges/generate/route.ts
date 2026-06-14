import { NextResponse } from "next/server";
import { requireUserId, toErrorResponse } from "@/lib/api";
import { generateNudges } from "@/lib/ai/nudges";

export async function POST() {
  try {
    const userId = await requireUserId();
    const result = await generateNudges(userId);
    return NextResponse.json(result);
  } catch (err) {
    return toErrorResponse(err);
  }
}
