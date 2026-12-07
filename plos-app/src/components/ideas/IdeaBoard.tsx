"use client";

import * as React from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader } from "@/components/layout/PageHeader";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useIdeas,
  useCreateIdea,
  useUpdateIdea,
  useDeleteIdea,
  type IdeaItem,
} from "@/hooks/useIdeas";
import { Lightbulb, Plus, Search, Trash2, Archive, Tag, X } from "lucide-react";
import { cn, formatDate } from "@/lib/utils";
import { toast } from "sonner";

export function IdeaBoard() {
  const [q, setQ] = React.useState("");
  const [activeTag, setActiveTag] = React.useState<string | null>(null);
  const [showArchived, setShowArchived] = React.useState(false);
  const {
    data: ideas,
    isLoading,
    error,
  } = useIdeas({
    q: q.trim() || undefined,
    tag: activeTag ?? undefined,
    includeArchived: showArchived,
  });
  const create = useCreateIdea();

  const [draft, setDraft] = React.useState("");
  const [draftTags, setDraftTags] = React.useState("");

  // Collect all tags from current list for quick filter
  const allTags = React.useMemo(() => {
    const set = new Set<string>();
    (ideas ?? []).forEach((i) => i.tags.forEach((t) => set.add(t)));
    return Array.from(set).sort();
  }, [ideas]);

  async function onCapture(e: React.FormEvent) {
    e.preventDefault();
    const content = draft.trim();
    if (!content) return;
    const tags = draftTags
      .split(/[,\s]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    try {
      await create.mutateAsync({ content, tags });
      setDraft("");
      setDraftTags("");
      toast.success("Captured");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    }
  }

  const active = (ideas ?? []).filter((i) => !i.archivedAt);
  const archived = (ideas ?? []).filter((i) => i.archivedAt);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Ideas"
        subtitle={
          ideas
            ? `${active.length} active${archived.length ? ` · ${archived.length} archived` : ""}`
            : "Quick capture, no friction"
        }
      />

      {/* Capture bar */}
      <Card className="p-4">
        <form onSubmit={onCapture} className="space-y-3">
          <Textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="What's on your mind? Capture the spark, refine later…"
            rows={2}
            className="border-0 bg-transparent text-base focus-visible:ring-0 resize-none px-0"
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                e.preventDefault();
                onCapture(e as unknown as React.FormEvent);
              }
            }}
          />
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Tag className="absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={draftTags}
                onChange={(e) => setDraftTags(e.target.value)}
                placeholder="Tags (comma or space separated)"
                className="h-9 pl-7 text-sm"
              />
            </div>
            <Button type="submit" disabled={!draft.trim() || create.isPending}>
              <Plus className="h-4 w-4" />
              {create.isPending ? "Saving…" : "Capture"}
            </Button>
          </div>
          <p className="text-[11px] text-muted-foreground">Tip: ⌘/Ctrl + Enter to capture</p>
        </form>
      </Card>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search ideas…"
            className="h-9 pl-7"
          />
        </div>
        {activeTag ? (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setActiveTag(null)}
            className="gap-1"
          >
            #{activeTag} <X className="h-3 w-3" />
          </Button>
        ) : null}
        {allTags.slice(0, 8).map((t) => (
          <Button
            key={t}
            variant={activeTag === t ? "secondary" : "ghost"}
            size="sm"
            onClick={() => setActiveTag(activeTag === t ? null : t)}
          >
            #{t}
          </Button>
        ))}
        <div className="ml-auto">
          <Button
            variant={showArchived ? "secondary" : "ghost"}
            size="sm"
            onClick={() => setShowArchived((v) => !v)}
          >
            <Archive className="h-3.5 w-3.5" />
            {showArchived ? "Hide archived" : "Show archived"}
          </Button>
        </div>
      </div>

      {error ? (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          {(error as Error).message}
        </div>
      ) : null}

      {isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-32 w-full" />
          ))}
        </div>
      ) : (ideas ?? []).length === 0 ? (
        <EmptyState />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {(ideas ?? []).map((i) => (
            <IdeaCard key={i.id} idea={i} onTagClick={(t) => setActiveTag(t)} />
          ))}
        </div>
      )}
    </div>
  );
}

function EmptyState() {
  return (
    <Card className="flex flex-col items-center gap-3 py-12 text-center">
      <div className="grid h-12 w-12 place-items-center rounded-full bg-plos-ideas/15 text-plos-ideas">
        <Lightbulb className="h-5 w-5" />
      </div>
      <div>
        <p className="font-medium">No ideas yet</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Use the box above to start a brain dump.
        </p>
      </div>
    </Card>
  );
}

function IdeaCard({ idea, onTagClick }: { idea: IdeaItem; onTagClick: (t: string) => void }) {
  const upd = useUpdateIdea(idea.id);
  const del = useDeleteIdea();
  const isArchived = !!idea.archivedAt;

  async function toggleArchive() {
    try {
      await upd.mutateAsync({ archived: !isArchived });
      toast.success(isArchived ? "Restored" : "Archived");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    }
  }
  async function onDelete() {
    if (!confirm("Delete this idea?")) return;
    try {
      await del.mutateAsync(idea.id);
      toast.success("Deleted");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    }
  }

  return (
    <Card className={cn("group relative flex flex-col gap-3 p-4", isArchived && "opacity-60")}>
      <p className="text-sm leading-relaxed whitespace-pre-wrap">{idea.content}</p>
      <div className="mt-auto flex items-end justify-between gap-2">
        <div className="flex flex-wrap gap-1">
          {idea.tags.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => onTagClick(t)}
              className="text-[11px] rounded-md bg-surface-sunken px-1.5 py-0.5 text-muted-foreground hover:text-foreground"
            >
              #{t}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
          <Button
            size="icon"
            variant="ghost"
            className="h-7 w-7"
            onClick={toggleArchive}
            title={isArchived ? "Restore" : "Archive"}
          >
            <Archive className="h-3.5 w-3.5" />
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
      <div className="text-[11px] text-muted-foreground">{formatDate(idea.createdAt)}</div>
    </Card>
  );
}
