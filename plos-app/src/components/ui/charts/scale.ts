/**
 * Pure chart maths (DESIGN §8.11): linear scales and "nice" ticks with at most
 * 5 grid lines. No DOM; unit-tested.
 */
export interface Scale {
  (value: number): number;
  domain: [number, number];
  range: [number, number];
}

export function linearScale(domain: [number, number], range: [number, number]): Scale {
  const [d0, d1] = domain;
  const [r0, r1] = range;
  const span = d1 - d0 || 1;
  const scale = ((value: number) => r0 + ((value - d0) / span) * (r1 - r0)) as Scale;
  scale.domain = domain;
  scale.range = range;
  return scale;
}

const NICE = [1, 2, 2.5, 5, 10];

function niceAtLeast(rough: number): number {
  const base = 10 ** Math.floor(Math.log10(rough));
  const nice = NICE.find((n) => n * base >= rough - 1e-9) ?? 10;
  return nice * base;
}

/**
 * Round tick values covering `[min, max]` and 0, at most `maxTicks`
 * (default 5). Returns the padded domain too.
 */
export function niceTicks(
  min: number,
  max: number,
  maxTicks = 5,
): { ticks: number[]; domain: [number, number] } {
  const low = Math.min(min, 0);
  const high = Math.max(max, 0) === low ? low + 1 : Math.max(max, 0);
  let step = niceAtLeast((high - low) / Math.max(1, maxTicks - 1));
  let lo = Math.floor(low / step) * step;
  let hi = Math.ceil(high / step) * step;
  while (Math.round((hi - lo) / step) + 1 > maxTicks) {
    step = niceAtLeast(step * 1.01);
    lo = Math.floor(low / step) * step;
    hi = Math.ceil(high / step) * step;
  }
  const ticks: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Number(v.toFixed(10)));
  return { ticks, domain: [lo, hi] };
}

/**
 * An actual-vs-plan bar: the part within plan and the part above it. Refunds can
 * outweigh spending; a negative actual draws no bar (its amount is shown as text).
 */
export function splitAtPlan(actual: number, plan: number): { within: number; over: number } {
  const within = Math.max(0, Math.min(actual, plan));
  return { within, over: Math.max(0, actual - Math.max(0, plan)) };
}

/** Index of the category nearest to an x position (for hover and tap). */
export function nearestIndex(x: number, positions: number[]): number {
  let best = 0;
  for (let i = 1; i < positions.length; i++) {
    if (Math.abs(positions[i]! - x) < Math.abs(positions[best]! - x)) best = i;
  }
  return best;
}
