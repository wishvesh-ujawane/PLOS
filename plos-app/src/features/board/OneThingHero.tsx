"use client";

import * as React from "react";
import { Target } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { celebrate } from "@/components/ui/confetti";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { RoundCheck } from "@/components/ui/list-row";
import { Notice } from "@/components/ui/notice";
import { Radar } from "@/components/ui/radar";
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

/** One Thing today (FR-BRD-03, DESIGN §8.7): the green hero card on the Board. */
export function OneThingHero({ board, onChange }: { board: OneThingBoard; onChange: () => void }) {
  const entry = board.dailyEntry;
  const [editing, setEditing] = React.useState(false);
  const [text, setText] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const value = entry?.oneThing ?? null;

  async function save(body: Record<string, unknown>) {
    setError(null);
    setSaving(true);
    try {
      await apiFetch(`/api/daily-entries/${board.date}`, {
        method: "PUT",
        body: { ...body, ...(entry ? { expectedUpdatedAt: entry.updatedAt } : {}) },
      });
      if (body.oneThingDone === true) celebrate();
      setEditing(false);
      onChange();
    } catch (err) {
      setError(message(err));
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
      <Radar className="-right-10 top-1/2 hidden size-[260px] -translate-y-1/2 tablet:block" />
      <div className="relative space-y-4 p-5 desktop:p-7 tablet:pr-[220px]">
        <h2
          id="one-thing"
          className="flex items-center gap-2 text-eyebrow font-semibold uppercase tracking-[0.14em] text-accent"
        >
          <Target aria-hidden="true" className="size-4" />
          One Thing today
        </h2>
        {error ? <Notice tone="danger">{error}</Notice> : null}
        {editing || (!value && !board.oneThingSuggestion) ? (
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void save({ oneThing: text });
            }}
          >
            <div className="flex-1">
              <Field label="Your One Thing">
                {(p) => (
                  <Input
                    {...p}
                    value={text}
                    maxLength={500}
                    onChange={(e) => setText(e.target.value)}
                  />
                )}
              </Field>
            </div>
            <Button type="submit" loading={saving}>
              Set
            </Button>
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
                  entry?.oneThingDone && "text-ink-muted line-through",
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
                onClick={() => {
                  setText(value);
                  setEditing(true);
                }}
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
                onClick={() => {
                  setText("");
                  setEditing(true);
                }}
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
