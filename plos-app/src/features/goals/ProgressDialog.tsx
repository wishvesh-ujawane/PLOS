"use client";

import * as React from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { Button, buttonVariants } from "@/components/ui/button";
import { ClashNotices, wordsFor } from "@/components/ui/clash-notice";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { useDialogSave } from "@/components/ui/use-dialog-save";
import { useEditForm } from "@/components/ui/use-synced-form";
import { apiFetch, refreshAfter } from "@/lib/query";
import type { Goal } from "./GoalsPage";

interface ProgressForm {
  currentValue: string;
  progress: string;
}

const formFrom = (g?: Goal | null): ProgressForm => ({
  currentValue: g?.currentValue != null ? String(g.currentValue) : "",
  progress: g ? String(g.progress) : "0",
});

const bodyFrom = (form: ProgressForm, goal: Goal) =>
  goal.targetValue !== null
    ? { currentValue: form.currentValue.trim() === "" ? null : Number(form.currentValue) }
    : { progress: Number(form.progress) };

/** Where a linked goal's numbers come from, and the screen that moves them. */
const LINKED: Record<string, { text: string; href: string; action: string }> = {
  HABIT_STREAK: {
    text: "This goal follows a habit streak. Tick the habit each day and it moves by itself.",
    href: "/habits",
    action: "Open Habits",
  },
  HEALTH_METRIC: {
    text: "This goal follows your health check-ins. Log a check-in and it moves by itself.",
    href: "/health",
    action: "Open Health",
  },
  PLANNER_GOAL: {
    text: "This goal follows your Master Planner data. Sync the planner to move it.",
    href: "/finance",
    action: "Open Finance",
  },
  BUSINESS_KPI: {
    text: "This goal follows a business KPI. Add this week's value and it moves by itself.",
    href: "/businesses",
    action: "Open Businesses",
  },
};

/**
 * "Update progress" on a goal (FR-GOL-01): its current value, or a percentage when it has
 * no target. A linked goal says where its number comes from instead.
 */
export function ProgressDialog({ goal, onClose }: { goal: Goal | null; onClose: () => void }) {
  const client = useQueryClient();
  const open = goal !== null;
  const edit = useEditForm(open, goal, formFrom);
  const { form, patch, dirty } = edit;
  const { fields, saving, save, invalid } = useDialogSave({
    open,
    onClose,
    refresh: () => refreshAfter(client, "goals"),
  });
  const linked = goal ? LINKED[goal.measure] : undefined;
  const hasTarget = goal?.targetValue != null;

  function submit() {
    if (!goal) return;
    // An emptied percentage isn't 0%.
    if (goal.targetValue === null && form.progress.trim() === "") {
      return invalid({ progress: "Enter a number from 0 to 100." });
    }
    const url = `/api/goals/${goal.id}`;
    void save(
      (limit) =>
        edit.save({
          url,
          toBody: (f) => bodyFrom(f, goal),
          load: () => apiFetch<Goal>(url),
          limit,
        }),
      { name: goal.title, message: "Progress saved" },
    );
  }

  return (
    <Dialog
      open={open}
      busy={saving}
      onOpenChange={(next) => !next && onClose()}
      title="Update progress"
      description={goal?.title}
      dirty={dirty}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {linked ? "Close" : "Cancel"}
          </Button>
          {linked ? (
            <Link href={linked.href} className={buttonVariants()}>
              {linked.action}
            </Link>
          ) : (
            <Button loading={saving} onClick={submit}>
              Save progress
            </Button>
          )}
        </>
      }
    >
      {linked ? (
        <p className="text-body">{linked.text}</p>
      ) : (
        <form
          noValidate
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          {fields._root ? <Notice tone="danger">{fields._root}</Notice> : null}
          <ClashNotices
            edit={edit}
            describe={wordsFor<ProgressForm>({
              currentValue: "Current value",
              progress: "Progress (%)",
            })}
          />
          {hasTarget ? (
            <Field
              label="Where are you now?"
              hint={`${
                goal.startValue !== null ? `Started at ${goal.startValue} · ` : ""
              }Target: ${goal.targetValue}${goal.unit ? ` ${goal.unit}` : ""}`}
              error={fields.currentValue}
            >
              {(p) => (
                <Input
                  {...p}
                  type="number"
                  inputMode="decimal"
                  min={0}
                  value={form.currentValue}
                  onChange={(e) => patch({ currentValue: e.target.value })}
                />
              )}
            </Field>
          ) : (
            <Field label="How far along are you? (%)" error={fields.progress}>
              {(p) => (
                <Input
                  {...p}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={100}
                  value={form.progress}
                  onChange={(e) => patch({ progress: e.target.value })}
                />
              )}
            </Field>
          )}
        </form>
      )}
    </Dialog>
  );
}
