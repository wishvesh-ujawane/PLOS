"use client";

import * as React from "react";
import { MoreHorizontal, Pin } from "lucide-react";
import type { UseQueryResult } from "@tanstack/react-query";
import { QueryRegion } from "@/components/layout/RegionBoundary";
import { Button } from "@/components/ui/button";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { EmptyState } from "@/components/ui/states";
import { notify } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { ApiError } from "@/lib/query";
import { useSessionMutations, type ChatSession } from "./use-chat";

/** Open chats, pinned first; each has Pin, Rename, Archive and Delete. */
export function SessionList({
  sessions,
  selectedId,
  onSelect,
  onDeleted,
}: {
  sessions: UseQueryResult<ChatSession[]>;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onDeleted: (id: string) => void;
}) {
  const { update, remove } = useSessionMutations();
  const [renaming, setRenaming] = React.useState<ChatSession | null>(null);
  const [title, setTitle] = React.useState("");
  const [deleting, setDeleting] = React.useState<ChatSession | null>(null);

  const change = async (
    id: string,
    input: Parameters<typeof update.mutateAsync>[0]["input"],
    done: string,
  ) => {
    try {
      await update.mutateAsync({ id, input });
      notify(done);
      return true;
    } catch (err) {
      notify(err instanceof ApiError ? err.message : "Couldn't save. Try again.");
      return false;
    }
  };

  return (
    <>
      <QueryRegion
        query={sessions}
        loadingLabel="Loading chats"
        isEmpty={(data) => data.length === 0}
        empty={<EmptyState title="No chats yet." description="Start one with New chat." />}
      >
        {(data) => (
          <ul className="space-y-1" aria-label="Chats" data-split-rows>
            {data.map((s) => (
              <li key={s.id} className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onSelect(s.id)}
                  aria-current={s.id === selectedId ? "true" : undefined}
                  className={cn(
                    "flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-md px-3 text-left text-body tablet:min-h-9",
                    s.id === selectedId
                      ? "bg-accent-soft font-semibold text-ink"
                      : "text-ink hover:bg-surface-sunken",
                  )}
                >
                  {s.pinned ? (
                    <Pin aria-label="Pinned" className="size-3.5 shrink-0 text-ink-muted" />
                  ) : null}
                  <span className="truncate">{s.title}</span>
                </button>
                <Menu>
                  <MenuTrigger asChild>
                    <Button variant="ghost" size="icon-sm" aria-label={`More for '${s.title}'`}>
                      <MoreHorizontal aria-hidden="true" />
                    </Button>
                  </MenuTrigger>
                  <MenuContent>
                    <MenuItem
                      onSelect={() =>
                        void change(s.id, { pinned: !s.pinned }, s.pinned ? "Unpinned" : "Pinned")
                      }
                    >
                      {s.pinned ? "Unpin" : "Pin"}
                    </MenuItem>
                    <MenuItem
                      onSelect={() => {
                        setRenaming(s);
                        setTitle(s.title);
                      }}
                    >
                      Rename
                    </MenuItem>
                    <MenuItem
                      onSelect={() =>
                        void change(s.id, { archived: true }, "Chat archived").then(
                          (ok) => ok && onDeleted(s.id),
                        )
                      }
                    >
                      Archive
                    </MenuItem>
                    <MenuSeparator />
                    <MenuItem onSelect={() => setDeleting(s)}>Delete</MenuItem>
                  </MenuContent>
                </Menu>
              </li>
            ))}
          </ul>
        )}
      </QueryRegion>

      <Dialog
        open={renaming !== null}
        onOpenChange={(open) => !open && setRenaming(null)}
        title="Rename chat"
        dirty={renaming !== null && title !== renaming.title}
        footer={
          <>
            <Button variant="secondary" onClick={() => setRenaming(null)}>
              Cancel
            </Button>
            <Button
              loading={update.isPending}
              onClick={async () => {
                if (!renaming || !title.trim()) return;
                if (await change(renaming.id, { title: title.trim() }, "Chat renamed"))
                  setRenaming(null);
              }}
            >
              Save
            </Button>
          </>
        }
      >
        <Field label="Title">
          {(p) => (
            <Input {...p} value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} />
          )}
        </Field>
      </Dialog>

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Delete this chat?"
        description="Its messages are deleted. Tasks and goals it created stay."
        confirmLabel="Delete"
        loading={remove.isPending}
        onConfirm={() => {
          if (!deleting) return;
          const id = deleting.id;
          remove.mutate(id, {
            onSuccess: () => {
              notify("Chat deleted");
              setDeleting(null);
              onDeleted(id);
            },
            onError: (err) =>
              notify(err instanceof ApiError ? err.message : "Couldn't delete. Try again."),
          });
        }}
      />
    </>
  );
}
