import { NextResponse } from "next/server";
import { todayIst } from "@/lib/dates";
import { defineRoute } from "@/lib/http";
import { exportData, exportDownload } from "@/server/data/export";

/** GET /api/data/export: everything as a JSON (or, when large, gzip) attachment (API §7.18, FR-DAT-01). */
export const GET = defineRoute(
  {
    auth: "session",
    rateLimit: ({ userId }) => [{ key: `export:user:${userId}`, limit: 5, windowSeconds: 3600 }],
  },
  async ({ userId }) => {
    const file = await exportDownload(await exportData(userId!));
    return new NextResponse(file.body, {
      status: 200,
      headers: {
        "Content-Type": file.contentType,
        "Content-Disposition": `attachment; filename="plos-export-${todayIst()}.${file.extension}"`,
      },
    });
  },
);
