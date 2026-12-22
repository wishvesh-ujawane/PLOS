"use client";

import * as React from "react";
import { formatDay } from "@/lib/dates";
import { Button } from "./button";
import { Notice } from "./notice";

/**
 * A field that was changed on another device while it was being edited here: shows
 * the other version and lets the owner choose. What was typed stays until then.
 */
export function ClashNotice({
  label,
  other,
  onKeepMine,
  onUseOther,
}: {
  /** The field's label, e.g. "Next". */
  label: string;
  /** The other version in words; left out when it has no readable text. */
  other?: string | null;
  onKeepMine: () => void;
  onUseOther: () => void;
}) {
  return (
    <Notice tone="attention" className="mt-2">
      <p>
        &apos;{label}&apos; was also changed somewhere else
        {other === undefined ? "." : other ? " to:" : ": it was cleared."}
      </p>
      {other ? <p className="whitespace-pre-wrap break-words font-semibold">{other}</p> : null}
      <div className="mt-2 flex flex-wrap gap-2">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          aria-label={`Keep mine: ${label}`}
          onClick={onKeepMine}
        >
          Keep mine
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          aria-label={`Use the other version: ${label}`}
          onClick={onUseOther}
        >
          Use the other version
        </Button>
      </div>
    </Notice>
  );
}

export const CHOOSE_FIRST = "Choose which version to keep first.";

/** A clashing field in words: its label, and the other version when it can be said in words. */
export interface ClashWords {
  label: string;
  other?: string | null;
}

/** Each field's label, or its label and how to say its value (undefined = it can't be said). */
export type FieldWords<T extends object> = {
  [K in keyof T]: string | readonly [label: string, say: (value: T[K]) => string | undefined];
};

export const sayDay = (date: string) => date && formatDay(date);
export const sayOnOff = (on: boolean) => (on ? "On" : "Off");

export function wordsFor<T extends object>(words: FieldWords<T>) {
  return (base: T, key: keyof T): ClashWords => {
    const word = words[key];
    if (typeof word !== "string") return { label: word[0], other: word[1](base[key]) };
    const value = base[key];
    return { label: word, other: value === null ? "" : String(value) };
  };
}

/**
 * All the choices an edit form is waiting for, at the top of the form. A save that was
 * held back by them (`held` goes up) moves the focus here, so it's seen and read out.
 */
export function ClashNotices<T extends object>({
  edit,
  describe,
}: {
  edit: {
    base: T;
    clashes: ReadonlyArray<keyof T>;
    choose: (key: keyof T, keep: "mine" | "other") => void;
    held: number;
  };
  describe: (base: T, key: keyof T) => ClashWords;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const seen = React.useRef(edit.held);
  const titleId = React.useId();
  React.useEffect(() => {
    // The newest version can arrive just after the save was held back.
    if (edit.held === seen.current || !ref.current) return;
    seen.current = edit.held;
    ref.current.focus();
  });
  if (edit.clashes.length === 0) return null;
  return (
    <div
      ref={ref}
      role="group"
      tabIndex={-1}
      aria-labelledby={titleId}
      className="rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      <p id={titleId} className="text-body font-semibold">
        {CHOOSE_FIRST}
      </p>
      {edit.clashes.map((key) => (
        <ClashNotice
          key={String(key)}
          {...describe(edit.base, key)}
          onKeepMine={() => edit.choose(key, "mine")}
          onUseOther={() => edit.choose(key, "other")}
        />
      ))}
    </div>
  );
}
