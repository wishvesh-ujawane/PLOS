"use client";

import * as React from "react";
import { Target } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ClashNotice } from "@/components/ui/clash-notice";
import { celebrate } from "@/components/ui/confetti";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { RoundCheck } from "@/components/ui/list-row";
import { Notice } from "@/components/ui/notice";
import { Radar } from "@/components/ui/radar";
import { sameValue } from "@/components/ui/use-synced-form";
import { formatTime } from "@/lib/dates";
import { ApiError, apiFetch } from "@/lib/query";
import { cn } from "@/lib/utils";

export interface OneThingBoard {
  date: string;
  dailyEntry: {
    oneThing: string | null;
    oneThingDone: boolean;
    oneThingDoneAt: string | null;
    updatedAt: string;
  } | null;
  oneThingSuggestion: string | null;
}

const message = (err: unknown) =>
  err instanceof ApiError ? err.message : "Couldn't save. Check your connection and try again.";

/**
 * One Thing today (FR-BRD-03, DESIGN §8.7): the green hero card on the Board. If it
 * was changed on another device, the latest version loads, what was typed stays, and
 * the owner chooses between the two before anything is saved.
 */
export function OneThingHero({ board, onChange }: { board: OneThingBoard; onChange: () => void }) {
  const entry = board.dailyEntry;
  const [editing, setEditing] = React.useState(false);
  const [text, setText] = React.useState("");
  /** The saved One Thing this edit started from; a different one now is a clash. */
  const [startedFrom, setStartedFrom] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const value = entry?.oneThing ?? null;
  const canCancel = value !== null || board.oneThingSuggestion !== null;
  const clash =
    editing && !saving && !sameValue(value ?? "", startedFrom) && !sameValue(value ?? "", text);

  function startEditing(next: string) {
    if (!editing) setStartedFrom(value ?? "");
    setEditing(true);
    setText(next);
  }
  function stopEditing() {
    setEditing(false);
    setText("");
    setError(null);
  }

  async function save(body: { oneThing?: string | null; oneThingDone?: boolean }) {
    setError(null);
    setSaving(true);
    try {
      await apiFetch(`/api/daily-entries/${board.date}`, {
        method: "PUT",
        body: { ...body, ...(entry ? { expectedUpdatedAt: entry.updatedAt } : {}) },
      });
      if (body.oneThingDone === true) celebrate();
      setEditing(false);
      setText("");
      onChange();
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setError(
          body.oneThing === undefined
            ? "Your One Thing changed somewhere else. Here's the latest."
            : "Your day changed somewhere else. Your text is kept: press Set again to save it.",
        );
        onChange();
      } else setError(message(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card
      as="section"
      variant="hero"
      aria-labelledby="one-thing"
      className="relative overflow-hidden"
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -left-24 -top-24 size-72 animate-[plos-float_7s_ease-in-out_infinite] rounded-full bg-accent/10 blur-3xl"
      />
      <Radar className="-right-10 top-1/2 hidden size-[260px] -translate-y-1/2 desktop:block" />
      <div className="relative space-y-4 p-5 desktop:p-7 desktop:pr-[220px]">
        <h2
          id="one-thing"
          className="flex items-center gap-2 text-eyebrow font-semibold uppercase tracking-[0.14em] text-accent"
        >
          <Target aria-hidden="true" className="size-4" />
          One Thing today
        </h2>
        {error && !clash ? <Notice tone="danger">{error}</Notice> : null}
        {clash ? (
          <ClashNotice
            label="One Thing"
            other={value}
            onKeepMine={() => {
              setStartedFrom(value ?? "");
              setError(null);
            }}
            onUseOther={stopEditing}
          />
        ) : null}
        {editing || (!value && !board.oneThingSuggestion) ? (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (clash) return;
              // A different One Thing starts not done.
              const changed = text.trim() !== (value ?? "");
              void save({
                oneThing: text,
                ...(entry?.oneThingDone && changed ? { oneThingDone: false } : {}),
              });
            }}
          >
            <div className="min-w-40 flex-1">
              <Field label="Your One Thing">
                {(p) => (
                  <Input
                    {...p}
                    // "Change" was pressed: the field replaces the button, so it takes the focus.
                    autoFocus={editing}
                    value={text}
                    maxLength={500}
                    // Typing keeps the field open even if a refresh brings a suggestion.
                    onChange={(e) => startEditing(e.target.value)}
                  />
                )}
              </Field>
            </div>
            <Button type="submit" loading={saving}>
              Set
            </Button>
            {editing && canCancel ? (
              <Button variant="ghost" onClick={stopEditing}>
                Cancel
              </Button>
            ) : null}
          </form>
        ) : value ? (
          <>
            <div className="flex items-start gap-2">
              <RoundCheck
                size="large"
                checked={!!entry?.oneThingDone}
                onChange={(done) => void save({ oneThingDone: done })}
                label={`Mark '${value}' done`}
              />
              <p
                className={cn(
                  "min-w-0 flex-1 pt-1 text-title font-semibold tablet:text-page",
                  // Full ink: muted text is below 4.5:1 on the hero's glow in the dark theme.
                  entry?.oneThingDone && "line-through",
                )}
              >
                {value}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {entry?.oneThingDone && entry.oneThingDoneAt ? (
                <p className="text-small font-semibold text-accent">
                  Done at {formatTime(new Date(entry.oneThingDoneAt))}
                </p>
              ) : null}
              <Button
                variant="ghost"
                size="sm"
                className="text-accent"
                onClick={() => startEditing(value)}
              >
                Change
              </Button>
            </div>
          </>
        ) : (
          <div className="space-y-3">
            <p className="text-title font-semibold tablet:text-page">{board.oneThingSuggestion}</p>
            <p className="flex flex-wrap items-center gap-2 text-small text-ink-muted">
              Suggested from your top task.
              <Button
                size="sm"
                loading={saving}
                onClick={() => void save({ oneThing: board.oneThingSuggestion })}
              >
                Accept
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="text-accent"
                onClick={() => startEditing("")}
              >
                Change
              </Button>
            </p>
          </div>
        )}
      </div>
    </Card>
  );
}
