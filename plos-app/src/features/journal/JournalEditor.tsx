"use client";

import * as React from "react";
import { EditorContent, useEditor, type JSONContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Bold, Italic, List } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useUnsavedGuard } from "@/components/ui/use-unsaved-guard";
import { keepBoth, type TiptapDoc } from "@/lib/tiptap";
import { SaveStatus } from "./SaveStatus";
import { JOURNAL_KEY, useAutosave, type JournalEntry } from "./use-journal";

/**
 * The rich-text journal for one day (PRD FR-JRN-02). Its own module so the
 * editor (Tiptap/ProseMirror, the largest library in the app) loads after the
 * rest of the Journal page instead of with it.
 */
export function JournalCard({ date, journal }: { date: string; journal: JournalEntry | null }) {
  const save = useAutosave<{ contentJson: TiptapDoc }, JournalEntry>(
    `/api/journal/${date}`,
    [...JOURNAL_KEY, "doc", date],
    journal?.updatedAt ?? null,
    (other, mine) => ({
      contentJson: keepBoth(other.contentJson as TiptapDoc, mine.contentJson),
    }),
  );
  useUnsavedGuard(save.state === "conflict" || save.state === "error");
  const editor = useEditor({
    extensions: [StarterKit.configure({ heading: { levels: [2, 3] } })],
    content: (journal?.contentJson as JSONContent | undefined) ?? "",
    immediatelyRender: false,
    editorProps: {
      attributes: {
        "aria-label": "Journal",
        "aria-multiline": "true",
        role: "textbox",
        class:
          "min-h-40 rounded-md border border-line-strong bg-surface p-3 text-body focus:outline-2 focus:outline-accent [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5",
      },
    },
    // The editor's own output always has the document shape the server checks.
    onUpdate: ({ editor: e }) => save.schedule({ contentJson: e.getJSON() as TiptapDoc }),
  });

  // Changed on another device, and nothing here is unsent: show it.
  const { adopt } = save;
  React.useEffect(() => {
    if (editor && adopt(journal?.updatedAt)) {
      editor.commands.setContent(journal?.contentJson as JSONContent, { emitUpdate: false });
    }
  }, [adopt, editor, journal]);

  const tool = (label: string, icon: React.ReactNode, active: boolean, run: () => void) => (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label={label}
      aria-pressed={active}
      onClick={run}
      className={active ? "bg-surface-sunken" : undefined}
    >
      {icon}
    </Button>
  );

  return (
    <Card as="section" aria-labelledby="journal-card">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle as="h2" id="journal-card">
          Journal
        </CardTitle>
        <SaveStatus
          state={save.state}
          keepLabel="Keep both"
          onKeepMine={async () => {
            const result = await save.keepMine();
            if (result) {
              editor?.commands.setContent(result.kept.contentJson as JSONContent, {
                emitUpdate: false,
              });
            }
          }}
          onUseOther={async () => {
            const other = await save.useOther();
            editor?.commands.setContent((other?.contentJson as JSONContent | undefined) ?? "", {
              emitUpdate: false,
            });
          }}
        />
      </CardHeader>
      <CardContent className="space-y-2">
        <div role="toolbar" aria-label="Formatting" className="flex gap-1">
          {tool("Bold", <Bold aria-hidden="true" />, !!editor?.isActive("bold"), () =>
            editor?.chain().focus().toggleBold().run(),
          )}
          {tool("Italic", <Italic aria-hidden="true" />, !!editor?.isActive("italic"), () =>
            editor?.chain().focus().toggleItalic().run(),
          )}
          {tool(
            "Bulleted list",
            <List aria-hidden="true" />,
            !!editor?.isActive("bulletList"),
            () => editor?.chain().focus().toggleBulletList().run(),
          )}
        </div>
        <EditorContent editor={editor} />
      </CardContent>
    </Card>
  );
}
