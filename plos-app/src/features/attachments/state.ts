/** The chosen files and where each one is (B-02). Pure; unit-tested. */
export type FileStatus = "preparing" | "waiting" | "uploading" | "attached" | "failed";

export interface QueuedFile {
  key: string;
  name: string;
  type: string;
  size: number;
  status: FileStatus;
  /** Of the upload, 0–100. */
  progress: number;
  error?: string;
  attachmentId?: string;
}

export interface Queue {
  files: QueuedFile[];
  /** Why chosen files were left out. */
  problems: string[];
  /** The last thing worth telling a screen reader; not every percent. */
  said: string;
}

export const EMPTY_QUEUE: Queue = { files: [], problems: [], said: "" };

type Chosen = Pick<QueuedFile, "key" | "name" | "type" | "size">;

export type QueueAction =
  | { type: "chosen"; files: Chosen[]; problems: string[] }
  | { type: "ready"; key: string; name: string; contentType: string; size: number }
  | { type: "dropped"; key: string; problem: string }
  | { type: "started"; key: string }
  | { type: "progress"; key: string; progress: number }
  | { type: "attached"; key: string; attachmentId: string }
  | { type: "failed"; key: string; error: string }
  | { type: "removed"; key: string }
  | { type: "forget"; attachmentId: string }
  | { type: "tidy" }
  | { type: "clear" };

function patch(queue: Queue, key: string, changes: Partial<QueuedFile>, said?: string): Queue {
  return {
    ...queue,
    files: queue.files.map((f) => (f.key === key ? { ...f, ...changes } : f)),
    said: said ?? queue.said,
  };
}

export function queueReducer(queue: Queue, action: QueueAction): Queue {
  if (action.type === "chosen") {
    const added = action.files.map((f) => ({ ...f, status: "preparing" as const, progress: 0 }));
    return {
      files: [...queue.files, ...added],
      problems: action.problems,
      said: added.length ? `Added ${added.map((f) => f.name).join(", ")}` : "",
    };
  }
  if (action.type === "clear") return EMPTY_QUEUE;
  if (action.type === "tidy") {
    return { ...queue, files: queue.files.filter((f) => f.status !== "attached") };
  }
  if (action.type === "forget") {
    return { ...queue, files: queue.files.filter((f) => f.attachmentId !== action.attachmentId) };
  }
  const file = queue.files.find((f) => f.key === action.key);
  if (!file) return queue;
  const without = queue.files.filter((f) => f.key !== action.key);
  switch (action.type) {
    case "ready":
      return patch(queue, file.key, {
        status: "waiting",
        name: action.name,
        type: action.contentType,
        size: action.size,
      });
    case "dropped":
      return { ...queue, files: without, problems: [...queue.problems, action.problem] };
    case "started":
      return patch(
        queue,
        file.key,
        { status: "uploading", progress: 0, error: "" },
        `Uploading ${file.name}`,
      );
    case "progress": {
      const half = file.progress < 50 && action.progress >= 50 && action.progress < 100;
      return patch(
        queue,
        file.key,
        { progress: action.progress },
        half ? `${file.name}: half uploaded` : undefined,
      );
    }
    case "attached":
      return patch(
        queue,
        file.key,
        { status: "attached", progress: 100, attachmentId: action.attachmentId },
        `${file.name} attached`,
      );
    case "failed":
      return patch(
        queue,
        file.key,
        { status: "failed", error: action.error },
        `${file.name} not uploaded. ${action.error}`,
      );
    case "removed":
      return { ...queue, files: without, said: `${file.name} removed` };
  }
}
