"use client";

import * as React from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Checklist } from "@/components/ui/flow";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { useIdempotencyKeys } from "@/components/ui/use-dialog-save";
import { formatDay, todayIst } from "@/lib/dates";
import { ApiError, apiFetch } from "@/lib/query";

export interface GoalCriterion {
  id: string;
  text: string;
  metAt: string | null;
}

const message = (err: unknown) =>
  err instanceof ApiError ? err.message : "Couldn't save. Check your connection and try again.";

/**
 * "Done when" criteria of a goal (PRD FR-GOL-03, DESIGN §14.3, F7): tick each
 * one met, add or remove them; when all are met, offer to mark the goal done.
 */
export function GoalCriteriaDialog({
  goal,
  onClose,
  onChanged,
  onMarkDone,
}: {
  goal: { id: string; title: string; completedAt: string | null; criteria: GoalCriterion[] } | null;
  onClose: () => void;
  onChanged: () => Promise<unknown>;
  onMarkDone: () => void;
}) {
  const [text, setText] = React.useState("");
  const keyFor = useIdempotencyKeys();
  const [adding, setAdding] = React.useState(false);
  const [removing, setRemoving] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const today = todayIst();

  async function run(action: () => Promise<unknown>) {
    setError(null);
    try {
      await action();
      await onChanged();
    } catch (err) {
      setError(message(err));
    }
  }

  async function add() {
    if (!goal || !text.trim() || adding) return;
    setAdding(true);
    await run(async () => {
      const url = `/api/goals/${goal.id}/criteria`;
      const body = { text };
      await apiFetch(url, { method: "POST", body, idempotencyKey: keyFor([url, body]) });
      keyFor.reset();
      setText("");
    });
    setAdding(false);
  }

  async function remove(id: string) {
    setRemoving(id);
    await run(() => apiFetch(`/api/goal-criteria/${id}`, { method: "DELETE" }));
    setRemoving(null);
  }

  return (
    <Dialog
      open={goal !== null}
      onOpenChange={(open) => !open && onClose()}
      title={goal ? `Done when: ${goal.title}` : "Done when"}
      dirty={text.trim() !== ""}
      footer={<Button onClick={onClose}>Close</Button>}
    >
      {goal ? (
        <div className="space-y-4">
          {error ? <Notice tone="danger">{error}</Notice> : null}
          {goal.criteria.length === 0 ? (
            <p className="text-body text-ink-muted">
              Add what has to be true for this goal to be done, one thing at a time.
            </p>
          ) : (
            <Checklist
              title="Criteria"
              items={goal.criteria.map((c) => ({
                id: c.id,
                text: c.text,
                doneLabel: c.metAt ? formatDay(todayIst(new Date(c.metAt)), { today }) : null,
              }))}
              onToggle={(id, met) =>
                void run(() =>
                  apiFetch(`/api/goal-criteria/${id}`, { method: "PATCH", body: { met } }),
                )
              }
              onRemove={(id) => void remove(id)}
              removing={removing}
              {...(goal.completedAt
                ? {}
                : {
                    completeMessage: "Every criterion is met. Mark the goal done?",
                    completeAction: (
                      <Button size="sm" onClick={onMarkDone}>
                        Mark goal done
                      </Button>
                    ),
                  })}
            />
          )}
          <form
            noValidate
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void add();
            }}
          >
            <Input
              aria-label="New criterion"
              placeholder="Add a criterion"
              value={text}
              maxLength={200}
              onChange={(e) => setText(e.target.value)}
            />
            <Button type="submit" variant="secondary" loading={adding}>
              <Plus aria-hidden="true" />
              Add
            </Button>
          </form>
        </div>
      ) : null}
    </Dialog>
  );
}
