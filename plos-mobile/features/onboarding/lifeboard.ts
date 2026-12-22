import type { LifeBoardPreview } from "@/features/onboarding/use-onboarding";

/**
 * The Life-Board backup step (PRD FR-ONB-02), as on the web
 * (features/onboarding/use-onboarding.ts). Pure.
 */

/**
 * Vision photos aren't imported (owner decision 10 Dec 2026), so they're
 * replaced by a marker before upload: a backup with photos stays well under
 * the 1 MB limit, and the preview can still say how many were left out.
 * Text that isn't a backup is sent as it is, for the server to explain.
 */
export function withoutPhotos(text: string): string {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return text;
  }
  if (!data || typeof data !== "object") return text;
  const visions = (data as { visions?: unknown }).visions;
  if (!Array.isArray(visions)) return text;
  return JSON.stringify({
    ...data,
    visions: visions.map((v: unknown) => {
      if (!v || typeof v !== "object") return v;
      const img = (v as { img?: unknown }).img;
      if (typeof img !== "string") return v;
      return { ...v, img: img.startsWith("data:image/") ? "data:image/" : "" };
    }),
  });
}

const LABELS: readonly [keyof LifeBoardPreview["counts"], string, string][] = [
  ["pillars", "pillar", "pillars"],
  ["focus", "90-day focus", "90-day focus"],
  ["journalDays", "journal day", "journal days"],
  ["visions", "vision", "visions"],
  ["projects", "project", "projects"],
  ["inbox", "inbox item", "inbox items"],
  ["reviews", "weekly check", "weekly checks"],
];

/** "3 pillars, 1 vision"; empty when there's nothing. */
export function countsText(counts: LifeBoardPreview["counts"]): string {
  return LABELS.filter(([key]) => counts[key] > 0)
    .map(([key, one, many]) => `${counts[key]} ${counts[key] === 1 ? one : many}`)
    .join(", ");
}
