"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, Plus, Trash2 } from "lucide-react";
import { QueryRegion } from "@/components/layout/RegionBoundary";
import { StatusChip } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog";
import { ListRow } from "@/components/ui/list-row";
import { Notice } from "@/components/ui/notice";
import { notify } from "@/components/ui/toast";
import { RelatedPanel } from "@/features/links/RelatedPanel";
import { formatDay, formatRelativeDay, todayIst } from "@/lib/dates";
import { ApiError, apiFetch } from "@/lib/query";
import { PromisesCard } from "./PromisesCard";
import { KeyDateFormDialog, LogContactDialog, PersonFormDialog } from "./RelationsDialogs";
import { lastContactText } from "./RelationsPage";
import {
  usePeople,
  usePerson,
  useRefreshRelations,
  type KeyDate,
  type PersonDetail as PersonDetailData,
} from "./use-relations";

type Confirm =
  { kind: "person" } | { kind: "keyDate"; item: KeyDate } | { kind: "contact"; id: string };

/** Person detail (DESIGN §14.8) as a page of its own: key dates, notes and contact history. */
export function PersonDetail({ id }: { id: string }) {
  const router = useRouter();
  const person = usePerson(id);
  return (
    <div className="mx-auto max-w-[720px] space-y-6">
      <Link
        href="/relations"
        className="inline-flex items-center gap-1 text-small text-ink-muted hover:text-ink"
      >
        <ChevronLeft aria-hidden="true" className="size-4" />
        Relations
      </Link>
      <QueryRegion query={person} loadingLabel="Loading person">
        {(data) => <PersonView person={data} onDeleted={() => router.push("/relations")} />}
      </QueryRegion>
    </div>
  );
}

/** The same detail beside the people list (DESIGN §8.30), where the pane shows the name. */
export function PersonPane({ id, onDeleted }: { id: string; onDeleted: () => void }) {
  const person = usePerson(id);
  return (
    <QueryRegion query={person} loadingLabel="Loading person">
      {(data) => (
        <div className="space-y-6">
          <PersonView person={data} onDeleted={onDeleted} inPane />
        </div>
      )}
    </QueryRegion>
  );
}

function PersonView({
  person,
  onDeleted,
  inPane = false,
}: {
  person: PersonDetailData;
  onDeleted: () => void;
  inPane?: boolean;
}) {
  const refresh = useRefreshRelations();
  const people = usePeople(false);
  const [editing, setEditing] = React.useState(false);
  const [logging, setLogging] = React.useState(false);
  const [dateDialog, setDateDialog] = React.useState<{ keyDate: KeyDate | null } | null>(null);
  const [confirm, setConfirm] = React.useState<Confirm | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const today = todayIst();
  const archived = person.archivedAt !== null;

  async function run(action: () => Promise<unknown>, message: string, after?: () => void) {
    setBusy(true);
    setError(null);
    try {
      await action();
      notify(message);
      after?.();
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't save. Try again.");
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  }

  const details = [person.relationship, person.city].filter(Boolean).join(" · ");
  const section = inPane ? "h3" : "h2";

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          {inPane ? null : (
            <h1 className="animate-rise text-page font-semibold desktop:text-hero">
              {person.name}
            </h1>
          )}
          <p className="mt-1 flex flex-wrap items-center gap-2 text-body text-ink-muted">
            {details ? <span>{details}</span> : null}
            <span>{lastContactText(person.lastContactOn, today)}</span>
            {person.contactEveryDays ? (
              <span>Aim: every {person.contactEveryDays} days</span>
            ) : null}
            {person.dueToReachOut ? (
              <StatusChip tone="attention">Due to reach out</StatusChip>
            ) : null}
            {archived ? <StatusChip>Archived</StatusChip> : null}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {archived ? null : <Button onClick={() => setLogging(true)}>Log contact</Button>}
          <Button variant="secondary" onClick={() => setEditing(true)}>
            Edit
          </Button>
          <Button
            variant="ghost"
            loading={busy && confirm === null}
            onClick={() =>
              void run(
                () =>
                  apiFetch(`/api/people/${person.id}`, {
                    method: "PATCH",
                    body: { archived: !archived },
                  }),
                archived ? "Moved back to people" : "Archived",
              )
            }
          >
            {archived ? "Unarchive" : "Archive"}
          </Button>
          {inPane ? null : (
            <Button variant="destructive-ghost" onClick={() => setConfirm({ kind: "person" })}>
              Delete
            </Button>
          )}
        </div>
      </div>

      {error ? <Notice tone="danger">{error}</Notice> : null}

      <PromisesCard key={person.id} person={person} heading={section} />

      <Card as="section" aria-labelledby="person-dates">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle as={section} id="person-dates">
            Key dates
          </CardTitle>
          <Button variant="ghost" size="sm" onClick={() => setDateDialog({ keyDate: null })}>
            <Plus aria-hidden="true" />
            Add key date
          </Button>
        </CardHeader>
        <CardContent>
          {person.keyDates.length === 0 ? (
            <p className="text-body text-ink-muted">No key dates yet.</p>
          ) : (
            <ul aria-label="Key dates">
              {person.keyDates.map((k) => (
                <ListRow
                  key={k.id}
                  title={k.title}
                  secondary={
                    <>
                      <span>
                        {k.nextOccurrence
                          ? formatDay(k.nextOccurrence, { weekday: true, today })
                          : `${formatDay(k.date, { today })} (passed)`}
                      </span>
                      <span>{k.repeatsYearly ? "Every year" : "Once"}</span>
                    </>
                  }
                  meta={
                    k.nextOccurrence ? (
                      <StatusChip>{formatRelativeDay(k.nextOccurrence, today)}</StatusChip>
                    ) : undefined
                  }
                  actions={
                    <>
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Edit ${k.title}`}
                        onClick={() => setDateDialog({ keyDate: k })}
                      >
                        Edit
                      </Button>
                      <Button
                        variant="destructive-ghost"
                        size="sm"
                        aria-label={`Delete ${k.title}`}
                        onClick={() => setConfirm({ kind: "keyDate", item: k })}
                      >
                        Delete
                      </Button>
                    </>
                  }
                />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card as="section" aria-labelledby="person-notes">
        <CardHeader>
          <CardTitle as={section} id="person-notes">
            Notes
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="whitespace-pre-wrap text-body text-ink">
            {person.notes ?? <span className="text-ink-muted">No notes.</span>}
          </p>
        </CardContent>
      </Card>

      <Card as="section" aria-labelledby="person-contacts">
        <CardHeader>
          <CardTitle as={section} id="person-contacts">
            Contact history
          </CardTitle>
        </CardHeader>
        <CardContent>
          {person.contacts.length === 0 ? (
            <p className="text-body text-ink-muted">Nothing logged yet.</p>
          ) : (
            <ul aria-label="Contact history">
              {person.contacts.map((c) => (
                <ListRow
                  key={c.id}
                  title={formatDay(c.contactedOn, { weekday: true, today })}
                  secondary={c.note ? <span>{c.note}</span> : undefined}
                  actions={
                    <Button
                      variant="destructive-ghost"
                      size="sm"
                      aria-label={`Delete the entry for ${formatDay(c.contactedOn, { today })}`}
                      onClick={() => setConfirm({ kind: "contact", id: c.id })}
                    >
                      Delete
                    </Button>
                  }
                />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <RelatedPanel type="person" id={person.id} heading={section} hideDerived="task" />

      {inPane ? (
        <div className="border-t border-line pt-4">
          <Button variant="destructive-ghost" onClick={() => setConfirm({ kind: "person" })}>
            <Trash2 aria-hidden="true" />
            Delete person
          </Button>
        </div>
      ) : null}

      <PersonFormDialog open={editing} onOpenChange={setEditing} person={person} />
      <LogContactDialog
        person={logging ? person : null}
        onOpenChange={(open) => !open && setLogging(false)}
      />
      <KeyDateFormDialog
        open={dateDialog !== null}
        onOpenChange={(open) => !open && setDateDialog(null)}
        keyDate={dateDialog?.keyDate ?? null}
        personId={person.id}
        people={people.data ?? [person]}
      />
      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(open) => !open && setConfirm(null)}
        title={
          confirm?.kind === "person"
            ? `Delete ${person.name}?`
            : confirm?.kind === "keyDate"
              ? `Delete '${confirm.item.title}'?`
              : "Delete this contact entry?"
        }
        description={
          confirm?.kind === "person"
            ? "Their contact history is deleted too. Their key dates and tasks stay, without a person. This can't be undone."
            : "This can't be undone."
        }
        confirmLabel="Delete"
        loading={busy}
        onConfirm={() => {
          if (!confirm) return;
          if (confirm.kind === "person") {
            void run(
              () => apiFetch(`/api/people/${person.id}`, { method: "DELETE" }),
              `Deleted ${person.name}`,
              onDeleted,
            );
          } else if (confirm.kind === "keyDate") {
            void run(
              () => apiFetch(`/api/key-dates/${confirm.item.id}`, { method: "DELETE" }),
              "Key date deleted",
            );
          } else {
            void run(
              () => apiFetch(`/api/contacts/${confirm.id}`, { method: "DELETE" }),
              "Entry deleted",
            );
          }
        }}
      />
    </>
  );
}
