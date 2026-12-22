"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MoreHorizontal, Plus, Sparkles } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { QueryRegion } from "@/components/layout/RegionBoundary";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { isEmpty } from "@/components/ui/changed-fields";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Field, SegmentedControl } from "@/components/ui/field";
import { Select } from "@/components/ui/input";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { Notice } from "@/components/ui/notice";
import { notify } from "@/components/ui/toast";
import { APPROVALS_KEY } from "@/features/approvals/use-approvals";
import { BlockDialog, type BlockValues } from "@/features/planning/BlockDialog";
import { DayTimeline, type TimelineBlock } from "@/features/planning/DayTimeline";
import { WORK_MODE_LABELS, WORK_MODE_NAMES } from "@/features/planning/kinds";
import { PLANNING_KEY, useTemplates, type TemplateBlock } from "@/features/planning/use-planning";
import { WORK_MODES, findOverlaps, type WeekdayWorkModes, type WorkMode } from "@/lib/planning";
import { ApiError, apiFetch } from "@/lib/query";

const WEEKDAYS: Array<{ key: keyof WeekdayWorkModes; label: string }> = [
  { key: "1", label: "Monday" },
  { key: "2", label: "Tuesday" },
  { key: "3", label: "Wednesday" },
  { key: "4", label: "Thursday" },
  { key: "5", label: "Friday" },
  { key: "6", label: "Saturday" },
  { key: "7", label: "Sunday" },
];

function message(err: unknown): string {
  return err instanceof ApiError
    ? err.message
    : "Couldn't save. Check your connection and try again.";
}

/** Settings → Profile & routine (FR-PLN-01..02, DESIGN §14.4a "Templates"). */
export function RoutineSettings() {
  return (
    <div className="mx-auto max-w-[960px] space-y-6">
      <PageHeader
        back={{ href: "/settings", label: "All settings" }}
        title="Profile & routine"
        description="Your work week and the default day for each type."
      />
      <WorkWeekCard />
      <RoutineSuggestionsCard />
      <RoutineCard />
    </div>
  );
}

/** R2a routine designer (FR-PLN-11): suggestions wait in Approvals, one change each. */
function RoutineSuggestionsCard() {
  const client = useQueryClient();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<{ count: number; fallback: boolean } | null>(null);

  async function suggest() {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const res = await apiFetch<{ proposals: unknown[]; aiStatus: "OK" | "FALLBACK" }>(
        "/api/planning/templates/suggest",
        { method: "POST" },
      );
      setResult({ count: res.proposals.length, fallback: res.aiStatus === "FALLBACK" });
      await client.invalidateQueries({ queryKey: APPROVALS_KEY });
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card as="section" aria-labelledby="routine-suggestions">
      <CardHeader className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle as="h2" id="routine-suggestions">
            Suggestions
          </CardTitle>
          <Button size="sm" variant="secondary" loading={busy} onClick={() => void suggest()}>
            <Sparkles aria-hidden="true" />
            Suggest improvements
          </Button>
        </div>
        <p className="text-small text-ink-muted">
          PLOS looks at your goals, habits and how you work best, and suggests blocks to add or
          move. Nothing changes until you approve each one. It never deletes a block.
        </p>
      </CardHeader>
      {error || result ? (
        <CardContent>
          {error ? (
            <Notice tone="danger">{error}</Notice>
          ) : result ? (
            <Notice
              tone={result.count > 0 ? "success" : "neutral"}
              action={
                result.count > 0 ? (
                  <Link
                    href="/approvals"
                    className="font-semibold text-accent underline-offset-4 hover:underline"
                  >
                    Review in Approvals
                  </Link>
                ) : null
              }
            >
              {result.count > 0
                ? `${result.count} ${result.count === 1 ? "suggestion is" : "suggestions are"} waiting for you.`
                : "Your routine already fits. Nothing to suggest right now."}
              {result.fallback ? " AI is paused, so only habits with a time were placed." : ""}
            </Notice>
          ) : null}
        </CardContent>
      ) : null}
    </Card>
  );
}

function WorkWeekCard() {
  const client = useQueryClient();
  const me = useQuery({
    queryKey: ["me"],
    queryFn: () => apiFetch<{ user: { workModeByWeekday: WeekdayWorkModes } }>("/api/me"),
  });
  const saved = me.data?.user.workModeByWeekday;
  const [draft, setDraft] = React.useState<WeekdayWorkModes | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const modes = draft ?? saved;

  async function save() {
    if (!draft) return;
    setSaving(true);
    setError(null);
    try {
      await apiFetch("/api/me", { method: "PATCH", body: { workModeByWeekday: draft } });
      await Promise.all([
        client.invalidateQueries({ queryKey: ["me"] }),
        client.invalidateQueries({ queryKey: PLANNING_KEY }),
      ]);
      setDraft(null);
      notify("Work week saved");
    } catch (err) {
      setError(message(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card as="section" aria-labelledby="work-week">
      <CardHeader>
        <CardTitle as="h2" id="work-week">
          Work week
        </CardTitle>
        <p className="text-small text-ink-muted">
          Each day starts with this type. You can still change a single day on the Planning page.
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        {error ? <Notice tone="danger">{error}</Notice> : null}
        {modes ? (
          <div className="grid gap-3 tablet:grid-cols-4">
            {WEEKDAYS.map((d) => (
              <Field key={d.key} label={d.label}>
                {(p) => (
                  <Select
                    {...p}
                    value={modes[d.key]}
                    onChange={(e) => setDraft({ ...modes, [d.key]: e.target.value as WorkMode })}
                  >
                    {WORK_MODES.map((m) => (
                      <option key={m} value={m}>
                        {WORK_MODE_NAMES[m]}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            ))}
          </div>
        ) : null}
        <Button disabled={!draft} loading={saving} onClick={() => void save()}>
          Save work week
        </Button>
      </CardContent>
    </Card>
  );
}

function RoutineCard() {
  const client = useQueryClient();
  const [mode, setMode] = React.useState<WorkMode>("WFH");
  const templates = useTemplates(mode);
  const [editing, setEditing] = React.useState<TemplateBlock | "new" | null>(null);
  const [deleting, setDeleting] = React.useState<TemplateBlock | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const refresh = () => client.invalidateQueries({ queryKey: [...PLANNING_KEY, "templates"] });
  async function run(action: () => Promise<unknown>, done?: string) {
    setError(null);
    try {
      await action();
      if (done) notify(done);
      await refresh();
    } catch (err) {
      setError(message(err));
    }
  }
  const patch = (id: string, body: Record<string, unknown>, done?: string) =>
    run(() => apiFetch(`/api/planning/template-blocks/${id}`, { method: "PATCH", body }), done);

  const rows = templates.data ?? [];
  const overlaps = findOverlaps(rows.map((t) => ({ ...t, done: false, taskId: null })));
  const blocks: TimelineBlock[] = rows.map((t) => ({
    ...t,
    overlapsWith: overlaps.get(t.id) ?? [],
  }));

  function renderMenu(b: TimelineBlock) {
    const t = rows.find((x) => x.id === b.id);
    if (!t) return null;
    const move = (delta: number) =>
      patch(t.id, { startMin: t.startMin + delta, endMin: t.endMin + delta });
    return (
      <Menu>
        <MenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={`More for '${t.title}'`}>
            <MoreHorizontal aria-hidden="true" />
          </Button>
        </MenuTrigger>
        <MenuContent>
          <MenuItem onSelect={() => setEditing(t)}>Edit…</MenuItem>
          <MenuItem disabled={t.startMin < 15} onSelect={() => void move(-15)}>
            Move earlier 15 min
          </MenuItem>
          <MenuItem disabled={t.endMin > 1425} onSelect={() => void move(15)}>
            Move later 15 min
          </MenuItem>
          <MenuSeparator />
          <MenuItem destructive onSelect={() => setDeleting(t)}>
            Delete
          </MenuItem>
        </MenuContent>
      </Menu>
    );
  }

  const editingBlock = editing && editing !== "new" ? editing : null;
  const last = rows.at(-1);
  const initial: BlockValues = editingBlock ?? {
    title: "",
    kind: "DEEP_WORK",
    startMin: last ? Math.min(last.endMin, 1380) : 9 * 60,
    endMin: last ? Math.min(last.endMin, 1380) + 60 : 10 * 60,
    locked: false,
    movable: true,
  };

  return (
    <Card as="section" aria-labelledby="routine">
      <CardHeader className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle as="h2" id="routine">
            Routine
          </CardTitle>
          <Button size="sm" onClick={() => setEditing("new")}>
            <Plus aria-hidden="true" />
            Add block
          </Button>
        </div>
        <p className="text-small text-ink-muted">
          Your default day for each type. Changes apply to days you haven&apos;t opened yet; a day
          you&apos;ve already planned keeps its copy until you reset it.
        </p>
        <SegmentedControl
          label="Routine for"
          value={mode}
          onChange={setMode}
          options={WORK_MODES.map((m) => ({ value: m, label: WORK_MODE_LABELS[m] }))}
        />
      </CardHeader>
      <CardContent className="space-y-3">
        {error ? <Notice tone="danger">{error}</Notice> : null}
        <QueryRegion query={templates} loadingLabel="Loading your routine">
          {() => (
            <DayTimeline
              blocks={blocks}
              label={`${WORK_MODE_NAMES[mode]} routine`}
              renderMenu={renderMenu}
              onMove={(b, startMin, endMin) => void patch(b.id, { startMin, endMin })}
            />
          )}
        </QueryRegion>
      </CardContent>
      <BlockDialog
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        title={editingBlock ? "Edit routine block" : `New ${WORK_MODE_NAMES[mode]} block`}
        submitLabel={editingBlock ? "Save" : "Add block"}
        initial={initial}
        withNotes={false}
        refresh={refresh}
        onSubmit={async (values, changes, send) => {
          if (editingBlock) {
            if (!isEmpty(changes)) {
              await apiFetch(`/api/planning/template-blocks/${editingBlock.id}`, {
                method: "PATCH",
                body: changes,
                signal: send.signal,
              });
            }
            notify("Saved");
          } else {
            await apiFetch(`/api/planning/templates/${mode}/blocks`, {
              method: "POST",
              body: values,
              ...send,
            });
            notify(`Added '${values.title.trim()}'`);
          }
        }}
      />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={`Delete '${deleting?.title ?? ""}' from your routine?`}
        description="Days you've already opened keep it."
        confirmLabel="Delete"
        onConfirm={() => {
          const t = deleting;
          setDeleting(null);
          if (t)
            void run(
              () => apiFetch(`/api/planning/template-blocks/${t.id}`, { method: "DELETE" }),
              "Deleted",
            );
        }}
      />
    </Card>
  );
}
