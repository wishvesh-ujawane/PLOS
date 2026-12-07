"use client";

import type { Priority } from "@/lib/validations/task";
import { Badge } from "@/components/ui/badge";

const PRIORITY_META: Record<
  Priority,
  { label: string; variant: "danger" | "warning" | "default" | "muted" }
> = {
  P1: { label: "P1", variant: "danger" },
  P2: { label: "P2", variant: "warning" },
  P3: { label: "P3", variant: "default" },
  P4: { label: "P4", variant: "muted" },
};

export function PriorityBadge({ priority }: { priority: Priority }) {
  const meta = PRIORITY_META[priority];
  return <Badge variant={meta.variant}>{meta.label}</Badge>;
}

export const PRIORITY_OPTIONS: Priority[] = ["P1", "P2", "P3", "P4"];
