"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { BLOCK_KINDS, BLOCK_KIND_META } from "./kindMeta";
import { useReplanDay } from "@/hooks/useTimeBlocks";
import { minToHHMM, hhmmToMin } from "@/lib/planning/timeBlocks";
import type { BlockKind } from "@/lib/validations/timeBlock";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  date: string;
}

export function ReplanDialog({ open, onOpenChange, date }: Props) {
  const replan = useReplanDay();
  const [title, setTitle] = useState("Out with friends");
  const [startMin, setStartMin] = useState(15 * 60);
  const [endMin, setEndMin] = useState(18 * 60);
  const [kind, setKind] = useState<BlockKind>("PERSONAL");
  const [notes, setNotes] = useState("");

  async function handleApply() {
    if (endMin <= startMin) {
      toast.error("End time must be after start time");
      return;
    }
    try {
      const res = await replan.mutateAsync({
        date,
        busy: { title, startMin, endMin, kind, notes: notes || undefined },
      });
      toast.success(`Re-planned — ${res.shifted} shifted, ${res.dropped} need attention`);
      onOpenChange(false);
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Re-plan the day"
      description="Tell PLOS what came up. Flex blocks will shift around it; locked blocks stay put."
    >
      <div className="space-y-3">
        <div>
          <Label htmlFor="rp-title">What came up?</Label>
          <Input id="rp-title" value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="rp-start">From</Label>
            <Input
              id="rp-start"
              type="time"
              value={minToHHMM(startMin)}
              onChange={(e) => setStartMin(hhmmToMin(e.target.value))}
            />
          </div>
          <div>
            <Label htmlFor="rp-end">To</Label>
            <Input
              id="rp-end"
              type="time"
              value={minToHHMM(endMin)}
              onChange={(e) => setEndMin(hhmmToMin(e.target.value))}
            />
          </div>
        </div>
        <div>
          <Label htmlFor="rp-kind">Kind</Label>
          <Select id="rp-kind" value={kind} onChange={(e) => setKind(e.target.value as BlockKind)}>
            {BLOCK_KINDS.map((k) => (
              <option key={k} value={k}>
                {BLOCK_KIND_META[k].label}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="rp-notes">Notes (optional)</Label>
          <Textarea
            id="rp-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" onClick={handleApply} disabled={replan.isPending}>
            {replan.isPending ? "Re-planning…" : "Apply"}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
