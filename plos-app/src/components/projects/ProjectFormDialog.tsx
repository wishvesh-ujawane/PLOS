"use client";

import { useState, useEffect } from "react";
import { toast } from "sonner";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { useCreateProject, useUpdateProject, type ProjectListItem } from "@/hooks/useProjects";
import type { ProjectCreateInput } from "@/lib/validations/project";

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  /** When provided, dialog is in edit mode. */
  project?: ProjectListItem;
}

const emptyForm: ProjectCreateInput = {
  title: "",
  description: "",
  type: "PERSONAL",
  status: "ACTIVE",
  milestones: [],
  notes: "",
  color: "",
  emoji: "",
};

export function ProjectFormDialog({ open, onOpenChange, project }: Props) {
  const isEdit = !!project;
  const [form, setForm] = useState<ProjectCreateInput>(emptyForm);
  const [milestonesText, setMilestonesText] = useState("");

  const createMut = useCreateProject();
  const updateMut = useUpdateProject(project?.id ?? "");

  useEffect(() => {
    if (open) {
      if (project) {
        setForm({
          title: project.title,
          description: project.description ?? "",
          type: project.type,
          status: project.status,
          milestones: project.milestones,
          notes: project.notes ?? "",
          color: project.color ?? "",
          emoji: project.emoji ?? "",
        });
        setMilestonesText(project.milestones.join("\n"));
      } else {
        setForm(emptyForm);
        setMilestonesText("");
      }
    }
  }, [open, project]);

  const busy = createMut.isPending || updateMut.isPending;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const milestones = milestonesText
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
    const payload: ProjectCreateInput = { ...form, milestones };
    try {
      if (isEdit && project) {
        await updateMut.mutateAsync(payload);
        toast.success("Project updated");
      } else {
        await createMut.mutateAsync(payload);
        toast.success("Project created");
      }
      onOpenChange(false);
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={isEdit ? "Edit project" : "New project"}
      description={isEdit ? "Update project details." : "Spin up a new work or personal project."}
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="title">Title</Label>
          <Input
            id="title"
            value={form.title}
            onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
            placeholder="e.g. Q3 OKR planning"
            required
            autoFocus
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="type">Type</Label>
            <Select
              id="type"
              value={form.type}
              onChange={(e) =>
                setForm((f) => ({ ...f, type: e.target.value as ProjectCreateInput["type"] }))
              }
            >
              <option value="PERSONAL">Personal</option>
              <option value="OFFICIAL">Official</option>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="status">Status</Label>
            <Select
              id="status"
              value={form.status}
              onChange={(e) =>
                setForm((f) => ({ ...f, status: e.target.value as ProjectCreateInput["status"] }))
              }
            >
              <option value="ACTIVE">Active</option>
              <option value="PAUSED">Paused</option>
              <option value="ARCHIVED">Archived</option>
              <option value="ABANDONED">Abandoned</option>
            </Select>
          </div>
        </div>

        <div className="grid grid-cols-[1fr_120px] gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="emoji">Emoji</Label>
            <Input
              id="emoji"
              value={form.emoji ?? ""}
              onChange={(e) => setForm((f) => ({ ...f, emoji: e.target.value }))}
              placeholder="🚀"
              maxLength={8}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="color">Color</Label>
            <Input
              id="color"
              type="color"
              value={form.color || "#3b82f6"}
              onChange={(e) => setForm((f) => ({ ...f, color: e.target.value }))}
              className="h-9 p-1"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="description">Description</Label>
          <Textarea
            id="description"
            value={form.description ?? ""}
            onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            placeholder="What's this project about?"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="milestones">Milestones (one per line)</Label>
          <Textarea
            id="milestones"
            value={milestonesText}
            onChange={(e) => setMilestonesText(e.target.value)}
            placeholder="Kickoff meeting&#10;MVP shipped&#10;Public launch"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? "Saving…" : isEdit ? "Save changes" : "Create project"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
