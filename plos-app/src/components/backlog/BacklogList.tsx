"use client";

import * as React from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/layout/PageHeader";
import { Select } from "@/components/ui/select";
import {
  useBacklog,
  useCreateBacklogItem,
  useUpdateBacklogItem,
  useDeleteBacklogItem,
  type BacklogItem,
  type BacklogStatus,
  type BacklogPriority,
} from "@/hooks/useBacklog";
import {
  Bookmark,
  Bot,
  Copy,
  Plus,
  Search,
  Trash2,
  CheckCircle2,
  CircleDot,
  PlayCircle,
  XCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

const STATUSES: BacklogStatus[] = ["NEW", "PICKED", "IN_PROGRESS", "SHIPPED", "REJECTED"];
const AREAS = [
  "dashboard",
  "tasks",
  "projects",
  "habits",
  "goals",
  "planning",
  "journal",
  "ideas",
  "health",
  "learning",
  "finance",
  "relations",
  "chat",
  "backlog",
  "settings",
  "ai",
  "other",
];

const STATUS_META: Record<
  BacklogStatus,
  {
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge: "default" | "secondary" | "outline" | "success" | "warning" | "muted";
  }
> = {
  NEW: { label: "New", icon: CircleDot, badge: "default" },
  PICKED: { label: "Picked", icon: Bookmark, badge: "warning" },
  IN_PROGRESS: { label: "In progress", icon: PlayCircle, badge: "warning" },
  SHIPPED: { label: "Shipped", icon: CheckCircle2, badge: "success" },
  REJECTED: { label: "Rejected", icon: XCircle, badge: "muted" },
};

export function BacklogList() {
  const [statusFilter, setStatusFilter] = React.useState<BacklogStatus | "ALL">("ALL");
  const [q, setQ] = React.useState("");
  const [showCreate, setShowCreate] = React.useState(false);

  const { data: items, isLoading } = useBacklog({
    status: statusFilter === "ALL" ? undefined : statusFilter,
    q: q.trim() || undefined,
  });

  const all = React.useMemo(() => items ?? [], [items]);
  const counts = React.useMemo(() => {
    const c: Record<BacklogStatus, number> = {
      NEW: 0,
      PICKED: 0,
      IN_PROGRESS: 0,
      SHIPPED: 0,
      REJECTED: 0,
    };
    // Counts reflect the unfiltered query — re-fetch separately not worth it for v1
    all.forEach((it) => {
      c[it.status] += 1;
    });
    return c;
  }, [all]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Backlog"
        subtitle={
          items
            ? `${all.length} item${all.length === 1 ? "" : "s"}`
            : "Captured feature ideas and requests"
        }
        action={
          <Button onClick={() => setShowCreate((v) => !v)}>
            <Plus className="mr-1 h-4 w-4" />
            {showCreate ? "Cancel" : "New item"}
          </Button>
        }
      />

      {showCreate ? <CreateForm onDone={() => setShowCreate(false)} /> : null}

      <Card className="p-3">
        <div className="flex flex-wrap items-center gap-2">
          <FilterChip
            active={statusFilter === "ALL"}
            onClick={() => setStatusFilter("ALL")}
            label={`All (${all.length})`}
          />
          {STATUSES.map((s) => (
            <FilterChip
              key={s}
              active={statusFilter === s}
              onClick={() => setStatusFilter(s)}
              label={`${STATUS_META[s].label} (${counts[s]})`}
            />
          ))}
          <div className="ml-auto relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search title or description…"
              className="pl-8 h-9"
            />
          </div>
        </div>
      </Card>

      {isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-20 w-full" />
          ))}
        </div>
      ) : all.length === 0 ? (
        <EmptyState />
      ) : (
        <ul className="space-y-2">
          {all.map((it) => (
            <BacklogRow key={it.id} item={it} />
          ))}
        </ul>
      )}
    </div>
  );
}

function FilterChip({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-full border px-3 py-1 text-xs transition-colors",
        active
          ? "bg-foreground text-background border-foreground"
          : "bg-card text-muted-foreground hover:bg-surface-sunken hover:text-foreground",
      )}
    >
      {label}
    </button>
  );
}

function EmptyState() {
  return (
    <Card className="p-10 text-center">
      <Bookmark className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />
      <p className="text-sm font-medium">Nothing in the backlog yet</p>
      <p className="mt-1 text-xs text-muted-foreground">
        Open{" "}
        <a href="/chat" className="underline">
          PLOS Chat
        </a>{" "}
        and describe what you want — Builder will file it here automatically.
      </p>
    </Card>
  );
}

function CreateForm({ onDone }: { onDone: () => void }) {
  const create = useCreateBacklogItem();
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [area, setArea] = React.useState("other");
  const [priority, setPriority] = React.useState<BacklogPriority>("P3");

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    try {
      await create.mutateAsync({
        title: title.trim(),
        description: description.trim() || undefined,
        area: area as never,
        priority,
        source: "MANUAL",
      });
      toast.success("Added to backlog");
      onDone();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    }
  }

  return (
    <Card className="p-4">
      <form onSubmit={onSubmit} className="space-y-3">
        <Input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Short title (e.g. Add weekly review summary email)"
          autoFocus
        />
        <Textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="What does it do? Why does it matter?"
          className="min-h-[72px]"
        />
        <div className="flex flex-wrap gap-2">
          <Select value={area} onChange={(e) => setArea(e.target.value)} className="h-9 w-40">
            {AREAS.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </Select>
          <Select
            value={priority}
            onChange={(e) => setPriority(e.target.value as BacklogPriority)}
            className="h-9 w-28"
          >
            <option value="P1">P1</option>
            <option value="P2">P2</option>
            <option value="P3">P3</option>
            <option value="P4">P4</option>
          </Select>
          <div className="ml-auto flex gap-2">
            <Button type="button" variant="ghost" onClick={onDone}>
              Cancel
            </Button>
            <Button type="submit" disabled={!title.trim()} loading={create.isPending}>
              Add
            </Button>
          </div>
        </div>
      </form>
    </Card>
  );
}

function BacklogRow({ item }: { item: BacklogItem }) {
  const update = useUpdateBacklogItem(item.id);
  const del = useDeleteBacklogItem();
  const meta = STATUS_META[item.status];

  function copyForAgent() {
    const lines = [
      `# ${item.title}`,
      item.description ? `\n${item.description}\n` : "",
      `Area: ${item.area ?? "other"}`,
      `Priority: ${item.priority}`,
      item.sourceText
        ? `\nOriginal user message:\n> ${item.sourceText.replace(/\n/g, "\n> ")}`
        : "",
    ]
      .filter(Boolean)
      .join("\n");
    navigator.clipboard?.writeText(lines).then(
      () => toast.success("Copied — paste to the engineering agent"),
      () => toast.error("Copy failed"),
    );
  }

  async function changeStatus(next: BacklogStatus) {
    try {
      await update.mutateAsync({ status: next });
      toast.success(`Moved to ${STATUS_META[next].label}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    }
  }

  async function remove() {
    if (!confirm("Delete this backlog item?")) return;
    try {
      await del.mutateAsync(item.id);
      toast.success("Deleted");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    }
  }

  const StatusIcon = meta.icon;
  return (
    <li>
      <Card className="p-3.5">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-muted">
            {item.source === "CHAT" ? (
              <Bot className="h-3.5 w-3.5" />
            ) : (
              <Bookmark className="h-3.5 w-3.5" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="truncate text-sm font-medium">{item.title}</p>
              <Badge variant={meta.badge}>
                <StatusIcon className="mr-1 h-3 w-3" />
                {meta.label}
              </Badge>
              <Badge variant="outline" className="text-[10px]">
                {item.priority}
              </Badge>
              {item.area ? (
                <Badge variant="outline" className="text-[10px]">
                  {item.area}
                </Badge>
              ) : null}
              {item.source === "CHAT" ? (
                <Badge variant="muted" className="text-[10px]">
                  from chat
                </Badge>
              ) : null}
            </div>
            {item.description ? (
              <p className="mt-1 text-sm text-muted-foreground whitespace-pre-wrap wrap-break-word">
                {item.description}
              </p>
            ) : null}
            {item.sourceText && item.sourceText !== item.description ? (
              <p className="mt-2 text-xs text-muted-foreground/80 italic border-l-2 border-muted pl-2">
                {item.sourceText.length > 200
                  ? item.sourceText.slice(0, 200) + "…"
                  : item.sourceText}
              </p>
            ) : null}
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <Button variant="outline" size="sm" onClick={copyForAgent}>
                <Copy className="mr-1 h-3 w-3" /> Copy for agent
              </Button>
              <Select
                value={item.status}
                onChange={(e) => changeStatus(e.target.value as BacklogStatus)}
                className="h-7 w-36 text-xs"
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_META[s].label}
                  </option>
                ))}
              </Select>
              <Button
                variant="ghost"
                size="sm"
                onClick={remove}
                loading={del.isPending}
                aria-label="Delete"
                className="ml-auto text-muted-foreground hover:text-destructive"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </div>
      </Card>
    </li>
  );
}
