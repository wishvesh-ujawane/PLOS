"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { Button } from "../button";
import { linearScale, nearestIndex, niceTicks, splitAtPlan } from "./scale";

/**
 * Charts (DESIGN §3.4, §8.11): line, bar, stacked actual-vs-plan bar and
 * sparkline. Every chart has a one-sentence summary above it and a "Show as
 * table" toggle; hover or tap shows exact values (a tap pins, a tap outside
 * closes). No titles inside, ≤5 grid lines, no animation.
 */
type Format = (value: number) => string;
const defaultFormat: Format = (v) => v.toLocaleString("en-IN");

const PAD = { top: 8, right: 8, bottom: 24, left: 56 };

function useWidth<T extends HTMLElement>() {
  const ref = React.useRef<T>(null);
  const [width, setWidth] = React.useState(0);
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setWidth(el.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

interface TableSpec {
  caption: string;
  columns: string[];
  rows: Array<{ label: string; values: Array<string> }>;
}

function DataTable({ table }: { table: TableSpec }) {
  return (
    <div className="max-h-[280px] overflow-auto rounded-md border border-line">
      <table className="w-full border-collapse text-body">
        <caption className="sr-only">{table.caption}</caption>
        <thead className="sticky top-0 bg-surface-sunken">
          <tr>
            {table.columns.map((c, i) => (
              <th
                key={c}
                scope="col"
                className={cn(
                  "px-3 py-2 text-small font-semibold",
                  i === 0 ? "text-left" : "text-right",
                )}
              >
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row) => (
            <tr key={row.label} className="border-t border-line">
              <th scope="row" className="px-3 py-2 text-left font-normal">
                {row.label}
              </th>
              {row.values.map((v, i) => (
                <td key={i} className="px-3 py-2 text-right tabular">
                  {v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Summary + table toggle + sized, measured chart area with tooltip handling. */
function ChartFrame({
  summary,
  table,
  categories,
  tooltipLines,
  className,
  children,
}: {
  summary: string;
  table: TableSpec;
  categories: string[];
  tooltipLines: (index: number) => string[];
  className?: string;
  children: (size: {
    width: number;
    height: number;
    xFor: (i: number) => number;
    plotWidth: number;
  }) => React.ReactNode;
}) {
  const [asTable, setAsTable] = React.useState(false);
  const [ref, width] = useWidth<HTMLDivElement>();
  const [height, setHeight] = React.useState(240);
  const [active, setActive] = React.useState<number | null>(null);
  const [pinned, setPinned] = React.useState(false);

  React.useLayoutEffect(() => {
    if (ref.current) setHeight(ref.current.clientHeight);
  }, [ref, width]);

  React.useEffect(() => {
    if (!pinned) return;
    const close = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) {
        setPinned(false);
        setActive(null);
      }
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [pinned, ref]);

  const plotWidth = Math.max(0, width - PAD.left - PAD.right);
  const band = categories.length > 0 ? plotWidth / categories.length : plotWidth;
  const xFor = (i: number) => PAD.left + band * i + band / 2;
  const positions = categories.map((_, i) => xFor(i));

  const pick = (e: React.PointerEvent) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return nearestIndex(e.clientX - rect.left, positions);
  };

  return (
    <figure className={cn("space-y-2", className)}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <figcaption className="text-body text-ink">{summary}</figcaption>
        <Button
          variant="ghost"
          size="sm"
          aria-pressed={asTable}
          onClick={() => setAsTable((v) => !v)}
        >
          {asTable ? "Show as chart" : "Show as table"}
        </Button>
      </div>
      {asTable ? (
        <DataTable table={table} />
      ) : (
        <div
          ref={ref}
          className="relative h-[200px] touch-pan-y tablet:h-[240px] desktop:h-[280px]"
          onPointerMove={(e) => {
            if (!pinned && e.pointerType === "mouse") setActive(pick(e));
          }}
          onPointerLeave={() => {
            if (!pinned) setActive(null);
          }}
          onPointerDown={(e) => {
            if (e.pointerType !== "mouse") {
              setActive(pick(e));
              setPinned(true);
            }
          }}
        >
          {width > 0 ? (
            <svg
              width={width}
              height={height}
              role="img"
              aria-label={summary}
              className="overflow-visible"
            >
              {children({ width, height, xFor, plotWidth })}
              {active !== null ? (
                <line
                  x1={xFor(active)}
                  x2={xFor(active)}
                  y1={PAD.top}
                  y2={height - PAD.bottom}
                  className="stroke-line-strong"
                  strokeWidth={1}
                />
              ) : null}
            </svg>
          ) : null}
          {active !== null && width > 0 ? (
            <div
              role="status"
              className="pointer-events-none absolute top-0 z-30 rounded-md border border-line bg-surface px-3 py-2 text-small text-ink shadow-float"
              style={{
                left: Math.min(Math.max(0, xFor(active) - 80), Math.max(0, width - 168)),
                width: 168,
              }}
            >
              <p className="font-semibold">{categories[active]}</p>
              {tooltipLines(active).map((line) => (
                <p key={line} className="tabular">
                  {line}
                </p>
              ))}
            </div>
          ) : null}
        </div>
      )}
    </figure>
  );
}

/** Y grid (≤5 lines) and labels, plus x labels thinned to fit. */
function Axes({
  ticks,
  y,
  width,
  height,
  categories,
  xFor,
  format,
}: {
  ticks: number[];
  y: (v: number) => number;
  width: number;
  height: number;
  categories: string[];
  xFor: (i: number) => number;
  format: Format;
}) {
  const every = Math.max(1, Math.ceil((categories.length * 56) / Math.max(1, width - PAD.left)));
  return (
    <g aria-hidden="true" className="fill-ink-muted text-[13px]">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} className="stroke-line" />
          <text x={PAD.left - 8} y={y(t)} textAnchor="end" dominantBaseline="middle">
            {format(t)}
          </text>
        </g>
      ))}
      {categories.map((c, i) =>
        i % every === 0 ? (
          <text key={c} x={xFor(i)} y={height - 6} textAnchor="middle">
            {c}
          </text>
        ) : null,
      )}
    </g>
  );
}

export interface LineSeries {
  name: string;
  values: Array<number | null>;
  /** actual = accent solid; plan = ink-muted dashed; other = ink dotted (≤3 series). */
  kind: "actual" | "plan" | "other";
  /** Pillar or custom colour (CSS value); overrides the kind colour. */
  color?: string;
}

const SERIES_STYLE: Record<LineSeries["kind"], { className: string; dot: string; dash?: string }> =
  {
    actual: { className: "stroke-accent", dot: "fill-accent" },
    plan: { className: "stroke-ink-muted", dot: "fill-ink-muted", dash: "6 4" },
    other: { className: "stroke-ink", dot: "fill-ink", dash: "2 4" },
  };

export function LineChart({
  summary,
  categories,
  series,
  format = defaultFormat,
  axisFormat = format,
  className,
}: {
  summary: string;
  categories: string[];
  series: LineSeries[];
  format?: Format;
  axisFormat?: Format;
  className?: string;
}) {
  const values = series.flatMap((s) => s.values.filter((v): v is number => v !== null));
  const { ticks, domain } = niceTicks(Math.min(0, ...values), Math.max(0, ...values));
  return (
    <ChartFrame
      summary={summary}
      className={className}
      categories={categories}
      table={{
        caption: summary,
        columns: ["", ...series.map((s) => s.name)],
        rows: categories.map((c, i) => ({
          label: c,
          values: series.map((s) => (s.values[i] == null ? "—" : format(s.values[i]!))),
        })),
      }}
      tooltipLines={(i) =>
        series.map((s) => `${s.name}: ${s.values[i] == null ? "—" : format(s.values[i]!)}`)
      }
    >
      {({ width, height, xFor }) => {
        const y = linearScale(domain, [height - PAD.bottom, PAD.top]);
        return (
          <>
            <Axes
              ticks={ticks}
              y={y}
              width={width}
              height={height}
              categories={categories}
              xFor={xFor}
              format={axisFormat}
            />
            {series.slice(0, 3).map((s) => {
              const style = SERIES_STYLE[s.kind];
              const points = s.values
                .map((v, i) => (v === null ? null : `${xFor(i)},${y(v)}`))
                .filter(Boolean)
                .join(" ");
              // A point with no neighbour draws no line segment, so it gets a dot (e.g. one snapshot).
              const lone = s.values.flatMap((v, i) =>
                v !== null &&
                (s.values[i - 1] ?? null) === null &&
                (s.values[i + 1] ?? null) === null
                  ? [{ v, i }]
                  : [],
              );
              return (
                <g key={s.name}>
                  <polyline
                    points={points}
                    fill="none"
                    strokeWidth={2}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    strokeDasharray={style.dash}
                    className={s.color ? undefined : style.className}
                    style={s.color ? { stroke: s.color } : undefined}
                  />
                  {lone.map(({ v, i }) => (
                    <circle
                      key={i}
                      cx={xFor(i)}
                      cy={y(v)}
                      r={4}
                      className={s.color ? undefined : style.dot}
                      style={s.color ? { fill: s.color } : undefined}
                    />
                  ))}
                </g>
              );
            })}
          </>
        );
      }}
    </ChartFrame>
  );
}

/** Bars; with `limit`, the part above it turns `attention` (DESIGN §3.4). */
export function BarChart({
  summary,
  data,
  limit,
  format = defaultFormat,
  axisFormat = format,
  className,
}: {
  summary: string;
  data: Array<{ label: string; value: number }>;
  limit?: number;
  format?: Format;
  axisFormat?: Format;
  className?: string;
}) {
  const categories = data.map((d) => d.label);
  const { ticks, domain } = niceTicks(
    Math.min(0, ...data.map((d) => d.value)),
    Math.max(limit ?? 0, ...data.map((d) => d.value)),
  );
  return (
    <ChartFrame
      summary={summary}
      className={className}
      categories={categories}
      table={{
        caption: summary,
        columns: ["", "Value", ...(limit !== undefined ? ["Limit"] : [])],
        rows: data.map((d) => ({
          label: d.label,
          values: [format(d.value), ...(limit !== undefined ? [format(limit)] : [])],
        })),
      }}
      tooltipLines={(i) => [
        format(data[i]!.value),
        ...(limit !== undefined && data[i]!.value > limit
          ? [`${format(data[i]!.value - limit)} over`]
          : []),
      ]}
    >
      {({ width, height, xFor, plotWidth }) => {
        const y = linearScale(domain, [height - PAD.bottom, PAD.top]);
        const barWidth = Math.max(4, Math.min(40, (plotWidth / Math.max(1, data.length)) * 0.6));
        return (
          <>
            <Axes
              ticks={ticks}
              y={y}
              width={width}
              height={height}
              categories={categories}
              xFor={xFor}
              format={axisFormat}
            />
            {data.map((d, i) => {
              const x = xFor(i) - barWidth / 2;
              const within = limit !== undefined ? Math.min(d.value, limit) : d.value;
              const over = limit !== undefined ? Math.max(0, d.value - limit) : 0;
              return (
                <g key={d.label}>
                  <rect
                    x={x}
                    width={barWidth}
                    y={Math.min(y(within), y(0))}
                    height={Math.abs(y(0) - y(within))}
                    rx={2}
                    className="fill-accent"
                  />
                  {over > 0 ? (
                    <rect
                      x={x}
                      width={barWidth}
                      y={y(d.value)}
                      height={y(within) - y(d.value)}
                      rx={2}
                      className="fill-attention"
                    />
                  ) : null}
                </g>
              );
            })}
            {limit !== undefined ? (
              <line
                x1={PAD.left}
                x2={width - PAD.right}
                y1={y(limit)}
                y2={y(limit)}
                strokeDasharray="6 4"
                strokeWidth={2}
                className="stroke-ink-muted"
              />
            ) : null}
          </>
        );
      }}
    </ChartFrame>
  );
}

/** Width a category needs for an amount like "−₹12.5K" without touching its neighbours. */
const MIN_LABEL_SLOT = 56;

/**
 * Actual vs plan by category (the only stacked use, DESIGN §8.11): the plan is
 * a dashed outline; actual fills it in `accent`, and anything over plan is
 * stacked on top in `attention`. A negative actual (refunds above spending) has no
 * bar; its amount stands on the baseline where there is room, and in the table.
 */
export function StackedBarChart({
  summary,
  data,
  format = defaultFormat,
  axisFormat = format,
  className,
}: {
  summary: string;
  data: Array<{ label: string; actual: number; plan: number }>;
  format?: Format;
  axisFormat?: Format;
  className?: string;
}) {
  const categories = data.map((d) => d.label);
  const { ticks, domain } = niceTicks(0, Math.max(0, ...data.flatMap((d) => [d.actual, d.plan])));
  return (
    <ChartFrame
      summary={summary}
      className={className}
      categories={categories}
      table={{
        caption: summary,
        columns: ["", "Actual", "Plan", "Difference"],
        rows: data.map((d) => ({
          label: d.label,
          values: [format(d.actual), format(d.plan), format(d.actual - d.plan)],
        })),
      }}
      tooltipLines={(i) => {
        const d = data[i]!;
        const diff = d.actual - d.plan;
        return [
          `Actual: ${format(d.actual)}`,
          `Plan: ${format(d.plan)}`,
          diff > 0 ? `${format(diff)} over` : `${format(-diff)} under`,
        ];
      }}
    >
      {({ width, height, xFor, plotWidth }) => {
        const y = linearScale(domain, [height - PAD.bottom, PAD.top]);
        const barWidth = Math.max(6, Math.min(44, (plotWidth / Math.max(1, data.length)) * 0.6));
        return (
          <>
            <Axes
              ticks={ticks}
              y={y}
              width={width}
              height={height}
              categories={categories}
              xFor={xFor}
              format={axisFormat}
            />
            {data.map((d) => {
              const i = categories.indexOf(d.label);
              const x = xFor(i) - barWidth / 2;
              const { within, over } = splitAtPlan(d.actual, d.plan);
              const roomy = plotWidth / data.length >= MIN_LABEL_SLOT;
              return (
                <g key={d.label}>
                  <rect
                    x={x}
                    width={barWidth}
                    y={y(d.plan)}
                    height={y(0) - y(d.plan)}
                    fill="none"
                    strokeDasharray="4 3"
                    className="stroke-ink-muted"
                  />
                  <rect
                    x={x}
                    width={barWidth}
                    y={y(within)}
                    height={y(0) - y(within)}
                    className="fill-accent"
                  />
                  {over > 0 ? (
                    <rect
                      x={x}
                      width={barWidth}
                      y={y(d.actual)}
                      height={y(within) - y(d.actual)}
                      className="fill-attention"
                    />
                  ) : null}
                  {d.actual < 0 && roomy ? (
                    <text
                      x={xFor(i)}
                      y={y(0) - 6}
                      textAnchor="middle"
                      // The outline keeps the amount readable over the dashed plan.
                      strokeWidth={5}
                      paintOrder="stroke"
                      className="fill-ink-muted stroke-surface text-eyebrow tabular"
                    >
                      {axisFormat(d.actual)}
                    </text>
                  ) : null}
                </g>
              );
            })}
          </>
        );
      }}
    </ChartFrame>
  );
}

/** Inline sparkline, 120 × 28, no axes; the label carries the meaning. */
export function Sparkline({
  values,
  label,
  className,
}: {
  values: number[];
  /** e.g. "Profit, last 30 days: rising from ₹2,000 to ₹6,500". */
  label: string;
  className?: string;
}) {
  const w = 120;
  const h = 28;
  if (values.length < 2) return <span className="sr-only">{label}</span>;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const x = linearScale([0, values.length - 1], [1, w - 1]);
  const y = linearScale([min, max === min ? min + 1 : max], [h - 2, 2]);
  return (
    <svg
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      role="img"
      aria-label={label}
      className={className}
    >
      <polyline
        points={values.map((v, i) => `${x(i)},${y(v)}`).join(" ")}
        fill="none"
        strokeWidth={1.75}
        strokeLinejoin="round"
        strokeLinecap="round"
        className="stroke-accent"
      />
    </svg>
  );
}
