"use client";

import { useState, useEffect } from "react";
import { toast } from "sonner";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { BLOCK_KIND_META, BLOCK_KINDS } from "./kindMeta";
import {
  useCreateTimeBlock,
  useUpdateTimeBlock,
  useDeleteTimeBlock,
  type TimeBlockItem,
} from "@/hooks/useTimeBlocks";
import type { BlockKind } from "@/lib/validations/timeBlock";
import { minToHHMM, hhmmToMin } from "@/lib/planning/timeBlocks";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  date: string; // YYYY-MM-DD
  block?: TimeBlockItem | null;
  defaultStartMin?: number;
}

export function BlockEditDialog({ open, onOpenChange, date, block, defaultStartMin }: Props) {
  const isEdit = !!block;
  const create = useCreateTimeBlock();
  const update = useUpdateTimeBlock(block?.id ?? "");
  const del = useDeleteTimeBlock();

  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<BlockKind>("DEEP_WORK");
  const [startMin, setStartMin] = useState(9 * 60);
  const [endMin, setEndMin] = useState(10 * 60);
  const [notes, setNotes] = useState("");
  const [flex, setFlex] = useState(true);
  const [locked, setLocked] = useState(false);
  const [completed, setCompleted] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (block) {
      setTitle(block.title);
      setKind(block.kind);
      setStartMin(block.startMin);
      setEndMin(block.endMin);
      setNotes(block.notes ?? "");
      setFlex(block.flex);
      setLocked(block.locked);
      setCompleted(block.completed);
    } else {
      setTitle("");
      setKind("DEEP_WORK");
      setStartMin(defaultStartMin ?? 9 * 60);
      setEndMin((defaultStartMin ?? 9 * 60) + 60);
      setNotes("");
      setFlex(true);
      setLocked(false);
      setCompleted(false);
    }
  }, [open, block, defaultStartMin]);

  async function handleSave() {
    if (!title.trim()) {
      toast.error("Title is required");
      return;
    }
    if (endMin <= startMin) {
      toast.error("End time must be after start time");
      return;
    }
    try {
      if (isEdit && block) {
        await update.mutateAsync({
          title,
          kind,
          startMin,
          endMin,
          notes: notes || null,
          flex,
          locked,
          completed,
        });
        toast.success("Block updated");
      } else {
        await create.mutateAsync({
          date,
          title,
          kind,
          startMin,
          endMin,
          notes: notes || null,
          flex,
          locked,
          completed: false,
          source: "MANUAL",
        });
        toast.success("Block added");
      }
      onOpenChange(false);
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function handleDelete() {
    if (!block) return;
    if (!confirm(`Delete "${block.title}"?`)) return;
    try {
      await del.mutateAsync(block.id);
      toast.success("Block deleted");
      onOpenChange(false);
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={isEdit ? "Edit time block" : "New time block"}
    >
      <div className="space-y-3">
        <div>
          <Label htmlFor="tb-title">Title</Label>
          <Input
            id="tb-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Deep work — Phoenix refactor"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="tb-start">Start</Label>
            <Input
              id="tb-start"
              type="time"
              value={minToHHMM(startMin)}
              onChange={(e) => setStartMin(hhmmToMin(e.target.value))}
            />
          </div>
          <div>
            <Label htmlFor="tb-end">End</Label>
            <Input
              id="tb-end"
              type="time"
              value={minToHHMM(endMin)}
              onChange={(e) => setEndMin(hhmmToMin(e.target.value))}
            />
          </div>
        </div>
        <div>
          <Label htmlFor="tb-kind">Kind</Label>
          <Select id="tb-kind" value={kind} onChange={(e) => setKind(e.target.value as BlockKind)}>
            {BLOCK_KINDS.map((k) => (
              <option key={k} value={k}>
                {BLOCK_KIND_META[k].label}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="tb-notes">Notes</Label>
          <Textarea
            id="tb-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={3}
          />
        </div>
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={flex} onChange={(e) => setFlex(e.target.checked)} />
            Flex (AI can move this)
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={locked} onChange={(e) => setLocked(e.target.checked)} />
            Locked
          </label>
          {isEdit && (
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={completed}
                onChange={(e) => setCompleted(e.target.checked)}
              />
              Completed
            </label>
          )}
        </div>
        <div className="flex justify-between gap-2 pt-2">
          <div>
            {isEdit && (
              <Button type="button" variant="ghost" onClick={handleDelete} disabled={del.isPending}>
                Delete
              </Button>
            )}
          </div>
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleSave}
              disabled={create.isPending || update.isPending}
            >
              {isEdit ? "Save" : "Create"}
            </Button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
