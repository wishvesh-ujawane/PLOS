"use client";

import * as React from "react";
import { Plus } from "lucide-react";
import { QueryRegion } from "@/components/layout/RegionBoundary";
import { SplitRow, SplitView } from "@/components/layout/SplitView";
import { useSplitSelection } from "@/components/layout/use-split-selection";
import { StatusChip } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ListRow } from "@/components/ui/list-row";
import { EmptyState } from "@/components/ui/states";
import { formatDay, formatRelativeDay, relativeDayInText, todayIst } from "@/lib/dates";
import { openPromisesText } from "@/lib/relations";
import { KeyDateFormDialog, LogContactDialog, PersonFormDialog } from "./RelationsDialogs";
import { PersonPane } from "./PersonDetail";
import { usePeople, usePerson, useUpcomingKeyDates, type Person } from "./use-relations";

export function lastContactText(lastContactOn: string | null, today = todayIst()): string {
  return lastContactOn
    ? `Last contact ${relativeDayInText(lastContactOn, today)}`
    : "No contact logged";
}

/**
 * Relations (DESIGN §14.8, PRD §7.12): upcoming key dates (next 30 days), then
 * people with their last contact, a "Due to reach out" chip and Log contact. From 700 px a
 * person opens beside the list (§8.30); on a phone they have their own page.
 */
export function RelationsPage() {
  const selection = useSplitSelection();
  const { wide } = selection;
  const openId = selection.id;
  const openPerson = usePerson(openId);
  const [archived, setArchived] = React.useState(false);
  const people = usePeople(archived);
  const activePeople = usePeople(false);
  const upcoming = useUpcomingKeyDates(30);
  const [addingPerson, setAddingPerson] = React.useState(false);
  const [addingDate, setAddingDate] = React.useState(false);
  const [logging, setLogging] = React.useState<Person | null>(null);
  const today = todayIst();
  const names = new Map((activePeople.data ?? []).map((p) => [p.id, p.name]));

  const page = (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="min-w-0 animate-rise space-y-2">
            <p className="text-eyebrow font-semibold uppercase tracking-[0.14em] text-accent">
              Life
            </p>
            <h1 className="text-page font-semibold desktop:text-hero">Relations</h1>
            <p className="text-body text-ink-muted tablet:hidden">
              The people who matter, and when to reach out.
            </p>
          </div>
          <p className="mt-1 text-body text-ink-muted">
            The people who matter, their key dates and when you were last in touch.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setAddingDate(true)}>
            <Plus aria-hidden="true" />
            Key date
          </Button>
          <Button onClick={() => setAddingPerson(true)}>
            <Plus aria-hidden="true" />
            Person
          </Button>
        </div>
      </div>

      <Card as="section" aria-labelledby="upcoming-dates">
        <CardHeader>
          <CardTitle as="h2" id="upcoming-dates">
            Coming up
          </CardTitle>
        </CardHeader>
        <CardContent>
          <QueryRegion
            query={upcoming}
            loadingLabel="Loading key dates"
            isEmpty={(list) => list.length === 0}
            empty={<p className="text-body text-ink-muted">No key dates in the next 30 days.</p>}
          >
            {(list) => (
              <ul aria-label="Upcoming key dates">
                {list.map((u) => (
                  <ListRow
                    key={u.keyDate.id}
                    title={u.keyDate.title}
                    href={
                      !u.keyDate.personId
                        ? undefined
                        : wide
                          ? `/relations?item=${u.keyDate.personId}`
                          : `/relations/${u.keyDate.personId}`
                    }
                    secondary={
                      <>
                        <span>{formatDay(u.nextOccurrence, { weekday: true, today })}</span>
                        {u.keyDate.personId && names.get(u.keyDate.personId) ? (
                          <span>{names.get(u.keyDate.personId)}</span>
                        ) : null}
                      </>
                    }
                    meta={
                      <StatusChip tone={u.daysAway <= 7 ? "attention" : "neutral"}>
                        {formatRelativeDay(u.nextOccurrence, today)}
                      </StatusChip>
                    }
                  />
                ))}
              </ul>
            )}
          </QueryRegion>
        </CardContent>
      </Card>

      <Card as="section" aria-labelledby="people-list">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle as="h2" id="people-list">
            {archived ? "Archived people" : "People"}
          </CardTitle>
          <Button variant="ghost" size="sm" onClick={() => setArchived((v) => !v)}>
            {archived ? "Show active" : "Show archived"}
          </Button>
        </CardHeader>
        <CardContent>
          <QueryRegion
            query={people}
            loadingLabel="Loading people"
            isEmpty={(list) => list.length === 0}
            empty={
              archived ? (
                <p className="text-body text-ink-muted">No archived people.</p>
              ) : (
                <EmptyState
                  title="No people yet."
                  description="Add the people who matter and their key dates."
                  action={<Button onClick={() => setAddingPerson(true)}>Add person</Button>}
                />
              )
            }
          >
            {(list) => (
              <ul
                aria-label={archived ? "Archived people" : "People"}
                data-split-rows
                className="split-rows"
              >
                {list.map((p) => (
                  <ListRow
                    key={p.id}
                    title={p.name}
                    href={`/relations/${p.id}`}
                    muted={archived}
                    secondary={
                      <>
                        {p.relationship ? <span>{p.relationship}</span> : null}
                        <span>{lastContactText(p.lastContactOn, today)}</span>
                        {p.openPromises > 0 ? (
                          <span>{openPromisesText(p.openPromises)}</span>
                        ) : null}
                        {wide && p.dueToReachOut ? (
                          <StatusChip tone="attention">Due to reach out</StatusChip>
                        ) : null}
                      </>
                    }
                    meta={
                      !wide && p.dueToReachOut ? (
                        <StatusChip tone="attention">Due to reach out</StatusChip>
                      ) : undefined
                    }
                    actions={
                      wide ? (
                        <SplitRow id={p.id} current={p.id === selection.current} />
                      ) : archived ? undefined : (
                        <Button
                          variant="secondary"
                          size="sm"
                          aria-label={`Log contact with ${p.name}`}
                          onClick={() => setLogging(p)}
                        >
                          Log contact
                        </Button>
                      )
                    }
                  />
                ))}
              </ul>
            )}
          </QueryRegion>
        </CardContent>
      </Card>
    </div>
  );

  return (
    <>
      <SplitView
        selection={selection}
        phone="page"
        backLabel="Relations"
        listLabel="Relations list"
        list={page}
        title={openPerson.data?.name ?? (openPerson.isError ? "Person" : undefined)}
        nothing={{
          title: "No one selected.",
          description: "Pick a person to see their dates, notes and history.",
        }}
      >
        {openId ? <PersonPane id={openId} onDeleted={() => selection.leave(openId)} /> : null}
      </SplitView>

      <PersonFormDialog open={addingPerson} onOpenChange={setAddingPerson} />
      <KeyDateFormDialog
        open={addingDate}
        onOpenChange={setAddingDate}
        people={activePeople.data ?? []}
      />
      <LogContactDialog person={logging} onOpenChange={(open) => !open && setLogging(null)} />
    </>
  );
}
