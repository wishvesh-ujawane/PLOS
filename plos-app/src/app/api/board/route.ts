import { z } from "zod";
import { isIsoDate, todayIst } from "@/lib/dates";
import { defineRoute } from "@/lib/http";
import { getBoard } from "@/server/board/service";

const boardQuerySchema = z
  .object({ date: z.string().refine(isIsoDate, "Use a date like 2026-12-08.").optional() })
  .strict();

/** GET /api/board — the whole Life Board in one request (API §7.3). */
export const GET = defineRoute(
  { auth: "session", query: boardQuerySchema },
  async ({ userId, query }) => getBoard(userId!, query.date ?? todayIst()),
);
