"use client";

import { useState, useEffect } from "react";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { BLOCK_KINDS, BLOCK_KIND_META } from "./kindMeta";
import { useTemplate, useUpsertTemplate, type WorkMode } from "@/hooks/useTimeBlocks";
import { DEFAULT_TEMPLATES, minToHHMM, hhmmToMin } from "@/lib/planning/timeBlocks";
import type { BlockKind, TemplateSlot } from "@/lib/validations/timeBlock";

interface Props {
  workMode: WorkMode;
}

export function TemplateEditor({ workMode }: Props) {
  const { data, isLoading } = useTemplate(workMode);
  const upsert = useUpsertTemplate();
  const [slots, setSlots] = useState<TemplateSlot[]>([]);

  useEffect(() => {
    if (data?.slots) setSlots(data.slots);
  }, [data]);

  function update(idx: number, patch: Partial<TemplateSlot>) {
    setSlots((s) => s.map((slot, i) => (i === idx ? { ...slot, ...patch } : slot)));
  }
  function remove(idx: number) {
    setSlots((s) => s.filter((_, i) => i !== idx));
  }
  function add() {
    const last = slots[slots.length - 1];
    const start = last ? last.endMin : 9 * 60;
    setSlots((s) => [
      ...s,
      {
        id: crypto.randomUUID(),
        title: "New slot",
        startMin: start,
        endMin: start + 60,
        kind: "DEEP_WORK",
        flex: true,
      },
    ]);
  }
  function reset() {
    setSlots(DEFAULT_TEMPLATES[workMode]);
  }
  async function save() {
    try {
      await upsert.mutateAsync({ workMode, slots, isDefault: true });
      toast.success(`${workMode} template saved`);
    } catch (e) {
      toast.error((e as Error).message, { duration: 8000 });
    }
  }

  if (isLoading) return <div className="text-sm text-muted-foreground">Loading template…</div>;

  return (
    <Card className="space-y-3 p-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold">{workMode} template</h3>
          <p className="text-xs text-muted-foreground">
            These slots are materialised when you tap “Apply template”.
          </p>
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" onClick={reset}>
            Reset
          </Button>
          <Button type="button" size="sm" onClick={save} disabled={upsert.isPending}>
            {upsert.isPending ? "Saving…" : "Save"}
          </Button>
        </div>
      </div>

      <div className="space-y-2">
        {slots.map((slot, idx) => (
          <div
            key={slot.id}
            className="grid grid-cols-12 items-end gap-2 rounded-md border border-border/60 bg-card/40 p-2"
          >
            <div className="col-span-4">
              <Label className="text-[10px] uppercase">Title</Label>
              <Input value={slot.title} onChange={(e) => update(idx, { title: e.target.value })} />
            </div>
            <div className="col-span-2">
              <Label className="text-[10px] uppercase">Start</Label>
              <Input
                type="time"
                value={minToHHMM(slot.startMin)}
                onChange={(e) => update(idx, { startMin: hhmmToMin(e.target.value) })}
              />
            </div>
            <div className="col-span-2">
              <Label className="text-[10px] uppercase">End</Label>
              <Input
                type="time"
                value={minToHHMM(slot.endMin)}
                onChange={(e) => update(idx, { endMin: hhmmToMin(e.target.value) })}
              />
            </div>
            <div className="col-span-3">
              <Label className="text-[10px] uppercase">Kind</Label>
              <Select
                value={slot.kind}
                onChange={(e) => update(idx, { kind: e.target.value as BlockKind })}
              >
                {BLOCK_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {BLOCK_KIND_META[k].label}
                  </option>
                ))}
              </Select>
            </div>
            <div className="col-span-1 flex items-center justify-end pb-1">
              <button
                type="button"
                onClick={() => remove(idx)}
                className="rounded p-1.5 text-muted-foreground hover:bg-surface-sunken hover:text-foreground"
                aria-label="Remove slot"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
            <div className="col-span-12 flex gap-3 text-[11px] text-muted-foreground">
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={slot.flex}
                  onChange={(e) => update(idx, { flex: e.target.checked })}
                />
                Flex (AI can move)
              </label>
            </div>
          </div>
        ))}
        <Button type="button" variant="outline" size="sm" onClick={add} className="w-full">
          <Plus className="mr-1.5 h-3.5 w-3.5" /> Add slot
        </Button>
      </div>
    </Card>
  );
}
