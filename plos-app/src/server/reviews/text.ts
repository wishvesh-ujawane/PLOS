import type { ReviewPillar } from "@/generated/prisma/client";

/** What the owner wrote in a review, one line per pillar (memory extraction, F9 lessons). */
export function reviewText(
  rows: Array<
    Pick<ReviewPillar, "summary" | "nowText" | "targetText" | "nextText"> & {
      pillar: { name: string };
    }
  >,
): string {
  return rows
    .map((r) =>
      [
        `${r.pillar.name}:`,
        r.summary,
        r.nowText && `Now: ${r.nowText}.`,
        r.targetText && `Target: ${r.targetText}.`,
        r.nextText && `Next: ${r.nextText}.`,
      ]
        .filter(Boolean)
        .join(" "),
    )
    .join("\n");
}
