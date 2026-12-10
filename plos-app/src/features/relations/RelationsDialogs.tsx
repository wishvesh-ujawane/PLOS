"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Switch } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { notify } from "@/components/ui/toast";
import { todayIst } from "@/lib/dates";
import { ApiError, apiFetch, newIdempotencyKey } from "@/lib/query";
import { LEAD_DAY_OPTIONS, useRefreshRelations, type KeyDate, type Person } from "./use-relations";

type Fields = Record<string, string>;

function fieldsFrom(err: unknown): Fields {
  if (err instanceof ApiError) return err.fields ?? { _root: err.message };
  return { _root: "Couldn't save. Check your connection and try again." };
}

/** Shared submit flow: one idempotency key per dialog opening, field errors kept inline. */
function useSave(onDone: () => void) {
  const refresh = useRefreshRelations();
  const [fields, setFields] = React.useState<Fields>({});
  const [saving, setSaving] = React.useState(false);
  const [key, setKey] = React.useState(newIdempotencyKey);
  const reset = () => {
    setFields({});
    setKey(newIdempotencyKey());
  };
  async function save(request: (idempotencyKey: string) => Promise<unknown>, message: string) {
    setSaving(true);
    setFields({});
    try {
      await request(key);
      await refresh();
      notify(message);
      onDone();
    } catch (err) {
      setFields(fieldsFrom(err));
    } finally {
      setSaving(false);
    }
  }
  return { fields, saving, save, reset };
}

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

export function PersonFormDialog({
  open,
  onOpenChange,
  person,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  person?: Person | null;
}) {
  const [form, setForm] = React.useState(() => personForm(person));
  const { fields, saving, save, reset } = useSave(() => onOpenChange(false));
  useOnOpen(open, () => {
    setForm(personForm(person));
    reset();
  });
  const set = (patch: Partial<PersonForm>) => setForm((f) => ({ ...f, ...patch }));
  const dirty = JSON.stringify(form) !== JSON.stringify(personForm(person));

  function submit() {
    const every = form.contactEveryDays.trim();
    const body = {
      name: form.name,
      relationship: form.relationship,
      city: form.city,
      notes: form.notes,
      contactEveryDays: every ? Number(every) : null,
    };
    void save(
      (idempotencyKey) =>
        person
          ? apiFetch(`/api/people/${person.id}`, { method: "PATCH", body })
          : apiFetch("/api/people", { method: "POST", body, idempotencyKey }),
      person ? "Saved" : `Added ${form.name.trim()}`,
    );
  }

  return (
    <Dialog
      open={open}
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
  const [form, setForm] = React.useState(() => keyDateForm(keyDate, personId));
  const { fields, saving, save, reset } = useSave(() => onOpenChange(false));
  useOnOpen(open, () => {
    setForm(keyDateForm(keyDate, personId));
    reset();
  });
  const set = (patch: Partial<KeyDateForm>) => setForm((f) => ({ ...f, ...patch }));
  const dirty = JSON.stringify(form) !== JSON.stringify(keyDateForm(keyDate, personId));

  function submit() {
    const body = {
      title: form.title,
      date: form.date,
      repeatsYearly: form.repeatsYearly,
      personId: form.personId || null,
      leadDays: [...form.leadDays].sort((a, b) => b - a),
    };
    void save(
      (idempotencyKey) =>
        keyDate
          ? apiFetch(`/api/key-dates/${keyDate.id}`, { method: "PATCH", body })
          : apiFetch("/api/key-dates", { method: "POST", body, idempotencyKey }),
      keyDate ? "Saved" : "Key date added",
    );
  }

  return (
    <Dialog
      open={open}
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
  const { fields, saving, save, reset } = useSave(() => onOpenChange(false));
  const open = person !== null;
  useOnOpen(open, () => {
    setContactedOn(todayIst());
    setNote("");
    reset();
  });

  function submit() {
    if (!person) return;
    void save(
      (idempotencyKey) =>
        apiFetch(`/api/people/${person.id}/contacts`, {
          method: "POST",
          body: { contactedOn, note },
          idempotencyKey,
        }),
      `Logged contact with ${person.name}`,
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={person ? `Log contact with ${person.name}` : "Log contact"}
      dirty={note.trim() !== ""}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button loading={saving} onClick={submit}>
            Log contact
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
              value={contactedOn}
              onChange={(e) => setContactedOn(e.target.value)}
            />
          )}
        </Field>
        <Field label="Note" optional hint="For example Called about the trip." error={fields.note}>
          {(p) => (
            <Input {...p} value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
          )}
        </Field>
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </Dialog>
  );
}
