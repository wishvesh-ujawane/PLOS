"use client";

import * as React from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { addDays, formatDay, todayIst } from "@/lib/dates";
import { Button } from "./button";
import { Notice } from "./notice";
import { ProgressBar } from "./progress";
import { RoundCheck } from "./list-row";
import { IconButton } from "./tooltip";

/**
 * Stepper (DESIGN §8.20): "Step 2 of 4 · Map categories" with a progress bar;
 * Back · Continue, where the last step's button names the real action.
 */
export function Stepper({
  steps,
  current,
  onBack,
  onContinue,
  continueLabel,
  continueLoading = false,
  continueDisabled = false,
  continueHint,
  children,
}: {
  steps: string[];
  /** 0-based index. */
  current: number;
  onBack?: () => void;
  onContinue: () => void;
  /** Defaults to "Continue"; pass the real action on the last step ("Import 214 rows"). */
  continueLabel?: string;
  continueLoading?: boolean;
  /** Only where DESIGN allows it (§9.5 import confirm); always with `continueHint`. */
  continueDisabled?: boolean;
  /** Why the action is disabled, e.g. "Map 3 categories to continue". */
  continueHint?: string;
  children: React.ReactNode;
}) {
  const label = `Step ${current + 1} of ${steps.length} · ${steps[current] ?? ""}`;
  const hintId = React.useId();
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <p className="text-small font-semibold text-ink" aria-live="polite">
          {label}
        </p>
        <ProgressBar
          label="Progress"
          value={current + 1}
          max={steps.length}
          valueText={`${current + 1} of ${steps.length} steps`}
          className="[&>p]:sr-only"
        />
      </div>
      <div>{children}</div>
      <div className="flex flex-col-reverse gap-2 border-t border-line pt-4 tablet:flex-row tablet:justify-between">
        {current > 0 && onBack ? (
          <Button variant="secondary" onClick={onBack}>
            Back
          </Button>
        ) : (
          <span />
        )}
        <div className="flex flex-col items-stretch gap-1 tablet:items-end">
          <Button
            onClick={onContinue}
            loading={continueLoading}
            disabled={continueDisabled}
            aria-describedby={continueHint ? hintId : undefined}
          >
            {continueLabel ?? "Continue"}
          </Button>
          {continueHint ? (
            <p id={hintId} className="text-small text-ink-muted">
              {continueHint}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export type DayStatus = "done" | "missed" | "none";

/**
 * Day navigator (DESIGN §8.25): Earlier · date (native picker) · Later, a
 * "Today" button when not on today, and an optional 7-day status strip.
 */
export function DayNavigator({
  date,
  onChange,
  strip,
  today = todayIst(),
}: {
  /** `YYYY-MM-DD` (IST). */
  date: string;
  onChange: (date: string) => void;
  /** The 7 days ending on `date`, oldest first. */
  strip?: Array<{ date: string; status: DayStatus }>;
  today?: string;
}) {
  const pickerRef = React.useRef<HTMLInputElement>(null);
  const statusWord: Record<DayStatus, string> = {
    done: "done",
    missed: "missed",
    none: "no entry",
  };
  const statusBox: Record<DayStatus, string> = {
    done: "border-accent bg-accent text-on-accent",
    missed: "border-attention bg-attention-soft text-ink",
    none: "border-line-strong bg-surface text-ink",
  };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-1">
        <IconButton label="Earlier day" onClick={() => onChange(addDays(date, -1))}>
          <ChevronLeft aria-hidden="true" />
        </IconButton>
        <div className="relative">
          <Button
            variant="ghost"
            onClick={() => pickerRef.current?.showPicker?.() ?? pickerRef.current?.focus()}
            aria-label={`Change date, ${formatDay(date, { weekday: true, today })}`}
          >
            <CalendarDays aria-hidden="true" />
            {formatDay(date, { weekday: true, today })}
          </Button>
          <input
            ref={pickerRef}
            type="date"
            value={date}
            max="2100-12-31"
            onChange={(e) => e.target.value && onChange(e.target.value)}
            tabIndex={-1}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-0"
          />
        </div>
        <IconButton label="Later day" onClick={() => onChange(addDays(date, 1))}>
          <ChevronRight aria-hidden="true" />
        </IconButton>
        {date !== today ? (
          <Button variant="secondary" size="sm" onClick={() => onChange(today)}>
            Today
          </Button>
        ) : null}
      </div>
      {strip ? (
        <div className="space-y-1.5">
          <p className="text-small font-semibold text-ink-muted">Your One Thing, last 7 days</p>
          <ul className="flex gap-1.5" aria-label="Last 7 days">
            {strip.map((day) => (
              <li key={day.date}>
                <button
                  type="button"
                  onClick={() => onChange(day.date)}
                  aria-current={day.date === date ? "date" : undefined}
                  className="group flex min-w-[38px] flex-col items-center gap-1 rounded-sm"
                >
                  {/* The name is read from this text: "Tue 2 Dec: done". */}
                  <span className="text-small text-ink-muted">
                    {formatDay(day.date, { weekday: true, today }).slice(0, 3)}
                  </span>{" "}
                  <span
                    className={cn(
                      "flex size-[34px] items-center justify-center rounded-sm border-2 text-small font-semibold tabular",
                      statusBox[day.status],
                      day.date === date && "outline-2 outline-offset-2 outline-ink",
                    )}
                  >
                    {Number(day.date.slice(8))}
                  </span>
                  <span className="sr-only">
                    {" "}
                    {formatDay(day.date, { today }).replace(/^\d+ /, "")}: {statusWord[day.status]}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <ul aria-label="Colour key" className="flex flex-wrap gap-3 text-small text-ink-muted">
            {(
              [
                ["done", "Done"],
                ["missed", "Missed"],
                ["none", "Nothing yet"],
              ] as const
            ).map(([status, words]) => (
              <li key={status} className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className={cn("size-3 rounded-[3px] border-2", statusBox[status])}
                />
                {words}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Checklist (DESIGN §8.24): checkbox rows with a done date; "4 of 7" in the
 * header; when complete, a notice with the next-stage action.
 */
export function Checklist({
  title,
  items,
  onToggle,
  completeMessage,
  completeAction,
  onRemove,
  removing = null,
}: {
  title: string;
  items: Array<{ id: string; text: string; doneLabel?: string | null }>;
  onToggle: (id: string, done: boolean) => void;
  completeMessage?: string;
  completeAction?: React.ReactNode;
  /** Optional remove button per row (goal criteria, DESIGN §8.24). */
  onRemove?: (id: string) => void;
  /** The row being removed, which shows a spinner. */
  removing?: string | null;
}) {
  const done = items.filter((i) => i.doneLabel).length;
  const headingId = React.useId();
  return (
    <section aria-labelledby={headingId} className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <h3 id={headingId} className="text-subheading font-semibold">
          {title}
        </h3>
        <p className="text-small text-ink-muted tabular">
          {done} of {items.length}
        </p>
      </div>
      <ul>
        {items.map((item) => (
          <li
            key={item.id}
            className="flex items-center gap-2 border-t border-line first:border-t-0"
          >
            <RoundCheck
              checked={Boolean(item.doneLabel)}
              onChange={(checked) => onToggle(item.id, checked)}
              label={item.text}
            />
            <span
              className={cn("flex-1 text-body", item.doneLabel ? "text-ink-muted" : "text-ink")}
            >
              {item.text}
            </span>
            {item.doneLabel ? (
              <span className="text-small text-ink-muted">{item.doneLabel}</span>
            ) : null}
            {onRemove ? (
              <IconButton
                label={`Remove '${item.text}'`}
                small
                loading={removing === item.id}
                onClick={() => onRemove(item.id)}
              >
                <Trash2 aria-hidden="true" />
              </IconButton>
            ) : null}
          </li>
        ))}
      </ul>
      {items.length > 0 && done === items.length && completeMessage ? (
        <Notice tone="success" action={completeAction}>
          {completeMessage}
        </Notice>
      ) : null}
    </section>
  );
}
