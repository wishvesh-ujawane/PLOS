/** Pure wording helpers for profile facts (unit-tested). */
const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MODE_WORDS: Record<string, string> = {
  WFH: "work from home",
  WFO: "work from office",
  SATURDAY: "Saturday",
  SUNDAY: "Sunday",
};

/** "Mon–Fri: work from office · Sat: Saturday · Sun: Sunday". */
export function describeWorkWeek(byWeekday: Record<string, string>): string {
  const runs: Array<{ from: number; to: number; mode: string }> = [];
  for (let d = 1; d <= 7; d++) {
    const mode = byWeekday[String(d)] ?? "WFO";
    const last = runs.at(-1);
    if (last && last.mode === mode && last.to === d - 1) last.to = d;
    else runs.push({ from: d, to: d, mode });
  }
  return runs
    .map((r) => {
      const days =
        r.from === r.to ? DAY_NAMES[r.from - 1] : `${DAY_NAMES[r.from - 1]}–${DAY_NAMES[r.to - 1]}`;
      return `${days}: ${MODE_WORDS[r.mode] ?? r.mode}`;
    })
    .join(" · ");
}

/** The part of the day most tasks get finished (IST hours), when it's clear (≥40%, ≥5 tasks). */
export function peakPeriod(hours: number[]): "morning" | "afternoon" | "evening" | "night" | null {
  if (hours.length < 5) return null;
  const buckets = { morning: 0, afternoon: 0, evening: 0, night: 0 };
  for (const h of hours) {
    if (h >= 5 && h < 12) buckets.morning++;
    else if (h >= 12 && h < 17) buckets.afternoon++;
    else if (h >= 17 && h < 22) buckets.evening++;
    else buckets.night++;
  }
  const [name, count] = (Object.entries(buckets) as Array<[keyof typeof buckets, number]>).sort(
    (a, b) => b[1] - a[1],
  )[0]!;
  return count / hours.length >= 0.4 ? name : null;
}
