/**
 * Times of day as typed on a phone: "7:30", "19.05". Stored as minutes from
 * IST midnight (DATABASE §2). Pure.
 */
export function parseTime(text: string): number | null {
  const value = text.trim();
  if (!value) return null;
  const match = /^([01]?\d|2[0-3])[:.]([0-5]\d)$/.exec(value);
  return match ? Number(match[1]) * 60 + Number(match[2]) : Number.NaN;
}

/** 450 → "7:30"; the form's way of writing a time back. */
export function timeText(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined) return "";
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
}
