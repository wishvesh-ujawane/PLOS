import { useQueryClient } from "@tanstack/react-query";
import { randomUUID } from "expo-crypto";
import * as DocumentPicker from "expo-document-picker";
import { useEffect, useRef, useState } from "react";
import { ATTACHMENT_TYPES } from "@/lib/validations/attachment";
import { useCreateRequest } from "~/features/shared/use-create-request";
import { readableSize, readFile, removeCopy } from "~/lib/store/temp-files";
import { useApi } from "~/lib/sync/provider";
import { checkFiles, type CaptureFile, type RefusedFile } from "./files";
import { INBOX_KEY } from "./hooks";
import { inboxItemSchema } from "./schemas";
import { uploadAttachment } from "./upload";

export interface FileRow extends CaptureFile {
  /** `saved` only once the server has answered that it has the file. */
  status: "ready" | "uploading" | "saved" | "failed";
  reason?: string | undefined;
  maybeSaved?: boolean | undefined;
}

export interface SharedFiles {
  files: CaptureFile[];
  refused: RefusedFile[];
}

/** How an upload run ended: everything kept, something not, or the sheet was closed. */
export type UploadEnd = "saved" | "failed" | "closed";

const ready = (file: CaptureFile): FileRow => ({ ...file, status: "ready" });

/**
 * The files of one capture (DESIGN §17.7): choosing them, creating the item and uploading
 * to it. Held in memory only, so nothing kept on the phone can call a file saved.
 */
export function useFileCapture(shared: SharedFiles | undefined) {
  const api = useApi();
  const create = useCreateRequest();
  const client = useQueryClient();
  const [rows, setRows] = useState<FileRow[]>(() => (shared?.files ?? []).map(ready));
  const [refused, setRefused] = useState<RefusedFile[]>(() => shared?.refused ?? []);
  const [itemId, setItemId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [picking, setPicking] = useState(false);
  const claimed = useRef(new Set<string>());
  /** Aborted when the sheet closes; the next capture gets a new one. */
  const session = useRef<AbortController | null>(null);

  useEffect(() => () => session.current?.abort(), []);

  const patch = (uri: string, change: Partial<FileRow>) =>
    setRows((all) => all.map((row) => (row.uri === uri ? { ...row, ...change } : row)));

  const refresh = () => void client.invalidateQueries({ queryKey: INBOX_KEY });

  /** One after the other, so progress is easy to follow. */
  async function upload(id: string, list: readonly FileRow[]): Promise<UploadEnd> {
    session.current ??= new AbortController();
    const { signal } = session.current;
    let end: UploadEnd = "saved";
    for (const row of list) {
      patch(row.uri, { status: "uploading", reason: undefined });
      const outcome = await uploadAttachment({ api, read: readFile, uuid: randomUUID }, id, row, {
        maybeSaved: row.maybeSaved ?? false,
        claimed: claimed.current,
        signal,
      });
      if (signal.aborted) return "closed";
      if (outcome.status === "saved") {
        claimed.current.add(outcome.attachmentId);
        removeCopy(row.uri);
        patch(row.uri, { status: "saved" });
      } else {
        end = "failed";
        patch(row.uri, {
          status: "failed",
          reason: outcome.reason,
          maybeSaved: outcome.maybeSaved,
        });
      }
    }
    refresh();
    return end;
  }

  /** Creates the item, then uploads the files to it. Throws when the item wasn't saved. */
  async function save(content: string): Promise<UploadEnd> {
    setCreating(true);
    let id: string;
    try {
      id = (await create("/api/inbox", { content }, inboxItemSchema)).data.id;
    } finally {
      setCreating(false);
    }
    setItemId(id);
    setRefused([]);
    refresh();
    return upload(id, rows);
  }

  async function retry(row: FileRow): Promise<UploadEnd> {
    if (!itemId) return "failed";
    const end = await upload(itemId, [row]);
    const others = rows.some((other) => other.uri !== row.uri && other.status !== "saved");
    return end === "saved" && others ? "failed" : end;
  }

  async function add(): Promise<void> {
    setPicking(true);
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: [...ATTACHMENT_TYPES],
        multiple: true,
        copyToCacheDirectory: true,
      });
      if (picked.canceled) return;
      const checked = checkFiles(
        picked.assets.map((asset) => ({
          uri: asset.uri,
          name: asset.name,
          mimeType: asset.mimeType ?? null,
          size: asset.size ?? readableSize(asset.uri),
        })),
        rows.length,
      );
      setRows((all) => [...all, ...checked.files.map(ready)]);
      setRefused(checked.refused);
      checked.refused.forEach((file) => removeCopy(file.uri));
    } finally {
      setPicking(false);
    }
  }

  const remove = (row: FileRow) => {
    removeCopy(row.uri);
    setRows((all) => all.filter((other) => other.uri !== row.uri));
  };

  /** The sheet closed: stop uploading and delete the copies. */
  function clear(): void {
    session.current?.abort();
    session.current = null;
    claimed.current = new Set();
    // Not in a state updater: a shared sheet is gone before React would run it.
    rows.forEach((row) => removeCopy(row.uri));
    // Closed part-way: the list should show what the server has by now.
    if (itemId) refresh();
    setRows([]);
    setRefused([]);
    setItemId(null);
  }

  return {
    rows,
    refused,
    /** The item exists on the server; its files may still be on their way. */
    saved: itemId !== null,
    creating,
    picking,
    uploading: rows.some((row) => row.status === "uploading"),
    unsaved: rows.filter((row) => row.status !== "saved").length,
    add,
    remove,
    save,
    retry,
    clear,
  };
}
