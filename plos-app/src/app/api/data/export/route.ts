import { NextResponse } from "next/server";
import { todayIst } from "@/lib/dates";
import { defineRoute } from "@/lib/http";
import { exportData } from "@/server/data/export";

/** GET /api/data/export: everything as a JSON attachment (API §7.18, FR-DAT-01). */
export const GET = defineRoute(
  {
    auth: "session",
    rateLimit: ({ userId }) => [{ key: `export:user:${userId}`, limit: 5, windowSeconds: 3600 }],
  },
  async ({ userId }) => {
    const file = await exportData(userId!);
    return new NextResponse(JSON.stringify(file), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="plos-export-${todayIst()}.json"`,
      },
    });
  },
);
