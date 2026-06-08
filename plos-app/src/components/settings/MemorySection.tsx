"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Pin, PinOff, Trash2, Plus, Brain, Star } from "lucide-react";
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
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

const KINDS: AiMemoryKind[] = ["FACT", "PREFERENCE", "CONTEXT", "GOAL"];

const KIND_META: Record<AiMemoryKind, { label: string; variant: "default" | "secondary" | "outline" }> = {
  FACT: { label: "fact", variant: "outline" },
  PREFERENCE: { label: "preference", variant: "secondary" },
  CONTEXT: { label: "context", variant: "outline" },
  GOAL: { label: "goal", variant: "outline" },
};

function SalienceBar({ value }: { value: number }) {
  return (
    <div className="flex items-center gap-0.5" title={`Salience ${value}/5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star
          key={i}
          className={cn(
            "h-3 w-3",
            i <= value
              ? "fill-primary text-primary"
              : "text-muted-foreground/30",
          )}
        />
      ))}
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
      <div className="flex gap-2">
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
        <div className="ml-auto" />
        <Button
          onClick={submit}
          disabled={!content.trim() || createMut.isPending}
          size="sm"
          className="gap-1"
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

  return (
    <div className="flex items-start gap-2 rounded-md border border-border bg-card/40 px-3 py-2">
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Badge variant={meta.variant} className="text-[10px]">
            {meta.label}
          </Badge>
          <SalienceBar value={memory.salience} />
          <span className="text-[10px]">· source: {memory.source.toLowerCase()}</span>
          {memory.useCount > 0 && (
            <span className="text-[10px]">· used {memory.useCount}×</span>
          )}
        </div>
        <div className="mt-1 break-words text-sm">{memory.content}</div>
      </div>
      <button
        onClick={() =>
          updateMut.mutate({ id: memory.id, pinned: !memory.pinned })
        }
        className="rounded p-1.5 hover:bg-accent"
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
  );
}

export function MemorySection() {
  const { data: memories = [], isLoading } = useMemories();

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Brain className="h-4 w-4" />
          AI Memory
        </CardTitle>
        <CardDescription>
          Long-term facts the AI uses to personalise replies. The chat injects
          the most salient + pinned memories into every turn. The AI can add to
          this list via the chat (with the <code>remember</code> action); you
          can add, pin, and delete entries here.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <CreateForm onCreated={() => { /* invalidated by mutation */ }} />
        <div className="space-y-1.5">
          {isLoading ? (
            <div className="text-xs text-muted-foreground">Loading…</div>
          ) : memories.length === 0 ? (
            <div className="rounded-md border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
              No memories yet. Tell the AI something about yourself in chat, or
              add one above.
            </div>
          ) : (
            memories.map((m) => <MemoryRow key={m.id} memory={m} />)
          )}
        </div>
      </CardContent>
    </Card>
  );
}
