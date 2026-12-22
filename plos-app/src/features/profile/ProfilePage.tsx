"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { History, MoreHorizontal, Plus, RefreshCw } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { StaleNotice } from "@/components/layout/RegionBoundary";
import { AiText } from "@/components/ui/AiText";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ClashNotice, ClashNotices, sayDay, wordsFor } from "@/components/ui/clash-notice";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { Notice } from "@/components/ui/notice";
import { Sheet } from "@/components/ui/sheet";
import { SkeletonRegion } from "@/components/ui/skeleton";
import { notify } from "@/components/ui/toast";
import { useDialogSave } from "@/components/ui/use-dialog-save";
import {
  loadFromList,
  sameValue,
  useEditForm,
  useSyncedForm,
} from "@/components/ui/use-synced-form";
import { useUnsavedGuard } from "@/components/ui/use-unsaved-guard";
import { usePillarOptions } from "@/features/tasks/use-tasks";
import { formatDay, formatTime, todayIst } from "@/lib/dates";
import { ApiError, apiFetch } from "@/lib/query";
import { useMediaQuery } from "@/lib/use-media-query";
import { LIFE_EVENT_KINDS } from "@/lib/validations/profile";

/** Mirrors the profile DTOs (src/server/profile/service.ts, API §7.3). */
interface Section {
  id: string;
  key: string;
  pillarKey: string | null;
  title: string;
  facts: Array<{ code: string; text: string; link?: string }>;
  summary: string | null;
  summaryAuthor: "RULES" | "AI" | "OWNER" | null;
  summaryUpdatedAt: string | null;
  ownerNotes: string | null;
  version: number;
}
interface LifeEvent {
  id: string;
  date: string;
  title: string;
  kind: (typeof LIFE_EVENT_KINDS)[number];
  pillarId: string | null;
  notes: string | null;
  updatedAt: string;
}
interface Revision {
  id: string;
  version: number;
  author: "RULES" | "AI" | "OWNER";
  reason: string | null;
  createdAt: string;
}

const PROFILE_KEY = ["profile"] as const;
const KIND_LABELS: Record<LifeEvent["kind"], string> = {
  FAMILY: "Family",
  HOME: "Home",
  WORK: "Work",
  HEALTH: "Health",
  MONEY: "Money",
  EDUCATION: "Education",
  MOVE: "Move",
  OTHER: "Other",
};

function message(err: unknown): string {
  return err instanceof ApiError
    ? err.message
    : "Couldn't save. Check your connection and try again.";
}

const anchorOf = (s: Section) =>
  s.pillarKey ? `pillar-${s.pillarKey.toLowerCase()}` : s.key.toLowerCase().replace("_", "-");

/** About me (PRD §7.21, DESIGN §14.2b). */
export function ProfilePage() {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: PROFILE_KEY,
    queryFn: () =>
      apiFetch<{ sections: Section[]; lifeEvents: LifeEvent[]; aiStatus: string }>("/api/profile"),
  });
  const [eventEditing, setEventEditing] = React.useState<LifeEvent | "new" | null>(null);
  const [eventDeleting, setEventDeleting] = React.useState<LifeEvent | null>(null);
  const [history, setHistory] = React.useState<Section | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [refreshing, setRefreshing] = React.useState(false);
  const refresh = () => client.invalidateQueries({ queryKey: PROFILE_KEY });

  async function refreshProfile() {
    if (refreshing) return;
    setError(null);
    setRefreshing(true);
    try {
      const result = await apiFetch<{ aiStatus: "OK" | "FALLBACK" }>("/api/profile/refresh", {
        method: "POST",
      });
      await refresh();
      if (result.aiStatus === "OK") {
        notify("PLOS is updating your summaries. They'll appear in a minute.");
        // The rewrite runs after the response; look again shortly.
        for (const ms of [8_000, 30_000]) setTimeout(() => void refresh(), ms);
      } else {
        notify("Facts are up to date. AI is paused, so the summaries stay as they are.");
      }
    } catch (err) {
      setError(message(err));
    } finally {
      setRefreshing(false);
    }
  }

  const data = query.data;
  return (
    <div className="mx-auto max-w-[1100px] space-y-6">
      <PageHeader
        back={{ href: "/settings", label: "All settings" }}
        title="About me"
        description="What PLOS knows about you. Your notes always win; change them as your life changes."
        actions={
          <>
            <Button variant="secondary" loading={refreshing} onClick={() => void refreshProfile()}>
              <RefreshCw aria-hidden="true" />
              Refresh profile
            </Button>
            <Button onClick={() => setEventEditing("new")}>
              <Plus aria-hidden="true" />
              Add life event
            </Button>
          </>
        }
      />

      {error ? <Notice tone="danger">{error}</Notice> : null}
      {data?.aiStatus === "FALLBACK" ? (
        <Notice tone="neutral">
          AI is paused. Your facts are up to date; the summaries update when it&apos;s back.
        </Notice>
      ) : null}
      {query.isError && !data ? (
        <Notice tone="danger">Couldn&apos;t load your profile. Refresh to try again.</Notice>
      ) : null}
      {query.isError && data ? <StaleNotice query={query} /> : null}
      {!data ? (
        query.isError ? null : (
          <SkeletonRegion label="Loading" lines={3} />
        )
      ) : (
        <>
          <Card as="section" variant="hero" aria-labelledby="life-events">
            <CardHeader>
              <CardTitle as="h2" id="life-events">
                Life events
              </CardTitle>
            </CardHeader>
            <CardContent>
              {data.lifeEvents.length === 0 ? (
                <p className="text-body text-ink-muted">
                  Add big changes, like a new child, a new home or a new job, so PLOS plans around
                  them.
                </p>
              ) : (
                <ul aria-label="Life events" className="space-y-2">
                  {data.lifeEvents.map((e) => (
                    <li key={e.id} className="flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-body font-semibold">{e.title}</p>
                        <p className="text-small text-ink-muted">
                          {KIND_LABELS[e.kind]} · {formatDay(e.date, { today: todayIst() })}
                          {e.notes ? ` · ${e.notes}` : ""}
                        </p>
                      </div>
                      <Menu>
                        <MenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`More for '${e.title}'`}
                          >
                            <MoreHorizontal aria-hidden="true" />
                          </Button>
                        </MenuTrigger>
                        <MenuContent>
                          <MenuItem onSelect={() => setEventEditing(e)}>Edit</MenuItem>
                          <MenuSeparator />
                          <MenuItem destructive onSelect={() => setEventDeleting(e)}>
                            Delete
                          </MenuItem>
                        </MenuContent>
                      </Menu>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          {data.sections.map((s) => (
            <SectionCard
              key={s.id}
              section={s}
              onSaved={() => void refresh()}
              loadLatest={async () => {
                await refresh();
                return client
                  .getQueryData<{ sections: Section[] }>(PROFILE_KEY)
                  ?.sections.find((x) => x.id === s.id);
              }}
              onHistory={() => setHistory(s)}
            />
          ))}
        </>
      )}

      <LifeEventDialog
        open={eventEditing !== null}
        onOpenChange={(o) => !o && setEventEditing(null)}
        event={eventEditing === "new" ? null : eventEditing}
        onSaved={refresh}
      />
      <ConfirmDialog
        open={eventDeleting !== null}
        onOpenChange={(o) => !o && setEventDeleting(null)}
        title={`Delete '${eventDeleting?.title ?? ""}'?`}
        description="It's removed from your profile. This can't be undone."
        confirmLabel="Delete"
        onConfirm={() => {
          const e = eventDeleting;
          setEventDeleting(null);
          if (e)
            void apiFetch(`/api/life-events/${e.id}`, { method: "DELETE" })
              .then(() => {
                notify("Deleted");
                return refresh();
              })
              .catch((err) => setError(message(err)));
        }}
      />
      <HistoryPanel
        section={history}
        onClose={() => setHistory(null)}
        onRestored={() => void refresh()}
      />
    </div>
  );
}

function SectionCard({
  section,
  onSaved,
  loadLatest,
  onHistory,
}: {
  section: Section;
  onSaved: () => void;
  /** Refetches and returns the section, after a save found a newer version. */
  loadLatest: () => Promise<Section | undefined>;
  onHistory: () => void;
}) {
  // A new version (a save, a restore, an AI update) refreshes the fields that aren't being edited.
  const { form, base, clashes, dirty, patch, choose, sending, committed } = useSyncedForm({
    notes: section.ownerNotes ?? "",
    summary: section.summary ?? "",
  });
  const { notes, summary } = form;
  useUnsavedGuard(dirty);
  const [editingSummary, setEditingSummary] = React.useState(false);
  const [status, setStatus] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const headingId = `section-${section.id}`;

  /** `chosen`: the owner just picked "Keep mine", so the clash no longer holds it back. */
  async function save(field: "notes" | "summary", chosen = false): Promise<boolean> {
    if (clashes.includes(field) && !chosen) return false;
    const text = form[field];
    const column = field === "notes" ? "ownerNotes" : "summary";
    setStatus("Saving…");
    setSaving(true);
    sending({ [field]: text });
    const send = (expectedVersion: number) =>
      apiFetch(`/api/profile/sections/${section.id}`, {
        method: "PATCH",
        body: { [column]: text, expectedVersion },
      });
    try {
      await send(section.version).catch(async (err: unknown) => {
        if (!(err instanceof ApiError && err.status === 409)) throw err;
        // The section has a newer version. Only a change to this same field is a clash.
        const latest = await loadLatest();
        if (!latest || !sameValue(latest[column] ?? "", base[field])) throw err;
        await send(latest.version);
      });
      committed({ [field]: text });
      setStatus("Saved");
      onSaved();
      return true;
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setStatus("Not saved: this changed somewhere else. Your text is kept.");
      } else setStatus(message(err));
      return false;
    } finally {
      setSaving(false);
    }
  }

  const author =
    section.summaryAuthor === "AI"
      ? "Updated by AI"
      : section.summaryAuthor === "OWNER"
        ? "Edited by you"
        : null;

  return (
    <Card as="section" aria-labelledby={headingId} id={anchorOf(section)}>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle as="h2" id={headingId}>
          {section.title}
        </CardTitle>
        <div className="flex items-center gap-2">
          <span role="status" className="text-small text-ink-muted">
            {status ?? ""}
          </span>
          <Button
            variant="ghost"
            size="sm"
            onClick={onHistory}
            aria-label={`History of '${section.title}'`}
          >
            <History aria-hidden="true" />
            History
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <h3 className="text-eyebrow font-semibold uppercase text-ink-muted">From your data</h3>
          {section.facts.length === 0 ? (
            <p className="text-small text-ink-muted">Nothing recorded here yet.</p>
          ) : (
            <ul
              aria-label={`Facts: ${section.title}`}
              className="mt-1 list-disc space-y-0.5 pl-5 text-body"
            >
              {section.facts.map((f, i) => (
                <li key={`${f.code}-${i}`}>
                  {f.link ? (
                    <Link href={f.link} className="hover:underline">
                      {f.text}
                    </Link>
                  ) : (
                    f.text
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-eyebrow font-semibold uppercase text-ink-muted">Summary</h3>
            {!editingSummary ? (
              <Button variant="ghost" size="sm" onClick={() => setEditingSummary(true)}>
                Edit
              </Button>
            ) : null}
          </div>
          {editingSummary ? (
            <form
              className="space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                // A failed save keeps the field open with what was typed.
                void save("summary").then((ok) => ok && setEditingSummary(false));
              }}
            >
              <Field label={`Summary of ${section.title}`}>
                {(p) => (
                  <Textarea
                    {...p}
                    rows={4}
                    value={summary}
                    onChange={(e) => patch({ summary: e.target.value })}
                  />
                )}
              </Field>
              {clashes.includes("summary") ? (
                <ClashNotice
                  label="Summary"
                  other={base.summary}
                  onKeepMine={() => {
                    choose("summary", "mine");
                    void save("summary", true).then((ok) => ok && setEditingSummary(false));
                  }}
                  onUseOther={() => {
                    choose("summary", "other");
                    setStatus(null);
                    setEditingSummary(false);
                  }}
                />
              ) : null}
              <div className="flex gap-2">
                <Button type="submit" size="sm" loading={saving}>
                  Save summary
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    choose("summary", "other");
                    setEditingSummary(false);
                  }}
                >
                  Cancel
                </Button>
              </div>
            </form>
          ) : section.summary ? (
            <>
              {section.summaryAuthor === "AI" ? (
                <AiText text={section.summary} />
              ) : (
                <p className="whitespace-pre-line text-body">{section.summary}</p>
              )}
              {author && section.summaryUpdatedAt ? (
                <p className="text-small text-ink-muted">
                  {author} ·{" "}
                  {formatDay(section.summaryUpdatedAt.slice(0, 10), { today: todayIst() })}{" "}
                  {formatTime(new Date(section.summaryUpdatedAt))}
                </p>
              ) : null}
            </>
          ) : (
            <p className="text-small text-ink-muted">
              PLOS writes this from your data each night. You can write your own now.
            </p>
          )}
        </div>

        <Field
          label="My notes"
          optional
          hint="Only you write this. PLOS treats it as true and never removes it."
        >
          {(p) => (
            <Textarea
              {...p}
              rows={3}
              value={notes}
              onChange={(e) => patch({ notes: e.target.value })}
              onBlur={() => {
                if (notes !== base.notes) void save("notes");
              }}
            />
          )}
        </Field>
        {clashes.includes("notes") ? (
          <ClashNotice
            label="My notes"
            other={base.notes}
            onKeepMine={() => {
              choose("notes", "mine");
              void save("notes", true);
            }}
            onUseOther={() => {
              choose("notes", "other");
              setStatus(null);
            }}
          />
        ) : null}
      </CardContent>
    </Card>
  );
}

function HistoryPanel({
  section,
  onClose,
  onRestored,
}: {
  section: Section | null;
  onClose: () => void;
  onRestored: () => void;
}) {
  const wide = useMediaQuery("(min-width: 700px)");
  const revisions = useQuery({
    queryKey: [...PROFILE_KEY, "revisions", section?.id],
    queryFn: () => apiFetch<Revision[]>(`/api/profile/sections/${section!.id}/revisions`),
    enabled: section !== null,
  });
  const [error, setError] = React.useState<string | null>(null);
  const [restoring, setRestoring] = React.useState<string | null>(null);

  async function restore(r: Revision) {
    if (!section || restoring) return;
    setError(null);
    setRestoring(r.id);
    try {
      await apiFetch(`/api/profile/sections/${section.id}/revisions/${r.id}/restore`, {
        method: "POST",
      });
      notify(`Restored version ${r.version}`);
      onRestored();
      onClose();
    } catch (err) {
      setError(message(err));
    } finally {
      setRestoring(null);
    }
  }

  return (
    <Sheet
      open={section !== null}
      onOpenChange={(o) => !o && onClose()}
      title={`History: ${section?.title ?? ""}`}
      side={wide ? "right" : "bottom"}
    >
      <div className="space-y-3 p-4">
        {error ? <Notice tone="danger">{error}</Notice> : null}
        {revisions.isPending ? (
          <SkeletonRegion label="Loading versions" lines={3} />
        ) : revisions.isError ? (
          <Notice tone="danger">Couldn&apos;t load the history. Close and try again.</Notice>
        ) : revisions.data.length === 0 ? (
          <p className="text-body text-ink-muted">No changes yet.</p>
        ) : (
          <ul aria-label="Versions" className="space-y-3">
            {revisions.data.map((r, i) => (
              <li
                key={r.id}
                className="flex items-start justify-between gap-2 border-b border-line pb-2"
              >
                <div>
                  <p className="text-body font-semibold">Version {r.version}</p>
                  <p className="text-small text-ink-muted">
                    {r.reason ?? (r.author === "AI" ? "Updated by AI" : "Edited by you")} ·{" "}
                    {formatDay(r.createdAt.slice(0, 10), { today: todayIst() })}{" "}
                    {formatTime(new Date(r.createdAt))}
                  </p>
                </div>
                {i > 0 ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={restoring === r.id}
                    onClick={() => void restore(r)}
                  >
                    Restore this version
                  </Button>
                ) : (
                  <span className="text-small text-ink-muted">Current</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Sheet>
  );
}

interface LifeEventForm {
  title: string;
  date: string;
  kind: LifeEvent["kind"];
  pillarId: string;
  notes: string;
}

const lifeEventForm = (event: LifeEvent | null): LifeEventForm => ({
  title: event?.title ?? "",
  date: event?.date ?? todayIst(),
  kind: event?.kind ?? "FAMILY",
  pillarId: event?.pillarId ?? "",
  notes: event?.notes ?? "",
});

const lifeEventBody = (form: LifeEventForm) => ({ ...form, pillarId: form.pillarId || null });

function LifeEventDialog({
  open,
  onOpenChange,
  event,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  event: LifeEvent | null;
  onSaved: () => Promise<unknown>;
}) {
  const pillars = usePillarOptions();
  const edit = useEditForm(open, event, lifeEventForm);
  const { form, patch, dirty } = edit;
  const { fields, saving, save } = useDialogSave({
    open,
    onClose: () => onOpenChange(false),
    refresh: onSaved,
  });

  function submit() {
    void save(
      (limit, keyFor) =>
        event
          ? edit.save({
              url: `/api/life-events/${event.id}`,
              toBody: lifeEventBody,
              load: () => loadFromList<LifeEvent>("/api/life-events", event.id),
              limit,
            })
          : apiFetch("/api/life-events", {
              method: "POST",
              body: lifeEventBody(form),
              idempotencyKey: keyFor(lifeEventBody(form)),
              signal: limit,
            }),
      { name: form.title.trim(), message: event ? "Saved" : "Life event added" },
    );
  }

  return (
    <Dialog
      open={open}
      busy={saving}
      onOpenChange={onOpenChange}
      title={event ? "Edit life event" : "Add life event"}
      dirty={dirty}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button loading={saving} onClick={submit}>
            {event ? "Save" : "Add event"}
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
          describe={wordsFor<LifeEventForm>({
            title: "What happened",
            date: ["Date", sayDay],
            kind: ["Kind", (kind) => KIND_LABELS[kind]],
            pillarId: ["Pillar", (id) => (id ? pillars.data?.find((p) => p.id === id)?.name : "")],
            notes: "Notes",
          })}
        />
        <Field label="What happened" error={fields.title}>
          {(p) => (
            <Input
              {...p}
              value={form.title}
              maxLength={200}
              onChange={(e) => patch({ title: e.target.value })}
            />
          )}
        </Field>
        <div className="grid gap-4 tablet:grid-cols-3">
          <Field label="Date" error={fields.date}>
            {(p) => (
              <Input
                {...p}
                type="date"
                value={form.date}
                onChange={(e) => patch({ date: e.target.value })}
              />
            )}
          </Field>
          <Field label="Kind" error={fields.kind}>
            {(p) => (
              <Select
                {...p}
                value={form.kind}
                onChange={(e) => patch({ kind: e.target.value as LifeEvent["kind"] })}
              >
                {LIFE_EVENT_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {KIND_LABELS[k]}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Pillar" optional error={fields.pillarId}>
            {(p) => (
              <Select
                {...p}
                value={form.pillarId}
                onChange={(e) => patch({ pillarId: e.target.value })}
              >
                <option value="">None</option>
                {(pillars.data ?? []).map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
        <Field label="Notes" optional error={fields.notes}>
          {(p) => (
            <Textarea
              {...p}
              value={form.notes}
              onChange={(e) => patch({ notes: e.target.value })}
            />
          )}
        </Field>
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </Dialog>
  );
}
