"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Pin,
  PinOff,
  Trash2,
  Plus,
  Brain,
  Star,
  Search,
  X,
  Pencil,
  Check,
  Loader2,
} from "lucide-react";
import {
  useMemories,
  useCreateMemory,
  useUpdateMemory,
  useDeleteMemory,
  type AiMemory,
  type AiMemoryKind,
} from "@/hooks/useMemory";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const KINDS: AiMemoryKind[] = ["FACT", "PREFERENCE", "CONTEXT", "GOAL"];

const KIND_META: Record<
  AiMemoryKind,
  { label: string; variant: "default" | "secondary" | "outline" }
> = {
  FACT: { label: "fact", variant: "outline" },
  PREFERENCE: { label: "preference", variant: "secondary" },
  CONTEXT: { label: "context", variant: "outline" },
  GOAL: { label: "goal", variant: "outline" },
};

function SalienceBar({
  value,
  onChange,
  interactive,
}: {
  value: number;
  onChange?: (n: number) => void;
  interactive?: boolean;
}) {
  return (
    <div
      className="inline-flex items-center gap-0.5"
      title={`Salience ${value}/5`}
      role={interactive ? "radiogroup" : undefined}
      aria-label={interactive ? "Salience" : undefined}
    >
      {[1, 2, 3, 4, 5].map((i) =>
        interactive ? (
          <button
            key={i}
            type="button"
            role="radio"
            aria-checked={i === value}
            onClick={() => onChange?.(i)}
            className="rounded p-0.5 hover:bg-surface-sunken"
            title={`Set salience to ${i}`}
          >
            <Star
              className={cn(
                "h-3.5 w-3.5 transition-colors",
                i <= value ? "fill-primary text-primary" : "text-muted-foreground/40",
              )}
            />
          </button>
        ) : (
          <Star
            key={i}
            className={cn(
              "h-3 w-3",
              i <= value ? "fill-primary text-primary" : "text-muted-foreground/30",
            )}
          />
        ),
      )}
    </div>
  );
}

function CreateForm({ onCreated }: { onCreated: () => void }) {
  const [content, setContent] = useState("");
  const [kind, setKind] = useState<AiMemoryKind>("FACT");
  const [salience, setSalience] = useState(3);
  const createMut = useCreateMemory();

  async function submit() {
    const c = content.trim();
    if (!c) return;
    try {
      await createMut.mutateAsync({
        content: c,
        kind,
        salience,
        source: "MANUAL",
        pinned: false,
      });
      setContent("");
      toast.success("Memory added");
      onCreated();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    }
  }

  return (
    <div className="space-y-2">
      <Input
        placeholder="Something the AI should remember about you…"
        value={content}
        onChange={(e) => setContent(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit();
        }}
      />
      <div className="flex flex-wrap gap-2">
        <Select
          value={kind}
          onChange={(e) => setKind(e.target.value as AiMemoryKind)}
          className="h-9 w-36"
        >
          {KINDS.map((k) => (
            <option key={k} value={k}>
              {k.toLowerCase()}
            </option>
          ))}
        </Select>
        <Select
          value={String(salience)}
          onChange={(e) => setSalience(Number(e.target.value))}
          className="h-9 w-32"
        >
          {[1, 2, 3, 4, 5].map((n) => (
            <option key={n} value={n}>
              salience {n}
            </option>
          ))}
        </Select>
        <Button
          onClick={submit}
          disabled={!content.trim() || createMut.isPending}
          size="sm"
          className="ml-auto gap-1"
        >
          <Plus className="h-3.5 w-3.5" />
          Add
        </Button>
      </div>
    </div>
  );
}

function MemoryRow({ memory }: { memory: AiMemory }) {
  const updateMut = useUpdateMemory();
  const deleteMut = useDeleteMemory();
  const meta = KIND_META[memory.kind];

  const [editing, setEditing] = useState(false);
  const [draftContent, setDraftContent] = useState(memory.content);
  const [draftSalience, setDraftSalience] = useState(memory.salience);

  // Resync draft if the row mutates while not in edit mode (e.g. pin toggle).
  useEffect(() => {
    if (!editing) {
      setDraftContent(memory.content);
      setDraftSalience(memory.salience);
    }
  }, [memory.content, memory.salience, editing]);

  function startEdit() {
    setDraftContent(memory.content);
    setDraftSalience(memory.salience);
    setEditing(true);
  }

  function cancelEdit() {
    setEditing(false);
    setDraftContent(memory.content);
    setDraftSalience(memory.salience);
  }

  async function commitEdit() {
    const trimmed = draftContent.trim();
    if (!trimmed) {
      toast.error("Memory cannot be empty");
      return;
    }
    if (trimmed === memory.content && draftSalience === memory.salience) {
      setEditing(false);
      return;
    }
    try {
      await updateMut.mutateAsync({
        id: memory.id,
        content: trimmed,
        salience: draftSalience,
      });
      setEditing(false);
      toast.success("Memory updated");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    }
  }

  return (
    <div className="flex items-start gap-2 rounded-md border border-border bg-card/40 px-3 py-2">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <Badge variant={meta.variant} className="text-[10px]">
            {meta.label}
          </Badge>
          <SalienceBar
            value={editing ? draftSalience : memory.salience}
            interactive={editing}
            onChange={editing ? setDraftSalience : undefined}
          />
          <span className="text-[10px]">· source: {memory.source.toLowerCase()}</span>
          {memory.useCount > 0 && <span className="text-[10px]">· used {memory.useCount}×</span>}
        </div>
        {editing ? (
          <Textarea
            autoFocus
            value={draftContent}
            onChange={(e) => setDraftContent(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) commitEdit();
              if (e.key === "Escape") cancelEdit();
            }}
            rows={2}
            className="mt-1.5 min-h-[60px] text-sm"
          />
        ) : (
          <div className="mt-1 wrap-break-word text-sm">{memory.content}</div>
        )}
      </div>
      {editing ? (
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            onClick={commitEdit}
            disabled={updateMut.isPending}
            className="rounded p-1.5 text-primary hover:bg-primary/15 disabled:opacity-50"
            title="Save (Cmd/Ctrl+Enter)"
          >
            {updateMut.isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Check className="h-3.5 w-3.5" />
            )}
          </button>
          <button
            onClick={cancelEdit}
            className="rounded p-1.5 hover:bg-surface-sunken"
            title="Cancel (Esc)"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : (
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            onClick={startEdit}
            className="rounded p-1.5 hover:bg-surface-sunken"
            title="Edit"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => updateMut.mutate({ id: memory.id, pinned: !memory.pinned })}
            className="rounded p-1.5 hover:bg-surface-sunken"
            title={memory.pinned ? "Unpin" : "Pin"}
          >
            {memory.pinned ? (
              <PinOff className="h-3.5 w-3.5 text-primary" />
            ) : (
              <Pin className="h-3.5 w-3.5" />
            )}
          </button>
          <button
            onClick={() => {
              if (confirm("Delete this memory?")) deleteMut.mutate(memory.id);
            }}
            className="rounded p-1.5 hover:bg-destructive/20 hover:text-destructive"
            title="Delete"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

// ─── Filter chips ──────────────────────────────────────────────────────────

function FilterChip({
  active,
  label,
  count,
  onClick,
}: {
  active: boolean;
  label: string;
  count?: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] transition-colors",
        active
          ? "border-primary bg-primary text-primary-foreground"
          : "border-border bg-card/40 text-foreground/80 hover:bg-surface-sunken",
      )}
    >
      <span>{label}</span>
      {typeof count === "number" && (
        <span
          className={cn(
            "rounded-full px-1 text-[10px] tabular-nums",
            active ? "bg-primary-foreground/20 text-primary-foreground" : "text-muted-foreground",
          )}
        >
          {count}
        </span>
      )}
    </button>
  );
}

// ─── Main ──────────────────────────────────────────────────────────────────

export function MemorySection() {
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [activeKind, setActiveKind] = useState<AiMemoryKind | null>(null);

  // Debounce the search query so we don't refetch on every keystroke.
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(query.trim()), 200);
    return () => clearTimeout(t);
  }, [query]);

  // We fetch the unfiltered list for the chip counts, and the filtered list
  // for display. The fetcher cache de-dupes identical queries.
  const allQuery = useMemories();
  const filteredQuery = useMemories({
    kind: activeKind ?? undefined,
    q: debouncedQuery || undefined,
  });

  const memories = filteredQuery.data ?? [];
  const all = allQuery.data ?? [];

  const counts = useMemo(() => {
    const c: Record<AiMemoryKind | "all", number> = {
      all: all.length,
      FACT: 0,
      PREFERENCE: 0,
      CONTEXT: 0,
      GOAL: 0,
    };
    for (const m of all) c[m.kind] += 1;
    return c;
  }, [all]);

  const isLoading = filteredQuery.isLoading || allQuery.isLoading;
  const filtersActive = Boolean(activeKind || debouncedQuery);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Brain className="h-4 w-4" />
          AI Memory
        </CardTitle>
        <CardDescription>
          Long-term facts the AI uses to personalise replies. The chat injects the most salient +
          pinned memories into every turn. The AI can add to this list via the chat (with the{" "}
          <code>remember</code> action); you can add, edit, pin, and delete entries here.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <CreateForm
          onCreated={() => {
            /* invalidated by mutation */
          }}
        />

        {/* Search + filter chips */}
        <div className="space-y-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search memories…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="h-9 pl-8 pr-8"
            />
            {query && (
              <button
                onClick={() => setQuery("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:bg-surface-sunken"
                title="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            <FilterChip
              active={activeKind === null}
              label="all"
              count={counts.all}
              onClick={() => setActiveKind(null)}
            />
            {KINDS.map((k) => (
              <FilterChip
                key={k}
                active={activeKind === k}
                label={KIND_META[k].label}
                count={counts[k]}
                onClick={() => setActiveKind(activeKind === k ? null : k)}
              />
            ))}
          </div>
        </div>

        {/* Results */}
        <div className="space-y-1.5">
          {isLoading ? (
            <div className="flex items-center gap-2 px-1 py-2 text-xs text-muted-foreground">
              <Loader2 className="h-3 w-3 animate-spin" /> Loading…
            </div>
          ) : memories.length === 0 ? (
            <div className="rounded-md border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
              {filtersActive ? (
                <>
                  No memories match the current filter.
                  <div className="mt-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setQuery("");
                        setActiveKind(null);
                      }}
                    >
                      Clear filters
                    </Button>
                  </div>
                </>
              ) : (
                <>
                  No memories yet. Tell the AI something about yourself in chat, or add one above.
                </>
              )}
            </div>
          ) : (
            memories.map((m) => <MemoryRow key={m.id} memory={m} />)
          )}
        </div>
      </CardContent>
    </Card>
  );
}
