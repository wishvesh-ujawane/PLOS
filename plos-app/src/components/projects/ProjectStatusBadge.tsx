import { Badge } from "@/components/ui/badge";
import type { ProjectStatus } from "@/hooks/useProjects";

const map: Record<
  ProjectStatus,
  { label: string; variant: "success" | "warning" | "muted" | "danger" }
> = {
  ACTIVE: { label: "Active", variant: "success" },
  PAUSED: { label: "Paused", variant: "warning" },
  ARCHIVED: { label: "Archived", variant: "muted" },
  ABANDONED: { label: "Abandoned", variant: "danger" },
};

export function ProjectStatusBadge({ status }: { status: ProjectStatus }) {
  const cfg = map[status];
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}
