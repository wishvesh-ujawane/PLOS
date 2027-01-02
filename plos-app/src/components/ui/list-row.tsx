"use client";

import * as React from "react";
import Link from "next/link";
import { Check, Clock, Ellipsis, Info, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { PillarKey } from "@/lib/pillars";
import { AiBadge, PillarChip, PillarDot, StatusChip } from "./badge";
import { buttonVariants } from "./button";
import { celebrate, originOf } from "./confetti";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "./menu";
import { IconButton } from "./tooltip";
import { PILLARS } from "@/lib/pillars";

/**
 * List row (DESIGN §8.3): leading control → title + secondary line → meta →
 * actions. The main area opens details; the leading control does its own
 * action; the two never overlap. ≥48 px, 1 px top border, 2-line clamp.
 */
export function ListRow({
  leading,
  title,
  secondary,
  meta,
  metaBelow = false,
  actions,
  below,
  onOpen,
  href,
  muted = false,
  className,
}: {
  leading?: React.ReactNode;
  title: React.ReactNode;
  secondary?: React.ReactNode;
  meta?: React.ReactNode;
  /** On phones, gives `meta` its own full-width line under the title. */
  metaBelow?: boolean;
  actions?: React.ReactNode;
  /** Full-width content under the row, e.g. the text read from a file. */
  below?: React.ReactNode;
  /** Opens details (sheet on mobile, side panel or dialog on desktop). */
  onOpen?: () => void;
  href?: string;
  muted?: boolean;
  className?: string;
}) {
  const main = (
    <>
      <span
        className={cn(
          "line-clamp-2 text-body font-semibold",
          muted ? "text-ink-muted line-through" : "text-ink",
        )}
      >
        {title}
      </span>
      {secondary ? (
        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-small text-ink-muted">
          {secondary}
        </span>
      ) : null}
    </>
  );
  const mainClass =
    "flex min-w-0 flex-1 flex-col items-start py-3 text-left outline-offset-2 focus-visible:outline-2 focus-visible:outline-accent";
  return (
    <li
      className={cn(
        "flex min-h-12 animate-rise items-center gap-3 rounded-md border-t border-line transition-colors duration-200 first:border-t-0 hover:bg-surface-sunken/60",
        metaBelow && "max-tablet:flex-wrap max-tablet:gap-y-0 max-tablet:pb-3",
        below ? "flex-wrap gap-y-0" : null,
        className,
      )}
    >
      {leading ? <div className="shrink-0">{leading}</div> : null}
      {href ? (
        <Link href={href} className={mainClass}>
          {main}
        </Link>
      ) : onOpen ? (
        <button type="button" onClick={onOpen} className={mainClass}>
          {main}
        </button>
      ) : (
        <div className={mainClass}>{main}</div>
      )}
      {meta ? (
        <div
          className={cn(
            "shrink-0 text-right text-small text-ink-muted tabular",
            metaBelow && "max-tablet:order-last max-tablet:w-full",
          )}
        >
          {meta}
        </div>
      ) : null}
      {actions ? <div className="flex shrink-0 items-center">{actions}</div> : null}
      {below ? <div className="order-last w-full min-w-0">{below}</div> : null}
    </li>
  );
}

/** Round checkbox: 24 px visual, 44 px tap area (DESIGN §8.4). */
export function RoundCheck({
  checked,
  onChange,
  label,
  size = "default",
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Accessible name, e.g. "Mark 'Pay rent' done". */
  label: string;
  size?: "default" | "large";
}) {
  return (
    <label className="group/check relative grid size-11 cursor-pointer place-items-center rounded-full has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-[-4px] has-[:focus-visible]:outline-accent">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => {
          // A small burst where it was ticked (DESIGN §11.2).
          if (e.target.checked) celebrate(originOf(e.currentTarget.parentElement), "small");
          onChange(e.target.checked);
        }}
        aria-label={label}
        className="sr-only"
      />
      <span
        aria-hidden="true"
        className={cn(
          "relative grid place-items-center rounded-full border-2 transition-[background-color,border-color,transform] duration-200 group-active/check:scale-90",
          size === "large" ? "size-8" : "size-6",
          checked
            ? "border-accent bg-accent text-on-accent"
            : "border-line-strong bg-surface group-hover/check:border-accent",
        )}
      >
        {checked ? (
          <>
            <span className="absolute inset-0 animate-[plos-ping_600ms_var(--ease-enter)_1] rounded-full bg-accent" />
            <Check
              className={cn(
                "relative animate-[plos-check-pop_360ms_var(--ease-spring)_both]",
                size === "large" ? "size-5" : "size-4",
              )}
              strokeWidth={3}
            />
          </>
        ) : null}
      </span>
    </label>
  );
}

export interface TaskRowProps {
  title: string;
  done: boolean;
  onToggle: (done: boolean) => void;
  onOpen?: () => void;
  /** Already formatted, e.g. "Today", "2 days ago". */
  dueLabel?: string;
  overdue?: boolean;
  pillar?: PillarKey;
  pillarName?: string;
  context?: string;
  estimate?: string;
  priority?: "P1" | "P2" | "P3" | "P4";
  aiCreated?: boolean;
  actions?: React.ReactNode;
}

/** Task row (DESIGN §8.4). P3/P4 show nothing; overdue shows the word. */
export function TaskRow({
  title,
  done,
  onToggle,
  onOpen,
  dueLabel,
  overdue = false,
  pillar,
  pillarName,
  context,
  estimate,
  priority,
  aiCreated = false,
  actions,
}: TaskRowProps) {
  const secondary =
    dueLabel || pillar || context || estimate ? (
      <>
        {dueLabel ? (
          <span className={overdue && !done ? "font-semibold text-attention" : undefined}>
            {overdue && !done ? `Overdue · ${dueLabel}` : dueLabel}
          </span>
        ) : null}
        {pillar ? (
          <span className="inline-flex items-center gap-1">
            <PillarDot pillar={pillar} />
            {pillarName ?? PILLARS[pillar].name}
          </span>
        ) : null}
        {context ? <span>{context}</span> : null}
        {estimate ? <span>{estimate}</span> : null}
      </>
    ) : undefined;
  return (
    <ListRow
      leading={
        <RoundCheck
          checked={done}
          onChange={onToggle}
          label={`Mark '${title}' ${done ? "not done" : "done"}`}
        />
      }
      title={
        <>
          {aiCreated ? <AiBadge static className="mr-1.5 align-middle" /> : null}
          {title}
        </>
      }
      secondary={secondary}
      meta={
        priority === "P1" || priority === "P2" ? (
          <StatusChip tone={priority === "P1" ? "attention" : "neutral"}>{priority}</StatusChip>
        ) : undefined
      }
      actions={actions}
      onOpen={onOpen}
      muted={done}
    />
  );
}

export type SnoozeChoice = "tomorrow" | "next-week" | "pick-date";

/**
 * Action item (DESIGN §8.6): checkbox → optional rank → title → reason line
 * (≤15 words, "Why this?" opens why it is listed) → pillar chip, effort → Snooze and
 * an overflow menu with "Not relevant". An item that can't be ticked off here (a
 * goal, a key date, a nudge) has its kind's icon and an "Open" link instead.
 */
export function ActionItem({
  rank,
  title,
  reason,
  pillar,
  effort,
  done = false,
  onToggle,
  icon: Icon,
  openHref,
  onOpen,
  onWhy,
  onSnooze,
  onNotRelevant,
}: {
  rank?: number;
  title: string;
  reason: string;
  pillar?: PillarKey;
  effort?: string;
  done?: boolean;
  /** Only for tasks: ticking completes it. */
  onToggle?: (done: boolean) => void;
  /** Shown in place of the tick when there is no `onToggle`. */
  icon?: LucideIcon;
  openHref?: string | null;
  onOpen?: () => void;
  onWhy?: () => void;
  onSnooze: (choice: SnoozeChoice) => void;
  onNotRelevant: () => void;
}) {
  return (
    <li className="flex animate-rise gap-3 rounded-md border-t border-line py-3 transition-colors duration-200 first:border-t-0 hover:bg-surface-sunken/60">
      {onToggle ? (
        <RoundCheck checked={done} onChange={onToggle} label={`Mark '${title}' done`} />
      ) : (
        <span
          aria-hidden="true"
          className="grid size-11 shrink-0 place-items-center text-ink-muted"
        >
          {Icon ? <Icon className="size-5" /> : null}
        </span>
      )}
      <div className="min-w-0 flex-1 pt-2.5">
        <p
          className={cn(
            "text-body font-semibold",
            done ? "text-ink-muted line-through" : "text-ink",
          )}
        >
          {rank !== undefined ? (
            <span
              className="mr-2 text-eyebrow font-semibold text-ink-muted"
              aria-label={`Rank ${rank}`}
            >
              {rank}
            </span>
          ) : null}
          {title}
        </p>
        <p className="mt-0.5 flex items-start gap-1 text-small text-ink-muted">
          {onWhy ? (
            <button
              type="button"
              onClick={onWhy}
              aria-label="Why this?"
              className="-m-2 grid size-8 shrink-0 place-items-center rounded-sm hover:text-ink"
            >
              <Info aria-hidden="true" className="size-4" />
            </button>
          ) : null}
          <span>{reason}</span>
        </p>
        {pillar || effort ? (
          <p className="mt-1.5 flex flex-wrap items-center gap-2 text-small text-ink-muted">
            {pillar ? <PillarChip pillar={pillar} /> : null}
            {effort ? <span>{effort}</span> : null}
          </p>
        ) : null}
        {openHref ? (
          <Link
            href={openHref}
            onClick={onOpen}
            aria-label={`Open '${title}'`}
            className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "mt-2")}
          >
            Open
          </Link>
        ) : null}
      </div>
      <div className="flex shrink-0 items-start pt-0.5">
        <Menu>
          <MenuTrigger asChild>
            <IconButton label={`Snooze '${title}'`}>
              <Clock aria-hidden="true" />
            </IconButton>
          </MenuTrigger>
          <MenuContent>
            <MenuItem onSelect={() => onSnooze("tomorrow")}>Tomorrow</MenuItem>
            <MenuItem onSelect={() => onSnooze("next-week")}>Next week</MenuItem>
            <MenuItem onSelect={() => onSnooze("pick-date")}>Pick a date</MenuItem>
          </MenuContent>
        </Menu>
        <Menu>
          <MenuTrigger asChild>
            <IconButton label={`More actions for '${title}'`}>
              <Ellipsis aria-hidden="true" />
            </IconButton>
          </MenuTrigger>
          <MenuContent>
            {onWhy ? <MenuItem onSelect={onWhy}>Why this?</MenuItem> : null}
            {onWhy ? <MenuSeparator /> : null}
            <MenuItem onSelect={onNotRelevant}>Not relevant</MenuItem>
          </MenuContent>
        </Menu>
      </div>
    </li>
  );
}
