"use client";

import * as React from "react";
import { MoreHorizontal, Plus } from "lucide-react";
import { QueryRegion } from "@/components/layout/RegionBoundary";
import { StatusChip } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ClashNotices, sayDay, sayOnOff, wordsFor } from "@/components/ui/clash-notice";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { Notice } from "@/components/ui/notice";
import { notify } from "@/components/ui/toast";
import { useDialogSave } from "@/components/ui/use-dialog-save";
import { loadFromList, useEditForm } from "@/components/ui/use-synced-form";
import { formatMinutes, todayIst } from "@/lib/dates";
import { ApiError, apiFetch } from "@/lib/query";
import {
  useDoses,
  useMedications,
  useRefreshHealth,
  type Dose,
  type Medication,
} from "./use-health";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const STATUS_TEXT = { TAKEN: "Taken", SKIPPED: "Skipped", MISSED: "Missed" } as const;

function message(err: unknown): string {
  return err instanceof ApiError
    ? err.message
    : "Couldn't save. Check your connection and try again.";
}

const toClock = (m: number) =>
  `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const fromClock = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

interface MedForm {
  name: string;
  dose: string;
  times: string[];
  days: number[];
  startDate: string;
  endDate: string;
  active: boolean;
}

function medForm(m?: Medication | null): MedForm {
  return {
    name: m?.name ?? "",
    dose: m?.dose ?? "",
    times: m ? m.timesMin.map(toClock) : ["08:00"],
    days: m?.daysOfWeek ?? [],
    startDate: m?.startDate ?? todayIst(),
    endDate: m?.endDate ?? "",
    active: m?.active ?? true,
  };
}

const medBody = (form: MedForm) => ({
  name: form.name,
  dose: form.dose,
  timesMin: form.times.filter(Boolean).map(fromClock),
  daysOfWeek: form.days,
  startDate: form.startDate,
  endDate: form.endDate || null,
  active: form.active,
});

const MED_WORDS = wordsFor<MedForm>({
  name: "Name",
  dose: "Dose as prescribed",
  times: ["Times", (times) => times.map((t) => formatMinutes(fromClock(t))).join(", ")],
  days: ["Days", (days) => days.map((d) => WEEKDAYS[d - 1]).join(", ") || "Every day"],
  startDate: ["Start", sayDay],
  endDate: ["End", sayDay],
  active: ["Remind me about this medicine", sayOnOff],
});

function MedicationDialog({
  open,
  onOpenChange,
  medication,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  medication: Medication | null;
}) {
  const refresh = useRefreshHealth();
  const edit = useEditForm(open, medication, medForm);
  const { form, patch: set, dirty } = edit;
  const onClose = () => onOpenChange(false);
  const { fields, saving, save } = useDialogSave({ open, onClose, refresh });

  function submit() {
    const name = form.name.trim();
    void save(
      (limit, keyFor) =>
        medication
          ? edit.save({
              url: `/api/medications/${medication.id}`,
              toBody: medBody,
              load: () => loadFromList<Medication>("/api/medications", medication.id),
              limit,
            })
          : apiFetch("/api/medications", {
              method: "POST",
              body: medBody(form),
              idempotencyKey: keyFor(medBody(form)),
              signal: limit,
            }),
      { name, message: medication ? "Saved" : `Added ${name}` },
    );
  }

  return (
    <Dialog
      open={open}
      busy={saving}
      onOpenChange={onOpenChange}
      title={medication ? "Edit medicine" : "Add a medicine"}
      description="Enter the dose exactly as prescribed. PLOS reminds you; it never suggests doses."
      dirty={dirty}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button loading={saving} onClick={submit}>
            {medication ? "Save" : "Add medicine"}
          </Button>
        </>
      }
    >
      <form
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        {fields._root ? <Notice tone="danger">{fields._root}</Notice> : null}
        <ClashNotices edit={edit} describe={MED_WORDS} />
        <Field label="Name" error={fields.name}>
          {(p) => (
            <Input
              {...p}
              value={form.name}
              maxLength={120}
              onChange={(e) => set({ name: e.target.value })}
            />
          )}
        </Field>
        <Field label="Dose as prescribed" hint="For example: 1 tablet" error={fields.dose}>
          {(p) => (
            <Input
              {...p}
              value={form.dose}
              maxLength={120}
              onChange={(e) => set({ dose: e.target.value })}
            />
          )}
        </Field>
        <fieldset className="space-y-2">
          <legend className="text-small font-semibold">Times</legend>
          {form.times.map((t, i) => (
            <div key={i} className="flex items-center gap-2">
              <Input
                type="time"
                aria-label={`Time ${i + 1}`}
                className="max-w-[160px]"
                value={t}
                onChange={(e) =>
                  set({ times: form.times.map((x, j) => (j === i ? e.target.value : x)) })
                }
              />
              {form.times.length > 1 ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => set({ times: form.times.filter((_, j) => j !== i) })}
                >
                  Remove
                </Button>
              ) : null}
            </div>
          ))}
          {fields.timesMin ? <p className="text-small text-danger">{fields.timesMin}</p> : null}
          {form.times.length < 8 ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => set({ times: [...form.times, "20:00"] })}
            >
              <Plus aria-hidden="true" />
              Add a time
            </Button>
          ) : null}
        </fieldset>
        <fieldset>
          <legend className="text-small font-semibold">Days (none ticked = every day)</legend>
          <div className="mt-2 flex flex-wrap gap-3">
            {WEEKDAYS.map((label, i) => (
              <label key={label} className="flex items-center gap-1.5 text-body">
                <input
                  type="checkbox"
                  className="size-4 accent-[var(--color-accent)]"
                  checked={form.days.includes(i + 1)}
                  onChange={(e) =>
                    set({
                      days: e.target.checked
                        ? [...form.days, i + 1].sort()
                        : form.days.filter((d) => d !== i + 1),
                    })
                  }
                />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-4 tablet:grid-cols-2">
          <Field label="Start" error={fields.startDate}>
            {(p) => (
              <Input
                {...p}
                type="date"
                value={form.startDate}
                onChange={(e) => set({ startDate: e.target.value })}
              />
            )}
          </Field>
          <Field label="End" optional error={fields.endDate}>
            {(p) => (
              <Input
                {...p}
                type="date"
                value={form.endDate}
                onChange={(e) => set({ endDate: e.target.value })}
              />
            )}
          </Field>
        </div>
        {medication ? (
          <label className="flex items-center gap-2 text-body">
            <input
              type="checkbox"
              className="size-4 accent-[var(--color-accent)]"
              checked={form.active}
              onChange={(e) => set({ active: e.target.checked })}
            />
            Remind me about this medicine
          </label>
        ) : null}
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}

function DoseRow({ dose }: { dose: Dose }) {
  const refresh = useRefreshHealth();
  const [busy, setBusy] = React.useState<"TAKEN" | "SKIPPED" | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  async function record(status: "TAKEN" | "SKIPPED") {
    setBusy(status);
    setError(null);
    try {
      await apiFetch(`/api/medications/${dose.medicationId}/doses`, {
        method: "PUT",
        body: { scheduledFor: dose.scheduledFor, status },
      });
      await refresh();
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(null);
    }
  }
  const label = `${dose.name} at ${formatMinutes(dose.timeMin)}`;
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 border-t border-line py-2 first:border-t-0">
      <div>
        <p className="text-body font-semibold">{dose.name}</p>
        <p className="text-small text-ink-muted">
          {formatMinutes(dose.timeMin)} · {dose.dose}
        </p>
        {error ? <p className="text-small text-danger">{error}</p> : null}
      </div>
      {dose.status ? (
        <div className="flex items-center gap-2">
          <StatusChip
            tone={
              dose.status === "TAKEN" ? "ok" : dose.status === "MISSED" ? "attention" : "neutral"
            }
          >
            {STATUS_TEXT[dose.status]}
          </StatusChip>
          {dose.status !== "TAKEN" ? (
            <Button
              variant="ghost"
              size="sm"
              loading={busy === "TAKEN"}
              onClick={() => void record("TAKEN")}
              aria-label={`Mark ${label} taken`}
            >
              Taken
            </Button>
          ) : null}
        </div>
      ) : (
        <div className="flex gap-2">
          <Button
            variant="secondary"
            size="sm"
            loading={busy === "TAKEN"}
            disabled={busy === "SKIPPED"}
            onClick={() => void record("TAKEN")}
            aria-label={`Mark ${label} taken`}
          >
            Taken
          </Button>
          <Button
            variant="ghost"
            size="sm"
            loading={busy === "SKIPPED"}
            disabled={busy === "TAKEN"}
            onClick={() => void record("SKIPPED")}
            aria-label={`Skip ${label}`}
          >
            Skip
          </Button>
        </div>
      )}
    </li>
  );
}

/** Medicines (DESIGN §14.7, FR-HLT-03): today's doses as checkable rows, then the list. */
export function MedicinesCard() {
  const today = todayIst();
  const meds = useMedications();
  const doses = useDoses(today);
  const refresh = useRefreshHealth();
  const [editing, setEditing] = React.useState<Medication | null>(null);
  const [adding, setAdding] = React.useState(false);
  const [deleting, setDeleting] = React.useState<Medication | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  async function remove(m: Medication) {
    try {
      await apiFetch(`/api/medications/${m.id}`, { method: "DELETE" });
      setDeleting(null);
      await refresh();
      notify(`Deleted ${m.name}`);
    } catch (err) {
      setError(message(err));
    }
  }

  return (
    <Card as="section" aria-labelledby="medicines-heading">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle as="h2" id="medicines-heading">
          Medicines
        </CardTitle>
        <Button variant="secondary" size="sm" onClick={() => setAdding(true)}>
          <Plus aria-hidden="true" />
          Add
        </Button>
      </CardHeader>
      <CardContent className="space-y-4">
        {error ? <Notice tone="danger">{error}</Notice> : null}
        <QueryRegion
          query={doses}
          loadingLabel="Loading today's doses"
          isEmpty={(d) => d.length === 0}
          empty={<p className="text-body text-ink-muted">No doses today.</p>}
        >
          {(list) => (
            <ul aria-label="Today's doses">
              {list.map((d) => (
                <DoseRow key={`${d.medicationId}-${d.scheduledFor}`} dose={d} />
              ))}
            </ul>
          )}
        </QueryRegion>
        <QueryRegion
          query={meds}
          loadingLabel="Loading medicines"
          isEmpty={(m) => m.length === 0}
          empty={<p className="text-small text-ink-muted">Add a medicine to get reminders.</p>}
        >
          {(list) => (
            <ul aria-label="All medicines" className="space-y-1 border-t border-line pt-3">
              {list.map((m) => (
                <li key={m.id} className="flex items-center justify-between gap-2 text-small">
                  <span className={m.active ? "text-ink" : "text-ink-muted"}>
                    {m.name} · {m.timesMin.map(formatMinutes).join(", ")}
                    {m.active ? "" : " · stopped"}
                  </span>
                  <Menu>
                    <MenuTrigger asChild>
                      <Button variant="ghost" size="icon" aria-label={`More for ${m.name}`}>
                        <MoreHorizontal aria-hidden="true" />
                      </Button>
                    </MenuTrigger>
                    <MenuContent>
                      <MenuItem onSelect={() => setEditing(m)}>Edit</MenuItem>
                      <MenuItem destructive onSelect={() => setDeleting(m)}>
                        Delete
                      </MenuItem>
                    </MenuContent>
                  </Menu>
                </li>
              ))}
            </ul>
          )}
        </QueryRegion>
      </CardContent>
      <MedicationDialog
        open={adding || editing !== null}
        onOpenChange={(open) => {
          if (!open) {
            setAdding(false);
            setEditing(null);
          }
        }}
        medication={editing}
      />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={`Delete ${deleting?.name ?? "this medicine"}?`}
        description="Its dose history is deleted too. To keep it, edit the medicine and turn reminders off."
        confirmLabel="Delete medicine"
        onConfirm={() => deleting && void remove(deleting)}
      />
    </Card>
  );
}
