"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { useToday } from "@/components/layout/use-today";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { TaskRow } from "@/components/ui/list-row";
import { Notice } from "@/components/ui/notice";
import { notifyUndo } from "@/components/ui/toast";
import { NewTaskDialog } from "@/features/tasks/NewTaskDialog";
import { useRefreshTasks, type Task } from "@/features/tasks/use-tasks";
import { formatRelativeDay, relativeDayInText, todayIst } from "@/lib/dates";
import { ApiError, apiFetch } from "@/lib/query";
import { promiseDay } from "@/lib/relations";
import { isOverdue } from "@/lib/tasks";
import type { PersonDetail, PersonPromise } from "./use-relations";

/** A ticked row stays where it was this long (DESIGN §8.4). */
const DONE_LINGER_MS = 2000;

const errorMessage = (err: unknown) =>
  err instanceof ApiError ? err.message : "Couldn't save. Check your connection and try again.";

/**
 * "Promised" on a person's page (FR-REL-06, DESIGN §14.8): the tasks linked to them.
 * Ticking one completes the task itself.
 */
export function PromisesCard({ person, heading }: { person: PersonDetail; heading: "h2" | "h3" }) {
  const router = useRouter();
  const refresh = useRefreshTasks();
  const today = useToday();
  const card = React.useRef<HTMLDivElement>(null);
  const [adding, setAdding] = React.useState(false);
  /** Ticks shown before the person has been read again. */
  const [ticks, setTicks] = React.useState<ReadonlyMap<string, boolean>>(new Map());
  const [error, setError] = React.useState<string | null>(null);
  const { open, kept } = person.promises;
  const Subheading = heading === "h2" ? "h3" : "h4";

  const showTick = (id: string, done: boolean | null) =>
    setTicks((current) => {
      const next = new Map(current);
      if (done === null) next.delete(id);
      else next.set(id, done);
      return next;
    });

  /** The row moves to the other list; the keyboard's focus must not be lost with it. */
  async function reload(id: string) {
    const hadFocus = card.current?.contains(document.activeElement) ?? false;
    await refresh();
    showTick(id, null);
    if (hadFocus) {
      requestAnimationFrame(() => {
        if (document.activeElement === document.body) card.current?.focus();
      });
    }
  }

  async function complete(id: string) {
    setError(null);
    showTick(id, true);
    try {
      const { nextTask } = await apiFetch<{ nextTask: Task | null }>(`/api/tasks/${id}/complete`, {
        method: "POST",
      });
      const repeat = nextTask?.dueDate ?? nextTask?.plannedFor;
      notifyUndo(
        repeat ? `Done. Next one ${relativeDayInText(repeat, today)}` : "Done",
        () => void uncomplete(id),
      );
      setTimeout(() => void reload(id), DONE_LINGER_MS);
    } catch (err) {
      showTick(id, null);
      setError(errorMessage(err));
    }
  }

  async function uncomplete(id: string) {
    setError(null);
    showTick(id, false);
    try {
      await apiFetch(`/api/tasks/${id}/uncomplete`, { method: "POST" });
      await reload(id);
    } catch (err) {
      showTick(id, null);
      setError(errorMessage(err));
    }
  }

  function row(promise: PersonPromise) {
    const done = ticks.get(promise.id) ?? promise.completedAt !== null;
    const day = promiseDay(promise, today);
    const keptOn = promise.completedAt ? todayIst(new Date(promise.completedAt)) : null;
    return (
      <TaskRow
        key={promise.id}
        title={promise.title}
        done={done}
        onToggle={(on) => void (on ? complete(promise.id) : uncomplete(promise.id))}
        onOpen={() => router.push(`/tasks?item=${promise.id}`)}
        dueLabel={keptOn || !day ? undefined : formatRelativeDay(day, today)}
        overdue={isOverdue(promise.dueDate, done, today)}
        context={keptOn ? `Kept ${relativeDayInText(keptOn, today)}` : undefined}
        priority={promise.priority}
        aiCreated={promise.source === "AI" || promise.source === "REVIEW"}
      />
    );
  }

  return (
    <Card
      as="section"
      ref={card}
      tabIndex={-1}
      aria-labelledby="person-promises"
      className="focus-visible:outline-2 focus-visible:outline-accent"
    >
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle as={heading} id="person-promises">
          Promised
        </CardTitle>
        {person.archivedAt ? null : (
          <Button variant="ghost" size="sm" onClick={() => setAdding(true)}>
            <Plus aria-hidden="true" />
            Add a promise
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-3">
        {error ? <Notice tone="danger">{error}</Notice> : null}
        {open.length === 0 ? (
          <p className="text-body text-ink-muted">
            {kept.length === 0
              ? "Nothing promised yet. Add what you said you'd do."
              : "No open promises."}
          </p>
        ) : (
          <ul aria-label="Open promises">{open.map(row)}</ul>
        )}
        {kept.length > 0 ? (
          <div>
            <Subheading className="text-small font-semibold text-ink-muted">Kept</Subheading>
            <ul aria-label="Kept promises">{kept.map(row)}</ul>
          </div>
        ) : null}
      </CardContent>
      <NewTaskDialog open={adding} onOpenChange={setAdding} defaults={{ personId: person.id }} />
    </Card>
  );
}
