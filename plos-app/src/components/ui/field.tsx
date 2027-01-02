"use client";

import * as React from "react";
import { CircleX, Upload } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatMoneyInput, parseMoneyInput } from "@/lib/money";
import { Button } from "./button";
import { controlClass, Input } from "./input";

/**
 * Field anatomy (DESIGN §9.1): label above → optional hint → control → error.
 * The render prop receives the ids and ARIA wiring for the control.
 */
export interface FieldControlProps {
  id: string;
  "aria-describedby": string | undefined;
  "aria-invalid": true | undefined;
  "aria-required"?: true;
}

export function Field({
  label,
  hint,
  error,
  optional = false,
  className,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  optional?: boolean;
  className?: string;
  children: (control: FieldControlProps) => React.ReactNode;
}) {
  const id = React.useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={id} className="block text-small font-semibold text-ink">
        {label}
        {optional ? <span className="font-normal text-ink-muted"> (optional)</span> : null}
      </label>
      {hint ? (
        <p id={hintId} className="text-small text-ink-muted">
          {hint}
        </p>
      ) : null}
      {children({
        id,
        "aria-describedby": [hintId, errorId].filter(Boolean).join(" ") || undefined,
        "aria-invalid": error ? true : undefined,
      })}
      {error ? <FieldError id={errorId} message={error} /> : null}
    </div>
  );
}

function FieldError({
  id,
  message,
  className,
}: {
  id: string | undefined;
  message: string;
  className?: string;
}) {
  return (
    <p id={id} className={cn("flex items-start gap-1.5 text-small text-danger", className)}>
      <CircleX aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
      {message}
    </p>
  );
}

/**
 * Money input (DESIGN §9.2): `₹` prefix, numeric keyboard, accepts digits and
 * commas, shows Indian grouping when you leave the field. `onValueChange`
 * receives the API string ("1250.50") or `null` while the text isn't valid.
 */
export const MoneyInput = React.forwardRef<
  HTMLInputElement,
  Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "defaultValue" | "onChange"> & {
    value: string | null;
    onValueChange: (value: string | null) => void;
  }
>(({ value, onValueChange, className, onBlur, ...props }, ref) => {
  const [text, setText] = React.useState(value ? formatMoneyInput(value) : "");
  const [focused, setFocused] = React.useState(false);
  const shown = focused ? text : value ? formatMoneyInput(value) : text;
  return (
    <div className={cn("relative w-full max-w-[200px]", className)}>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted"
      >
        ₹
      </span>
      <Input
        ref={ref}
        inputMode="decimal"
        autoComplete="off"
        className="pl-7 text-right tabular"
        value={shown}
        onFocus={() => {
          setFocused(true);
          setText(value ? formatMoneyInput(value) : text);
        }}
        onChange={(e) => {
          const next = e.target.value.replace(/[^\d.,]/g, "");
          setText(next);
          onValueChange(next.trim() === "" ? null : parseMoneyInput(next));
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        {...props}
      />
    </div>
  );
});
MoneyInput.displayName = "MoneyInput";

/** Number with a unit suffix inside the field ("kg", "hrs", "min"). */
export const NumberUnitInput = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement> & { unit: string }
>(({ unit, className, ...props }, ref) => (
  <div className={cn("relative w-full max-w-[200px]", className)}>
    <Input
      ref={ref}
      type="number"
      inputMode="decimal"
      className="pr-12 text-right tabular"
      {...props}
    />
    <span
      aria-hidden="true"
      className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-small text-ink-muted"
    >
      {unit}
    </span>
  </div>
));
NumberUnitInput.displayName = "NumberUnitInput";

/**
 * Radio-based choice rows: native radios give arrow keys, one tab stop and
 * correct names for free. Used by the score, mood and segmented controls.
 */
function RadioChoices<T extends string | number>({
  legend,
  hint,
  error,
  options,
  value,
  onChange,
  segmentClass,
  className,
}: {
  legend: string;
  hint?: string;
  error?: string;
  options: Array<{ value: T; label: string; srLabel?: string }>;
  value: T | null;
  onChange: (value: T) => void;
  segmentClass?: string;
  className?: string;
}) {
  const name = React.useId();
  const errorId = error ? `${name}-error` : undefined;
  return (
    <fieldset className={className} aria-describedby={errorId}>
      <legend className="text-small font-semibold text-ink">{legend}</legend>
      {hint ? <p className="mt-0.5 text-small text-ink-muted">{hint}</p> : null}
      <div className="mt-1.5 flex gap-1">
        {options.map((option) => {
          const checked = value === option.value;
          return (
            <label
              key={String(option.value)}
              className={cn(
                "relative flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-md border px-2 text-body tabular tablet:min-h-10",
                "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent",
                checked
                  ? "border-accent bg-accent-soft font-semibold text-ink"
                  : "border-line-strong bg-surface text-ink hover:bg-surface-sunken",
                segmentClass,
              )}
            >
              <input
                type="radio"
                name={name}
                value={String(option.value)}
                checked={checked}
                onChange={() => onChange(option.value)}
                className="sr-only"
                aria-label={option.srLabel}
              />
              <span aria-hidden={option.srLabel ? true : undefined}>{option.label}</span>
            </label>
          );
        })}
      </div>
      {error ? <FieldError id={errorId} message={error} className="mt-1.5" /> : null}
    </fieldset>
  );
}

/** One answer out of a few, with its question shown (DESIGN §9.2); none chosen at first. */
export function ChoiceControl<T extends string>({
  label,
  options,
  value,
  onChange,
  error,
}: {
  label: string;
  options: Array<{ value: T; label: string }>;
  value: T | null;
  onChange: (value: T) => void;
  error?: string;
}) {
  return (
    <RadioChoices
      legend={label}
      options={options}
      value={value}
      onChange={onChange}
      {...(error ? { error } : {})}
    />
  );
}

/** Score 1–10 (DESIGN §9.2): 10 tappable segments, arrow keys, the scale explained. */
export function ScoreControl({
  label,
  hint = "1 = struggling, 10 = thriving",
  value,
  onChange,
  className,
}: {
  label: string;
  hint?: string;
  value: number | null;
  onChange: (value: number) => void;
  className?: string;
}) {
  return (
    <RadioChoices
      legend={label}
      hint={hint}
      value={value}
      onChange={onChange}
      className={className}
      segmentClass="px-0"
      options={Array.from({ length: 10 }, (_, i) => ({
        value: i + 1,
        label: String(i + 1),
        srLabel: `${i + 1} out of 10`,
      }))}
    />
  );
}

const MOOD_LABELS = ["Low", "Below average", "OK", "Good", "High"];

/** Mood or energy 1–5: five labelled buttons, no emoji-only options. */
export function MoodControl({
  label,
  value,
  onChange,
  className,
}: {
  label: string;
  value: number | null;
  onChange: (value: number) => void;
  className?: string;
}) {
  return (
    <RadioChoices
      legend={label}
      value={value}
      onChange={onChange}
      className={className}
      options={MOOD_LABELS.map((word, i) => ({
        value: i + 1,
        label: i === 0 || i === 4 ? `${i + 1} ${word}` : String(i + 1),
        srLabel: `${i + 1} ${word}`,
      }))}
    />
  );
}

/** Segmented control for switching views of the same data (≤4 segments). */
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
  className,
}: {
  label: string;
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <RadioChoices
      legend={label}
      value={value}
      onChange={onChange}
      options={options.slice(0, 4)}
      className={cn("[&_legend]:sr-only [&>div]:mt-0", className)}
    />
  );
}

/**
 * File drop (DESIGN §9.2): dashed area + "Choose file"; shows accepted types
 * and the size limit; on mobile only the button. Checks type and size.
 */
export function FileDrop({
  label,
  accept,
  acceptLabel,
  maxBytes,
  onFile,
  error,
  className,
}: {
  label: string;
  /** e.g. ".csv,text/csv" */
  accept: string;
  /** e.g. "CSV" */
  acceptLabel: string;
  maxBytes: number;
  onFile: (file: File) => void;
  error?: string;
  className?: string;
}) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = React.useState(false);
  const [problem, setProblem] = React.useState<string | null>(null);
  const hintId = React.useId();
  const limit =
    maxBytes < 1024 * 1024
      ? `${Math.round(maxBytes / 1024)} KB`
      : `${Math.round(maxBytes / 1024 / 1024)} MB`;
  const extensions = accept
    .split(",")
    .map((t) => t.trim().toLowerCase())
    .filter((t) => t.startsWith("."));

  function take(file: File | undefined) {
    if (!file) return;
    const okType =
      extensions.length === 0 || extensions.some((ext) => file.name.toLowerCase().endsWith(ext));
    if (!okType) return setProblem(`Choose a ${acceptLabel} file.`);
    if (file.size > maxBytes) return setProblem(`The file is too large. The limit is ${limit}.`);
    setProblem(null);
    onFile(file);
  }

  const message = problem ?? error;
  return (
    <div className={className}>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          take(e.dataTransfer.files[0]);
        }}
        className={cn(
          "flex flex-col items-start gap-3 rounded-lg tablet:items-center tablet:border tablet:border-dashed tablet:p-6",
          dragging ? "tablet:border-accent tablet:bg-accent-soft" : "tablet:border-line-strong",
        )}
      >
        <p className="hidden text-body text-ink tablet:block">Drop a file here, or</p>
        <Button
          type="button"
          variant="secondary"
          onClick={() => inputRef.current?.click()}
          aria-describedby={hintId}
        >
          <Upload aria-hidden="true" />
          {label}
        </Button>
        <p id={hintId} className="text-small text-ink-muted">
          {acceptLabel} · up to {limit}
        </p>
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => {
            take(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>
      {message ? (
        <p role="alert" className="mt-2 flex items-start gap-1.5 text-small text-danger">
          <CircleX aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
          {message}
        </p>
      ) : null}
    </div>
  );
}

export { controlClass };

/**
 * Switch (DESIGN §9.2): only for settings that take effect immediately. The
 * label is clickable; state is announced as on/off.
 */
export function Switch({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = React.useId();
  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <label htmlFor={id} className="text-body font-semibold text-ink">
          {label}
        </label>
        {description ? (
          <p id={`${id}-desc`} className="text-small text-ink-muted">
            {description}
          </p>
        ) : null}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-describedby={description ? `${id}-desc` : undefined}
        onClick={() => onChange(!checked)}
        className={cn(
          "relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border-2 transition-[background-color,border-color,box-shadow] duration-300 active:scale-95",
          checked
            ? "border-accent bg-accent shadow-[0_0_14px_-4px_var(--accent)]"
            : "border-line-strong bg-surface-sunken",
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            "size-5 rounded-full shadow-float transition-transform duration-300 ease-[var(--ease-spring)]",
            checked ? "translate-x-[22px] bg-on-accent" : "translate-x-0.5 bg-ink-muted",
          )}
        />
      </button>
    </div>
  );
}
