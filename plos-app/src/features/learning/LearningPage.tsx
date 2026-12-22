"use client";

import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MoreHorizontal, Plus } from "lucide-react";
import { QueryRegion } from "@/components/layout/RegionBoundary";
import { StatusChip } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ClashNotices, sayDay, wordsFor } from "@/components/ui/clash-notice";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { Field, SegmentedControl } from "@/components/ui/field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { ListRow } from "@/components/ui/list-row";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { Notice } from "@/components/ui/notice";
import { ProgressBar } from "@/components/ui/progress";
import { EmptyState } from "@/components/ui/states";
import { notify } from "@/components/ui/toast";
import { useDialogSave } from "@/components/ui/use-dialog-save";
import { loadFromList, useEditForm } from "@/components/ui/use-synced-form";
import { usePillarOptions } from "@/features/tasks/use-tasks";
import { formatDay, todayIst } from "@/lib/dates";
import { LEARNING_STATUSES, LEARNING_TYPES, VOUCHER_CURRENCIES } from "@/lib/learning";
import { ApiError, apiFetch, refreshAfter } from "@/lib/query";
import { cn } from "@/lib/utils";

type LearningType = (typeof LEARNING_TYPES)[number];
type LearningStatus = (typeof LEARNING_STATUSES)[number];

/** Mirrors `LearningItemDto` (src/server/learning/service.ts, API §7.14). */
interface LearningItem {
  id: string;
  title: string;
  type: LearningType;
  status: LearningStatus;
  pillarId: string | null;
  provider: string | null;
  url: string | null;
  notes: string | null;
  level: string | null;
  progress: number;
  totalUnits: number | null;
  doneUnits: number | null;
  startedOn: string | null;
  completedOn: string | null;
  examDate: string | null;
  voucherValue: string | null;
  voucherCurrency: string | null;
  voucherExpiresOn: string | null;
  archivedAt: string | null;
  updatedAt: string;
  examInDays: number | null;
  voucherExpiresInDays: number | null;
}

const LEARNING_KEY = ["learning"] as const;
const TYPE_LABELS: Record<LearningType, string> = {
  COURSE: "Course",
  BOOK: "Book",
  SKILL: "Skill",
  CERTIFICATION: "Certification",
};
const STATUS_LABELS: Record<LearningStatus, string> = {
  ACTIVE: "Active",
  PAUSED: "Paused",
  COMPLETED: "Completed",
  DROPPED: "Dropped",
};
type View = "active" | "certifications" | "completed";
const VIEWS: Array<{ value: View; label: string }> = [
  { value: "active", label: "Active" },
  { value: "certifications", label: "Certifications" },
  { value: "completed", label: "Completed" },
];

const closed = (i: LearningItem) => i.status === "COMPLETED" || i.status === "DROPPED";
const inView: Record<View, (i: LearningItem) => boolean> = {
  active: (i) => !closed(i) && i.type !== "CERTIFICATION",
  certifications: (i) => !closed(i) && i.type === "CERTIFICATION",
  completed: closed,
};

function money(value: string, currency: string | null): string {
  const digits = Number(value) % 1 === 0 ? 0 : 2;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: currency ?? "INR",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(Number(value));
}

function countdown(days: number): string {
  if (days === 0) return "today";
  if (days === 1) return "tomorrow";
  return `in ${days} days`;
}

/** Learning (PRD FR-LRN-01..02, DESIGN §14.9): Active / Certifications / Completed. */
export function LearningPage() {
  const client = useQueryClient();
  const pillars = usePillarOptions();
  const [view, setView] = React.useState<View>("active");
  const [showArchived, setShowArchived] = React.useState(false);
  const items = useQuery({
    queryKey: [...LEARNING_KEY, "list", { showArchived }],
    queryFn: () =>
      apiFetch<LearningItem[]>(`/api/learning${showArchived ? "?includeArchived=true" : ""}`),
  });
  const [creating, setCreating] = React.useState(false);
  const [editing, setEditing] = React.useState<LearningItem | null>(null);
  const [deleting, setDeleting] = React.useState<LearningItem | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const today = todayIst();
  const pillarName = new Map((pillars.data ?? []).map((p) => [p.id, p.name]));

  async function run(action: () => Promise<unknown>, message: string) {
    setError(null);
    try {
      await action();
      notify(message);
      await refreshAfter(client, "learning");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't save. Try again.");
    }
  }

  const patch = (i: LearningItem, body: Record<string, unknown>, message: string) =>
    run(() => apiFetch(`/api/learning/${i.id}`, { method: "PATCH", body }), message);

  function row(i: LearningItem) {
    const done = closed(i);
    return (
      <ListRow
        key={i.id}
        muted={done || i.archivedAt !== null}
        title={
          i.url ? (
            <a href={i.url} target="_blank" rel="noreferrer" className="hover:underline">
              {i.title}
            </a>
          ) : (
            i.title
          )
        }
        secondary={
          <>
            <span>{TYPE_LABELS[i.type]}</span>
            {i.provider ? <span>{i.provider}</span> : null}
            {i.pillarId && pillarName.get(i.pillarId) ? (
              <span>{pillarName.get(i.pillarId)}</span>
            ) : null}
            {i.totalUnits !== null ? (
              <span>
                {i.doneUnits ?? 0} of {i.totalUnits}
              </span>
            ) : null}
            {i.examDate ? (
              <span className={cn(i.examInDays !== null && "font-semibold text-attention")}>
                Exam {formatDay(i.examDate, { today })}
                {i.examInDays !== null ? ` · ${countdown(i.examInDays)}` : ""}
              </span>
            ) : null}
            {i.voucherExpiresOn ? (
              <span
                className={cn(i.voucherExpiresInDays !== null && "font-semibold text-attention")}
              >
                Voucher{i.voucherValue ? ` ${money(i.voucherValue, i.voucherCurrency)}` : ""}{" "}
                expires {formatDay(i.voucherExpiresOn, { today })}
                {i.voucherExpiresInDays !== null ? ` · ${countdown(i.voucherExpiresInDays)}` : ""}
              </span>
            ) : null}
          </>
        }
        meta={
          <div className="flex w-32 flex-col items-end gap-1">
            {i.status !== "ACTIVE" ? (
              <StatusChip tone={i.status === "COMPLETED" ? "ok" : "neutral"}>
                {STATUS_LABELS[i.status]}
              </StatusChip>
            ) : null}
            <ProgressBar
              value={i.progress}
              label={`${i.title} progress`}
              valueText={`${i.progress}%`}
              className="w-full"
            />
          </div>
        }
        actions={
          <Menu>
            <MenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={`More for '${i.title}'`}>
                <MoreHorizontal aria-hidden="true" />
              </Button>
            </MenuTrigger>
            <MenuContent>
              <MenuItem onSelect={() => setEditing(i)}>Edit</MenuItem>
              {done ? (
                <MenuItem onSelect={() => void patch(i, { status: "ACTIVE" }, "Reopened")}>
                  Reopen
                </MenuItem>
              ) : (
                <>
                  <MenuItem onSelect={() => void patch(i, { status: "COMPLETED" }, "Completed")}>
                    Mark complete
                  </MenuItem>
                  <MenuItem
                    onSelect={() =>
                      void patch(
                        i,
                        { status: i.status === "PAUSED" ? "ACTIVE" : "PAUSED" },
                        i.status === "PAUSED" ? "Resumed" : "Paused",
                      )
                    }
                  >
                    {i.status === "PAUSED" ? "Resume" : "Pause"}
                  </MenuItem>
                  <MenuItem onSelect={() => void patch(i, { status: "DROPPED" }, "Dropped")}>
                    Drop
                  </MenuItem>
                </>
              )}
              <MenuItem
                onSelect={() =>
                  void patch(
                    i,
                    { archived: i.archivedAt === null },
                    i.archivedAt ? "Restored" : "Archived",
                  )
                }
              >
                {i.archivedAt ? "Restore" : "Archive"}
              </MenuItem>
              <MenuSeparator />
              <MenuItem destructive onSelect={() => setDeleting(i)}>
                Delete
              </MenuItem>
            </MenuContent>
          </Menu>
        }
      />
    );
  }

  return (
    <div className="mx-auto max-w-[720px] space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 animate-rise space-y-2">
          <p className="text-eyebrow font-semibold uppercase tracking-[0.14em] text-accent">Life</p>
          <h1 className="text-page font-semibold desktop:text-hero">Learning</h1>
          <p className="text-body text-ink-muted">Courses, certifications and what&apos;s next.</p>
        </div>
        <Button onClick={() => setCreating(true)}>
          <Plus aria-hidden="true" />
          New item
        </Button>
      </div>

      <SegmentedControl label="Show" options={VIEWS} value={view} onChange={setView} />

      {error ? <Notice tone="danger">{error}</Notice> : null}

      <QueryRegion
        query={items}
        loadingLabel="Loading learning"
        isEmpty={(list) => list.length === 0}
        empty={
          <EmptyState
            title="Nothing to learn yet."
            description="Add a course, book, skill or certification. Certifications can carry an exam date and a voucher, and PLOS reminds you in time."
            action={<Button onClick={() => setCreating(true)}>New item</Button>}
          />
        }
      >
        {(list) => {
          const shown = list.filter(inView[view]);
          const label = VIEWS.find((v) => v.value === view)!.label;
          return shown.length === 0 ? (
            <p className="text-body text-ink-muted">Nothing here.</p>
          ) : (
            <ul aria-label={`${label} learning`}>{shown.map(row)}</ul>
          );
        }}
      </QueryRegion>

      <Button variant="ghost" size="sm" onClick={() => setShowArchived((v) => !v)}>
        {showArchived ? "Hide archived" : "Show archived"}
      </Button>

      <LearningFormDialog open={creating} onOpenChange={setCreating} />
      <LearningFormDialog
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
        item={editing}
      />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={`Delete '${deleting?.title ?? ""}'?`}
        description="This can't be undone."
        confirmLabel="Delete"
        onConfirm={() => {
          const i = deleting;
          setDeleting(null);
          if (i) void run(() => apiFetch(`/api/learning/${i.id}`, { method: "DELETE" }), "Deleted");
        }}
      />
    </div>
  );
}

interface LearningForm {
  title: string;
  type: LearningType;
  status: LearningStatus;
  pillarId: string;
  provider: string;
  url: string;
  level: string;
  progress: string;
  totalUnits: string;
  doneUnits: string;
  startedOn: string;
  examDate: string;
  voucherValue: string;
  voucherCurrency: string;
  voucherExpiresOn: string;
  notes: string;
}

function formFrom(i?: LearningItem | null): LearningForm {
  return {
    title: i?.title ?? "",
    type: i?.type ?? "COURSE",
    status: i?.status ?? "ACTIVE",
    pillarId: i?.pillarId ?? "",
    provider: i?.provider ?? "",
    url: i?.url ?? "",
    level: i?.level ?? "",
    progress: String(i?.progress ?? 0),
    totalUnits: i?.totalUnits?.toString() ?? "",
    doneUnits: i?.doneUnits?.toString() ?? "",
    startedOn: i?.startedOn ?? "",
    examDate: i?.examDate ?? "",
    voucherValue: i?.voucherValue ?? "",
    voucherCurrency: i?.voucherCurrency ?? "INR",
    voucherExpiresOn: i?.voucherExpiresOn ?? "",
    notes: i?.notes ?? "",
  };
}

const int = (v: string) => (v.trim() === "" ? null : Number(v));

function bodyFrom(form: LearningForm) {
  const cert = form.type === "CERTIFICATION";
  const voucher = cert && form.voucherValue.trim() !== "";
  return {
    title: form.title,
    type: form.type,
    status: form.status,
    pillarId: form.pillarId || null,
    provider: form.provider,
    url: form.url,
    level: form.level,
    notes: form.notes,
    progress: Number(form.progress) || 0,
    totalUnits: int(form.totalUnits),
    doneUnits: int(form.doneUnits),
    startedOn: form.startedOn || null,
    examDate: cert ? form.examDate || null : null,
    voucherValue: voucher ? form.voucherValue.trim() : null,
    voucherCurrency: voucher ? form.voucherCurrency : null,
    voucherExpiresOn: cert ? form.voucherExpiresOn || null : null,
  };
}

function LearningFormDialog({
  open,
  onOpenChange,
  item,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  item?: LearningItem | null;
}) {
  const client = useQueryClient();
  const pillars = usePillarOptions();
  const edit = useEditForm(open, item, formFrom);
  const { form, patch, dirty } = edit;
  const { fields, saving, save } = useDialogSave({
    open,
    onClose: () => onOpenChange(false),
    refresh: () => refreshAfter(client, "learning"),
  });
  const cert = form.type === "CERTIFICATION";
  const pillarOptions = (pillars.data ?? []).filter(
    (p) => p.key === "LEARNING" || p.key === "CAREER",
  );

  function submit() {
    const name = form.title.trim();
    void save(
      (limit, keyFor) =>
        item
          ? edit.save({
              url: `/api/learning/${item.id}`,
              toBody: bodyFrom,
              load: () => loadFromList<LearningItem>("/api/learning?includeArchived=true", item.id),
              limit,
            })
          : apiFetch("/api/learning", {
              method: "POST",
              body: bodyFrom(form),
              idempotencyKey: keyFor(bodyFrom(form)),
              signal: limit,
            }),
      { name, message: item ? "Saved" : `Added '${name}'` },
    );
  }

  return (
    <Dialog
      open={open}
      busy={saving}
      onOpenChange={onOpenChange}
      title={item ? "Edit learning item" : "New learning item"}
      dirty={dirty}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button loading={saving} onClick={submit}>
            {item ? "Save" : "Add item"}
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
          describe={wordsFor<LearningForm>({
            title: "Title",
            type: ["Type", (type) => TYPE_LABELS[type]],
            status: ["Status", (status) => STATUS_LABELS[status]],
            pillarId: ["Pillar", (id) => (id ? pillarOptions.find((p) => p.id === id)?.name : "")],
            provider: "Provider",
            url: "Link",
            level: "Level",
            progress: "Progress (%)",
            totalUnits: "Total units",
            doneUnits: "Units done",
            startedOn: ["Started on", sayDay],
            examDate: ["Exam date", sayDay],
            voucherValue: "Voucher value",
            voucherCurrency: "Currency",
            voucherExpiresOn: ["Voucher expires", sayDay],
            notes: "Notes",
          })}
        />
        <Field label="Title" error={fields.title}>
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
          <Field label="Type" error={fields.type}>
            {(p) => (
              <Select
                {...p}
                value={form.type}
                onChange={(e) => patch({ type: e.target.value as LearningType })}
              >
                {LEARNING_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {TYPE_LABELS[t]}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Status" error={fields.status}>
            {(p) => (
              <Select
                {...p}
                value={form.status}
                onChange={(e) => patch({ status: e.target.value as LearningStatus })}
              >
                {LEARNING_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABELS[s]}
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
                {pillarOptions.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
        <div className="grid gap-4 tablet:grid-cols-2">
          <Field label="Provider" optional error={fields.provider}>
            {(p) => (
              <Input
                {...p}
                value={form.provider}
                maxLength={120}
                onChange={(e) => patch({ provider: e.target.value })}
              />
            )}
          </Field>
          <Field label="Link" optional error={fields.url}>
            {(p) => (
              <Input
                {...p}
                type="url"
                value={form.url}
                onChange={(e) => patch({ url: e.target.value })}
              />
            )}
          </Field>
        </div>
        <div className="grid gap-4 tablet:grid-cols-3">
          <Field label="Progress (%)" error={fields.progress}>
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
          <Field label="Units done" optional error={fields.doneUnits}>
            {(p) => (
              <Input
                {...p}
                type="number"
                inputMode="numeric"
                min={0}
                value={form.doneUnits}
                onChange={(e) => patch({ doneUnits: e.target.value })}
              />
            )}
          </Field>
          <Field label="Total units" optional error={fields.totalUnits}>
            {(p) => (
              <Input
                {...p}
                type="number"
                inputMode="numeric"
                min={0}
                value={form.totalUnits}
                onChange={(e) => patch({ totalUnits: e.target.value })}
              />
            )}
          </Field>
        </div>
        <div className="grid gap-4 tablet:grid-cols-2">
          <Field label="Level" optional error={fields.level}>
            {(p) => (
              <Input
                {...p}
                value={form.level}
                maxLength={40}
                onChange={(e) => patch({ level: e.target.value })}
              />
            )}
          </Field>
          <Field label="Started on" optional error={fields.startedOn}>
            {(p) => (
              <Input
                {...p}
                type="date"
                value={form.startedOn}
                onChange={(e) => patch({ startedOn: e.target.value })}
              />
            )}
          </Field>
        </div>
        {cert ? (
          <fieldset className="space-y-4 rounded-md border border-line p-3">
            <legend className="px-1 text-small font-semibold">Exam and voucher</legend>
            <Field label="Exam date" optional error={fields.examDate}>
              {(p) => (
                <Input
                  {...p}
                  type="date"
                  value={form.examDate}
                  onChange={(e) => patch({ examDate: e.target.value })}
                />
              )}
            </Field>
            <div className="grid gap-4 tablet:grid-cols-3">
              <Field label="Voucher value" optional error={fields.voucherValue}>
                {(p) => (
                  <Input
                    {...p}
                    inputMode="decimal"
                    value={form.voucherValue}
                    onChange={(e) => patch({ voucherValue: e.target.value })}
                  />
                )}
              </Field>
              <Field label="Currency" error={fields.voucherCurrency}>
                {(p) => (
                  <Select
                    {...p}
                    value={form.voucherCurrency}
                    onChange={(e) => patch({ voucherCurrency: e.target.value })}
                  >
                    {VOUCHER_CURRENCIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <Field label="Voucher expires" optional error={fields.voucherExpiresOn}>
                {(p) => (
                  <Input
                    {...p}
                    type="date"
                    value={form.voucherExpiresOn}
                    onChange={(e) => patch({ voucherExpiresOn: e.target.value })}
                  />
                )}
              </Field>
            </div>
          </fieldset>
        ) : null}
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
