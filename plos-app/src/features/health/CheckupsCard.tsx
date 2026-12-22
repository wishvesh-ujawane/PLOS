"use client";

import * as React from "react";
import { MoreHorizontal, Plus } from "lucide-react";
import { QueryRegion } from "@/components/layout/RegionBoundary";
import { StatusChip } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ClashNotices, sayDay, wordsFor } from "@/components/ui/clash-notice";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { Notice } from "@/components/ui/notice";
import { notify } from "@/components/ui/toast";
import { useDialogSave } from "@/components/ui/use-dialog-save";
import { loadFromList, useEditForm } from "@/components/ui/use-synced-form";
import { formatDay, relativeDayInText, todayIst } from "@/lib/dates";
import { daysUntil } from "@/lib/health";
import { ApiError, apiFetch } from "@/lib/query";
import { useCheckups, useRefreshHealth, type Checkup } from "./use-health";

/** Reminders 14 and 3 days before (FR-HLT-04); the chip turns `attention` within 14 days. */
const SOON_DAYS = 14;

function message(err: unknown): string {
  return err instanceof ApiError
    ? err.message
    : "Couldn't save. Check your connection and try again.";
}

interface CheckupForm {
  type: string;
  intervalMonths: string;
  lastDoneOn: string;
}

const checkupForm = (c?: Checkup | null): CheckupForm => ({
  type: c?.type ?? "",
  intervalMonths: c ? String(c.intervalMonths ?? "") : "12",
  lastDoneOn: c?.lastDoneOn ?? "",
});

const checkupBody = (form: CheckupForm) => ({
  type: form.type,
  intervalMonths: form.intervalMonths ? Number(form.intervalMonths) : null,
  lastDoneOn: form.lastDoneOn || null,
});

const CHECKUP_WORDS = wordsFor<CheckupForm>({
  type: "Checkup",
  intervalMonths: "Repeats every (months)",
  lastDoneOn: ["Last done", sayDay],
});

function CheckupDialog({
  open,
  onOpenChange,
  checkup,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  checkup: Checkup | null;
}) {
  const refresh = useRefreshHealth();
  const edit = useEditForm(open, checkup, checkupForm);
  const { form, patch: set, dirty } = edit;
  const onClose = () => onOpenChange(false);
  const { fields, saving, save } = useDialogSave({ open, onClose, refresh });

  function submit() {
    const name = form.type.trim();
    void save(
      (limit, keyFor) =>
        checkup
          ? edit.save({
              url: `/api/checkups/${checkup.id}`,
              toBody: checkupBody,
              load: () => loadFromList<Checkup>("/api/checkups", checkup.id),
              limit,
            })
          : apiFetch("/api/checkups", {
              method: "POST",
              body: checkupBody(form),
              idempotencyKey: keyFor(checkupBody(form)),
              signal: limit,
            }),
      { name, message: checkup ? "Saved" : `Added ${name}` },
    );
  }

  return (
    <Dialog
      open={open}
      busy={saving}
      onOpenChange={onOpenChange}
      title={checkup ? "Edit checkup" : "Add a checkup"}
      dirty={dirty}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button loading={saving} onClick={submit}>
            {checkup ? "Save" : "Add checkup"}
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
        <ClashNotices edit={edit} describe={CHECKUP_WORDS} />
        <Field label="Checkup" hint="For example: Blood work, Dental, Eye" error={fields.type}>
          {(p) => (
            <Input
              {...p}
              value={form.type}
              maxLength={80}
              onChange={(e) => set({ type: e.target.value })}
            />
          )}
        </Field>
        <div className="grid gap-4 tablet:grid-cols-2">
          <Field label="Repeats every (months)" optional error={fields.intervalMonths}>
            {(p) => (
              <Input
                {...p}
                type="number"
                inputMode="numeric"
                min={1}
                max={120}
                value={form.intervalMonths}
                onChange={(e) => set({ intervalMonths: e.target.value })}
              />
            )}
          </Field>
          <Field label="Last done" optional error={fields.lastDoneOn}>
            {(p) => (
              <Input
                {...p}
                type="date"
                value={form.lastDoneOn}
                onChange={(e) => set({ lastDoneOn: e.target.value })}
              />
            )}
          </Field>
        </div>
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}

/** Checkups (DESIGN §14.7, FR-HLT-04): next due dates, soonest first, with Mark done. */
export function CheckupsCard() {
  const today = todayIst();
  const checkups = useCheckups();
  const refresh = useRefreshHealth();
  const [adding, setAdding] = React.useState(false);
  const [editing, setEditing] = React.useState<Checkup | null>(null);
  const [deleting, setDeleting] = React.useState<Checkup | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [marking, setMarking] = React.useState<string | null>(null);

  async function run(action: () => Promise<unknown>, done: string, id?: string) {
    setError(null);
    if (id) setMarking(id);
    try {
      await action();
      await refresh();
      notify(done);
    } catch (err) {
      setError(message(err));
    } finally {
      if (id) setMarking(null);
    }
  }

  return (
    <Card as="section" aria-labelledby="checkups-heading">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle as="h2" id="checkups-heading">
          Checkups
        </CardTitle>
        <Button variant="secondary" size="sm" onClick={() => setAdding(true)}>
          <Plus aria-hidden="true" />
          Add
        </Button>
      </CardHeader>
      <CardContent className="space-y-3">
        {error ? <Notice tone="danger">{error}</Notice> : null}
        <QueryRegion
          query={checkups}
          loadingLabel="Loading checkups"
          isEmpty={(list) => list.length === 0}
          empty={
            <p className="text-body text-ink-muted">
              Add regular checkups to get a reminder before they&apos;re due.
            </p>
          }
        >
          {(list) => (
            <ul aria-label="Checkups">
              {list.map((c) => {
                const days = c.nextDueOn ? daysUntil(c.nextDueOn, today) : null;
                return (
                  <li
                    key={c.id}
                    className="flex flex-wrap items-center justify-between gap-2 border-t border-line py-2 first:border-t-0"
                  >
                    <div>
                      <p className="text-body font-semibold">{c.type}</p>
                      <p className="text-small text-ink-muted">
                        {c.lastDoneOn
                          ? `Last done ${formatDay(c.lastDoneOn, { today })}`
                          : "Not done yet"}
                        {c.intervalMonths ? ` · every ${c.intervalMonths} months` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {c.nextDueOn && days !== null ? (
                        <StatusChip
                          tone={days < 0 ? "danger" : days <= SOON_DAYS ? "attention" : "neutral"}
                        >
                          {days < 0 ? "Overdue" : "Due"} {relativeDayInText(c.nextDueOn, today)}
                        </StatusChip>
                      ) : null}
                      <Button
                        variant="secondary"
                        size="sm"
                        aria-label={`Mark ${c.type} done today`}
                        loading={marking === c.id}
                        onClick={() =>
                          void run(
                            () =>
                              apiFetch(`/api/checkups/${c.id}/done`, {
                                method: "POST",
                                body: { doneOn: today },
                              }),
                            `${c.type} marked done`,
                            c.id,
                          )
                        }
                      >
                        Done today
                      </Button>
                      <Menu>
                        <MenuTrigger asChild>
                          <Button variant="ghost" size="icon" aria-label={`More for ${c.type}`}>
                            <MoreHorizontal aria-hidden="true" />
                          </Button>
                        </MenuTrigger>
                        <MenuContent>
                          <MenuItem onSelect={() => setEditing(c)}>Edit</MenuItem>
                          <MenuItem destructive onSelect={() => setDeleting(c)}>
                            Delete
                          </MenuItem>
                        </MenuContent>
                      </Menu>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </QueryRegion>
      </CardContent>
      <CheckupDialog
        open={adding || editing !== null}
        onOpenChange={(open) => {
          if (!open) {
            setAdding(false);
            setEditing(null);
          }
        }}
        checkup={editing}
      />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={`Delete ${deleting?.type ?? "this checkup"}?`}
        confirmLabel="Delete checkup"
        onConfirm={() => {
          const c = deleting;
          if (!c) return;
          setDeleting(null);
          void run(
            () => apiFetch(`/api/checkups/${c.id}`, { method: "DELETE" }),
            `Deleted ${c.type}`,
          );
        }}
      />
    </Card>
  );
}
