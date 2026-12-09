"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Field, FileDrop } from "@/components/ui/field";
import { Textarea } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { ApiError } from "@/lib/query";
import { PROFILE_MAX_CHARS, type RoutineSuggestion } from "@/lib/validations/onboarding";
import { useProfileImport } from "./use-onboarding";

/**
 * Step 3: a profile markdown file → suggestions in Approvals (PRD FR-ONB-03).
 * Routine times found in it pre-fill the next step; nothing is saved here.
 */
export function ProfileStep({ onDone }: { onDone: (routine: RoutineSuggestion | null) => void }) {
  const read = useProfileImport();
  const [text, setText] = React.useState("");
  const [result, setResult] = React.useState<{ count: number; routine: boolean } | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  async function submit() {
    if (!text.trim()) {
      setError("Add your profile file or paste its text first.");
      return;
    }
    setError(null);
    try {
      const res = await read.mutateAsync(text);
      setResult({ count: res.proposals.length, routine: res.routine !== null });
      onDone(res.routine);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Couldn't read the profile. Check your connection.",
      );
    }
  }

  if (result) {
    return (
      <div className="space-y-3">
        <Notice tone="success">
          {result.count > 0
            ? `${result.count} suggestion${result.count === 1 ? " is" : "s are"} waiting for you in Approvals: memories, people, key dates and goals. Nothing is saved until you approve it.`
            : "Nothing new was found in the profile."}
        </Notice>
        {result.routine ? (
          <p className="text-body text-ink-muted">
            Your routine times are filled in on the next step.
          </p>
        ) : null}
        {result.count > 0 ? (
          <p className="text-body text-ink-muted">
            Review them any time from{" "}
            <Link href="/approvals" className="font-semibold text-accent underline">
              Approvals
            </Link>
            .
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-body text-ink-muted">
        Add your <code>profile.md</code> (who you are, the people in your life, important dates,
        goals, your routine). The AI turns it into suggestions you approve one by one.
      </p>
      <FileDrop
        label="Profile file"
        accept=".md,.markdown,.txt,text/markdown,text/plain"
        acceptLabel="Markdown or text"
        maxBytes={PROFILE_MAX_CHARS}
        onFile={(file) => void file.text().then(setText)}
      />
      <Field label="Or paste it here" hint="50 KB at most.">
        {(control) => (
          <Textarea
            {...control}
            rows={8}
            value={text}
            maxLength={PROFILE_MAX_CHARS}
            onChange={(e) => setText(e.target.value)}
          />
        )}
      </Field>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Button onClick={() => void submit()} loading={read.isPending}>
        Read my profile
      </Button>
    </div>
  );
}
