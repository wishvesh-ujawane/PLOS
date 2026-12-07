"use client";

import * as React from "react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { Dialog } from "@/components/ui/dialog";
import { PageHeader } from "@/components/layout/PageHeader";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useLearning,
  useCreateLearning,
  useUpdateLearning,
  useDeleteLearning,
  type LearningItem,
  type LearningStatus,
  type LearningType,
} from "@/hooks/useLearning";
import {
  Plus,
  BookOpen,
  GraduationCap,
  Award,
  Brain,
  ExternalLink,
  Pencil,
  Trash2,
  CheckCircle2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

const TYPE_META: Record<
  LearningType,
  { label: string; icon: React.ComponentType<{ className?: string }>; color: string }
> = {
  COURSE: { label: "Course", icon: GraduationCap, color: "text-plos-learning" },
  BOOK: { label: "Book", icon: BookOpen, color: "text-plos-personal" },
  SKILL: { label: "Skill", icon: Brain, color: "text-plos-career" },
  CERTIFICATION: { label: "Cert", icon: Award, color: "text-plos-finance" },
};

export function LearningView() {
  const [statusFilter, setStatusFilter] = React.useState<LearningStatus | "ALL">("ACTIVE");
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<LearningItem | null>(null);
  const { data: items, isLoading, error } = useLearning({ status: statusFilter });

  function openCreate() {
    setEditing(null);
    setDialogOpen(true);
  }

  function openEdit(item: LearningItem) {
    setEditing(item);
    setDialogOpen(true);
  }

  const grouped: Record<LearningType, LearningItem[]> = {
    COURSE: [],
    BOOK: [],
    SKILL: [],
    CERTIFICATION: [],
  };
  (items ?? []).forEach((i) => grouped[i.type].push(i));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Learning"
        subtitle={
          items
            ? `${items.length} ${statusFilter === "ALL" ? "total" : statusFilter.toLowerCase()}`
            : "Track what you're picking up"
        }
        action={
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" />
            Add item
          </Button>
        }
      />

      <div className="flex flex-wrap gap-2">
        {(["ACTIVE", "COMPLETED", "PAUSED", "DROPPED", "ALL"] as const).map((s) => (
          <Button
            key={s}
            variant={statusFilter === s ? "secondary" : "ghost"}
            size="sm"
            onClick={() => setStatusFilter(s)}
          >
            {s === "ALL" ? "All" : s[0] + s.slice(1).toLowerCase()}
          </Button>
        ))}
      </div>

      {error ? (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          {(error as Error).message}
        </div>
      ) : null}

      {isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-32 w-full" />
          ))}
        </div>
      ) : (items ?? []).length === 0 ? (
        <EmptyState onCreate={openCreate} />
      ) : (
        (Object.keys(grouped) as LearningType[]).map((type) =>
          grouped[type].length === 0 ? null : (
            <section key={type} className="space-y-2">
              <div className="flex items-center gap-2">
                {React.createElement(TYPE_META[type].icon, {
                  className: cn("h-4 w-4", TYPE_META[type].color),
                })}
                <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  {TYPE_META[type].label}s · {grouped[type].length}
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {grouped[type].map((item) => (
                  <LearningCard key={item.id} item={item} onEdit={() => openEdit(item)} />
                ))}
              </div>
            </section>
          ),
        )
      )}

      <LearningFormDialog open={dialogOpen} onOpenChange={setDialogOpen} item={editing} />
    </div>
  );
}

function EmptyState({ onCreate }: { onCreate: () => void }) {
  return (
    <Card className="flex flex-col items-center gap-3 py-12 text-center">
      <div className="grid h-12 w-12 place-items-center rounded-full bg-plos-learning/15 text-plos-learning">
        <GraduationCap className="h-5 w-5" />
      </div>
      <div>
        <p className="font-medium">Nothing tracked yet</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Add a course, book, or skill you&apos;re working on.
        </p>
      </div>
      <Button onClick={onCreate}>
        <Plus className="h-4 w-4" />
        Add learning item
      </Button>
    </Card>
  );
}

function LearningCard({ item, onEdit }: { item: LearningItem; onEdit: () => void }) {
  const upd = useUpdateLearning(item.id);
  const del = useDeleteLearning();

  async function complete() {
    try {
      await upd.mutateAsync({ status: "COMPLETED" });
      toast.success("Marked complete!");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    }
  }
  async function onDelete() {
    if (!confirm(`Delete "${item.title}"?`)) return;
    try {
      await del.mutateAsync(item.id);
      toast.success("Deleted");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    }
  }
  async function bump(delta: number) {
    const next = Math.max(0, Math.min(100, item.progress + delta));
    try {
      await upd.mutateAsync({ progress: next });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    }
  }

  return (
    <Card className="group relative flex flex-col gap-3 p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Badge
              variant={
                item.status === "COMPLETED"
                  ? "success"
                  : item.status === "ACTIVE"
                    ? "default"
                    : "muted"
              }
            >
              {item.status[0] + item.status.slice(1).toLowerCase()}
            </Badge>
            {item.level ? (
              <span className="text-[11px] text-muted-foreground">{item.level}</span>
            ) : null}
          </div>
          <h3 className="mt-2 font-medium leading-tight">{item.title}</h3>
          {item.provider ? <p className="text-xs text-muted-foreground">{item.provider}</p> : null}
        </div>
        <div className="flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
          {item.status !== "COMPLETED" && (
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7"
              onClick={complete}
              title="Mark complete"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
            </Button>
          )}
          <Button size="icon" variant="ghost" className="h-7 w-7" onClick={onEdit}>
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            className="h-7 w-7 text-muted-foreground hover:text-destructive"
            onClick={onDelete}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>Progress</span>
          <span className="font-medium text-foreground">
            {item.doneUnits !== null && item.totalUnits
              ? `${item.doneUnits}/${item.totalUnits} · `
              : ""}
            {item.progress}%
          </span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <div
            className={cn("h-full rounded-full transition-all bg-plos-learning")}
            style={{ width: `${item.progress}%` }}
          />
        </div>
        {item.status === "ACTIVE" && (
          <div className="flex gap-1">
            <Button
              size="sm"
              variant="outline"
              className="h-6 px-2 text-xs"
              onClick={() => bump(-10)}
              disabled={item.progress === 0}
            >
              −10
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-6 px-2 text-xs"
              onClick={() => bump(10)}
              disabled={item.progress === 100}
            >
              +10
            </Button>
          </div>
        )}
      </div>

      {item.url ? (
        <a
          href={item.url}
          target="_blank"
          rel="noreferrer"
          className="mt-auto inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
        >
          <ExternalLink className="h-3 w-3" />
          Open
        </a>
      ) : null}
    </Card>
  );
}

function LearningFormDialog({
  open,
  onOpenChange,
  item,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  item: LearningItem | null;
}) {
  const isEdit = !!item;
  const create = useCreateLearning();
  const update = useUpdateLearning(item?.id ?? "");

  const [title, setTitle] = React.useState("");
  const [type, setType] = React.useState<LearningType>("COURSE");
  const [status, setStatus] = React.useState<LearningStatus>("ACTIVE");
  const [provider, setProvider] = React.useState("");
  const [url, setUrl] = React.useState("");
  const [progress, setProgress] = React.useState(0);
  const [totalUnits, setTotalUnits] = React.useState("");
  const [doneUnits, setDoneUnits] = React.useState("");
  const [level, setLevel] = React.useState("");
  const [notes, setNotes] = React.useState("");

  React.useEffect(() => {
    if (!open) return;
    setTitle(item?.title ?? "");
    setType(item?.type ?? "COURSE");
    setStatus(item?.status ?? "ACTIVE");
    setProvider(item?.provider ?? "");
    setUrl(item?.url ?? "");
    setProgress(item?.progress ?? 0);
    setTotalUnits(item?.totalUnits?.toString() ?? "");
    setDoneUnits(item?.doneUnits?.toString() ?? "");
    setLevel(item?.level ?? "");
    setNotes(item?.notes ?? "");
  }, [open, item]);

  const pending = create.isPending || update.isPending;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    const payload = {
      title: title.trim(),
      type,
      status,
      provider,
      url,
      progress,
      totalUnits: totalUnits ? parseInt(totalUnits, 10) : null,
      doneUnits: doneUnits ? parseInt(doneUnits, 10) : null,
      level,
      notes,
    };
    try {
      if (isEdit) await update.mutateAsync(payload);
      else await create.mutateAsync(payload);
      toast.success(isEdit ? "Updated" : "Added");
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={isEdit ? "Edit item" : "New learning item"}
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <Label htmlFor="l-title">Title</Label>
          <Input
            id="l-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="System Design Interview Prep"
            autoFocus
            required
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="l-type">Type</Label>
            <Select
              id="l-type"
              value={type}
              onChange={(e) => setType(e.target.value as LearningType)}
            >
              <option value="COURSE">Course</option>
              <option value="BOOK">Book</option>
              <option value="SKILL">Skill</option>
              <option value="CERTIFICATION">Certification</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="l-status">Status</Label>
            <Select
              id="l-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as LearningStatus)}
            >
              <option value="ACTIVE">Active</option>
              <option value="COMPLETED">Completed</option>
              <option value="PAUSED">Paused</option>
              <option value="DROPPED">Dropped</option>
            </Select>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="l-provider">Provider</Label>
            <Input
              id="l-provider"
              value={provider}
              onChange={(e) => setProvider(e.target.value)}
              placeholder="Frontend Masters"
            />
          </div>
          <div>
            <Label htmlFor="l-level">Level</Label>
            <Input
              id="l-level"
              value={level}
              onChange={(e) => setLevel(e.target.value)}
              placeholder="Intermediate"
            />
          </div>
        </div>
        <div>
          <Label htmlFor="l-url">URL</Label>
          <Input
            id="l-url"
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://…"
          />
        </div>
        <div className="grid grid-cols-3 gap-3">
          <div>
            <Label htmlFor="l-done">Done units</Label>
            <Input
              id="l-done"
              type="number"
              min={0}
              value={doneUnits}
              onChange={(e) => setDoneUnits(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="l-total">Total units</Label>
            <Input
              id="l-total"
              type="number"
              min={0}
              value={totalUnits}
              onChange={(e) => setTotalUnits(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="l-prog">Progress · {progress}%</Label>
            <Input
              id="l-prog"
              type="range"
              min={0}
              max={100}
              step={5}
              value={progress}
              onChange={(e) => setProgress(Number(e.target.value))}
            />
          </div>
        </div>
        <div>
          <Label htmlFor="l-notes">Notes</Label>
          <Textarea
            id="l-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
          />
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" disabled={pending || !title.trim()}>
            {pending ? "Saving…" : isEdit ? "Save" : "Add"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
