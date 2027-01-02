"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { ClashNotices, sayDay, sayOnOff, wordsFor } from "@/components/ui/clash-notice";
import { Dialog } from "@/components/ui/dialog";
import { Field, Switch } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { useDialogSave } from "@/components/ui/use-dialog-save";
import { loadFromList, useEditForm } from "@/components/ui/use-synced-form";
import { useRefreshTasks } from "@/features/tasks/use-tasks";
import { formatRelativeDay, todayIst } from "@/lib/dates";
import { ApiError, apiFetch } from "@/lib/query";
import { promiseDay } from "@/lib/relations";
import { isOverdue } from "@/lib/tasks";
import {
  LEAD_DAY_OPTIONS,
  usePerson,
  useRefreshRelations,
  type KeyDate,
  type Person,
} from "./use-relations";

/** Runs `onOpen` during render when `open` turns true (no effect, no extra render pass). */
function useOnOpen(open: boolean, onOpen: () => void) {
  const [wasOpen, setWasOpen] = React.useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) onOpen();
  }
}

// Person

interface PersonForm {
  name: string;
  relationship: string;
  city: string;
  contactEveryDays: string;
  notes: string;
}

function personForm(p?: Person | null): PersonForm {
  return {
    name: p?.name ?? "",
    relationship: p?.relationship ?? "",
    city: p?.city ?? "",
    contactEveryDays: p?.contactEveryDays ? String(p.contactEveryDays) : "",
    notes: p?.notes ?? "",
  };
}

const personBody = (form: PersonForm) => ({
  name: form.name,
  relationship: form.relationship,
  city: form.city,
  notes: form.notes,
  contactEveryDays: form.contactEveryDays.trim() ? Number(form.contactEveryDays) : null,
});

const PERSON_WORDS = wordsFor<PersonForm>({
  name: "Name",
  relationship: "Relationship",
  city: "City",
  contactEveryDays: ["Be in touch every (days)", (days) => days],
  notes: "Notes",
});

export function PersonFormDialog({
  open,
  onOpenChange,
  person,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  person?: Person | null;
}) {
  const edit = useEditForm(open, person, personForm);
  const { form, patch: set, dirty } = edit;
  const refresh = useRefreshRelations();
  const onClose = () => onOpenChange(false);
  const { fields, saving, save } = useDialogSave({ open, onClose, refresh });

  function submit() {
    const name = form.name.trim();
    void save(
      (limit, keyFor) =>
        person
          ? edit.save({
              url: `/api/people/${person.id}`,
              toBody: personBody,
              load: () => apiFetch<Person>(`/api/people/${person.id}`),
              limit,
            })
          : apiFetch("/api/people", {
              method: "POST",
              body: personBody(form),
              idempotencyKey: keyFor(personBody(form)),
              signal: limit,
            }),
      { name, message: person ? "Saved" : `Added ${name}` },
    );
  }

  return (
    <Dialog
      open={open}
      busy={saving}
      onOpenChange={onOpenChange}
      title={person ? "Edit person" : "Add person"}
      dirty={dirty}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button loading={saving} onClick={submit}>
            {person ? "Save" : "Add person"}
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
        <ClashNotices edit={edit} describe={PERSON_WORDS} />
        <Field label="Name" error={fields.name}>
          {(p) => (
            <Input
              {...p}
              value={form.name}
              maxLength={200}
              onChange={(e) => set({ name: e.target.value })}
            />
          )}
        </Field>
        <Field
          label="Relationship"
          optional
          hint="For example Wife, Sister, Friend."
          error={fields.relationship}
        >
          {(p) => (
            <Input
              {...p}
              value={form.relationship}
              maxLength={200}
              onChange={(e) => set({ relationship: e.target.value })}
            />
          )}
        </Field>
        <Field label="City" optional error={fields.city}>
          {(p) => (
            <Input
              {...p}
              value={form.city}
              maxLength={200}
              onChange={(e) => set({ city: e.target.value })}
            />
          )}
        </Field>
        <Field
          label="Be in touch every (days)"
          optional
          hint="PLOS reminds you when it's been longer."
          error={fields.contactEveryDays}
        >
          {(p) => (
            <Input
              {...p}
              type="number"
              inputMode="numeric"
              min={1}
              max={365}
              value={form.contactEveryDays}
              onChange={(e) => set({ contactEveryDays: e.target.value })}
            />
          )}
        </Field>
        <Field label="Notes" optional error={fields.notes}>
          {(p) => (
            <Textarea
              {...p}
              value={form.notes}
              maxLength={10_000}
              onChange={(e) => set({ notes: e.target.value })}
            />
          )}
        </Field>
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </Dialog>
  );
}

// Key date

interface KeyDateForm {
  title: string;
  date: string;
  repeatsYearly: boolean;
  personId: string;
  leadDays: number[];
}

function keyDateForm(k?: KeyDate | null, personId?: string | null): KeyDateForm {
  return {
    title: k?.title ?? "",
    date: k?.date ?? "",
    repeatsYearly: k?.repeatsYearly ?? true,
    personId: k?.personId ?? personId ?? "",
    leadDays: k?.leadDays ?? [14, 7, 1],
  };
}

const keyDateBody = (form: KeyDateForm) => ({
  title: form.title,
  date: form.date,
  repeatsYearly: form.repeatsYearly,
  personId: form.personId || null,
  leadDays: [...form.leadDays].sort((a, b) => b - a),
});

export function KeyDateFormDialog({
  open,
  onOpenChange,
  keyDate,
  personId,
  people,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  keyDate?: KeyDate | null;
  /** Pre-selected person when adding from a person's page. */
  personId?: string | null;
  people: Pick<Person, "id" | "name">[];
}) {
  const edit = useEditForm(open, keyDate, (k: KeyDate | null) => keyDateForm(k, personId));
  const { form, patch: set, dirty } = edit;
  const refresh = useRefreshRelations();
  const onClose = () => onOpenChange(false);
  const { fields, saving, save } = useDialogSave({ open, onClose, refresh });

  function submit() {
    void save(
      (limit, keyFor) =>
        keyDate
          ? edit.save({
              url: `/api/key-dates/${keyDate.id}`,
              toBody: keyDateBody,
              load: () => loadFromList<KeyDate>("/api/key-dates", keyDate.id),
              limit,
            })
          : apiFetch("/api/key-dates", {
              method: "POST",
              body: keyDateBody(form),
              idempotencyKey: keyFor(keyDateBody(form)),
              signal: limit,
            }),
      { name: form.title.trim(), message: keyDate ? "Saved" : "Key date added" },
    );
  }

  return (
    <Dialog
      open={open}
      busy={saving}
      onOpenChange={onOpenChange}
      title={keyDate ? "Edit key date" : "Add key date"}
      dirty={dirty}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button loading={saving} onClick={submit}>
            {keyDate ? "Save" : "Add key date"}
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
        <ClashNotices
          edit={edit}
          describe={wordsFor<KeyDateForm>({
            title: "Title",
            date: ["Date", sayDay],
            repeatsYearly: ["Repeats every year", sayOnOff],
            personId: ["Person", (id) => (id ? people.find((p) => p.id === id)?.name : "")],
            leadDays: ["Remind me (days before)", (days) => days.join(", ")],
          })}
        />
        <Field label="Title" hint="For example Asha's birthday." error={fields.title}>
          {(p) => (
            <Input
              {...p}
              value={form.title}
              maxLength={200}
              onChange={(e) => set({ title: e.target.value })}
            />
          )}
        </Field>
        <Field label="Date" error={fields.date}>
          {(p) => (
            <Input
              {...p}
              type="date"
              value={form.date}
              onChange={(e) => set({ date: e.target.value })}
            />
          )}
        </Field>
        <Switch
          label="Repeats every year"
          description="Birthdays and anniversaries. 29 Feb falls on 28 Feb in other years."
          checked={form.repeatsYearly}
          onChange={(repeatsYearly) => set({ repeatsYearly })}
        />
        <Field label="Person" optional error={fields.personId}>
          {(p) => (
            <Select
              {...p}
              value={form.personId}
              onChange={(e) => set({ personId: e.target.value })}
            >
              <option value="">Nobody in particular</option>
              {people.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <fieldset className="space-y-2">
          <legend className="text-small font-semibold text-ink">Remind me (days before)</legend>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {LEAD_DAY_OPTIONS.map((days) => (
              <label key={days} className="inline-flex min-h-11 items-center gap-2 text-body">
                <input
                  type="checkbox"
                  className="size-4 accent-accent"
                  checked={form.leadDays.includes(days)}
                  onChange={(e) =>
                    set({
                      leadDays: e.target.checked
                        ? [...form.leadDays, days]
                        : form.leadDays.filter((d) => d !== days),
                    })
                  }
                />
                {days === 1 ? "1 day" : `${days} days`}
              </label>
            ))}
          </div>
          {fields.leadDays ? (
            <p className="text-small text-danger" role="alert">
              {fields.leadDays}
            </p>
          ) : null}
        </fieldset>
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </Dialog>
  );
}

// Contact

/** Logs being in touch, and offers the promises to tick at the same time (FR-REL-04, FR-REL-06). */
export function LogContactDialog({
  person,
  onOpenChange,
}: {
  person: Pick<Person, "id" | "name"> | null;
  onOpenChange: (open: boolean) => void;
}) {
  const today = todayIst();
  const [contactedOn, setContactedOn] = React.useState(today);
  const [note, setNote] = React.useState("");
  const [chosen, setChosen] = React.useState<ReadonlySet<string>>(new Set());
  /** The person whose contact is saved already, when ticking a promise then failed. */
  const [loggedFor, setLoggedFor] = React.useState<string | null>(null);
  const refreshRelations = useRefreshRelations();
  const refreshTasks = useRefreshTasks();
  const refresh = () => Promise.all([refreshRelations(), refreshTasks()]);
  const open = person !== null;
  const onClose = () => onOpenChange(false);
  const { fields, saving, save } = useDialogSave({ open, onClose, refresh });
  const detail = usePerson(person?.id ?? null);
  const toTick = (detail.data?.promises.open ?? []).filter((p) => chosen.has(p.id));
  const logged = open && loggedFor === person.id;
  useOnOpen(open, () => {
    setContactedOn(todayIst());
    setNote("");
    setChosen(new Set());
    setLoggedFor(null);
  });

  function submit() {
    if (!person) return;
    void save(
      async (limit, keyFor) => {
        if (!logged) {
          await apiFetch(`/api/people/${person.id}/contacts`, {
            method: "POST",
            body: { contactedOn, note },
            idempotencyKey: keyFor({ contactedOn, note }),
            signal: limit,
          });
        }
        const results = await Promise.allSettled(
          toTick.map((p) =>
            apiFetch(`/api/tasks/${p.id}/complete`, { method: "POST", signal: limit }),
          ),
        );
        const failed = toTick.filter((_, i) => results[i]?.status === "rejected");
        if (failed.length > 0) {
          setLoggedFor(person.id);
          const what = failed.length === 1 ? `'${failed[0]!.title}'` : `${failed.length} promises`;
          throw new ApiError(
            0,
            "NOT_TICKED",
            `The contact is logged, but ${what} couldn't be ticked off. Try again, or close.`,
          );
        }
        return true;
      },
      { name: person.name, message: `Logged contact with ${person.name}` },
    );
  }

  return (
    <Dialog
      open={open}
      busy={saving}
      onOpenChange={onOpenChange}
      title={person ? `Log contact with ${person.name}` : "Log contact"}
      dirty={!logged && (note.trim() !== "" || chosen.size > 0)}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            {logged ? "Close" : "Cancel"}
          </Button>
          <Button loading={saving} onClick={submit}>
            {logged ? "Try again" : "Log contact"}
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
        <Field label="When" error={fields.contactedOn}>
          {(p) => (
            <Input
              {...p}
              type="date"
              max={today}
              disabled={logged}
              value={contactedOn}
              onChange={(e) => setContactedOn(e.target.value)}
            />
          )}
        </Field>
        <Field label="Note" optional hint="For example Called about the trip." error={fields.note}>
          {(p) => (
            <Input
              {...p}
              disabled={logged}
              value={note}
              maxLength={500}
              onChange={(e) => setNote(e.target.value)}
            />
          )}
        </Field>
        <PromiseChoices detail={detail} today={today} chosen={chosen} onChange={setChosen} />
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </Dialog>
  );
}

/** The open promises as ticks, none chosen to begin with. Nothing at all when there are none. */
function PromiseChoices({
  detail,
  today,
  chosen,
  onChange,
}: {
  detail: ReturnType<typeof usePerson>;
  today: string;
  chosen: ReadonlySet<string>;
  onChange: (chosen: ReadonlySet<string>) => void;
}) {
  if (!detail.data) {
    return (
      <p role="status" className="text-small text-ink-muted">
        {detail.isError
          ? "Couldn't load their promises. You can still log the contact."
          : "Loading promises…"}
      </p>
    );
  }
  const { open } = detail.data.promises;
  if (open.length === 0) return null;
  return (
    <fieldset>
      <legend className="text-small font-semibold text-ink">
        Did you keep a promise? <span className="font-normal text-ink-muted">(optional)</span>
      </legend>
      <p className="text-small text-ink-muted">Ticked ones are marked done.</p>
      {open.map((promise) => {
        const day = promiseDay(promise, today);
        const overdue = isOverdue(promise.dueDate, false, today);
        return (
          <label key={promise.id} className="flex min-h-11 items-center gap-3 py-1 text-body">
            <input
              type="checkbox"
              className="size-4 shrink-0 accent-accent"
              checked={chosen.has(promise.id)}
              onChange={(e) => {
                const next = new Set(chosen);
                if (e.target.checked) next.add(promise.id);
                else next.delete(promise.id);
                onChange(next);
              }}
            />
            <span className="min-w-0 break-words">
              {promise.title}
              {day ? (
                <span
                  className={
                    overdue
                      ? "block text-small font-semibold text-attention"
                      : "block text-small text-ink-muted"
                  }
                >
                  {overdue ? "Overdue · " : ""}
                  {formatRelativeDay(day, today)}
                </span>
              ) : null}
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}
