import { Paperclip } from "lucide-react";
import { fileCountText } from "./rules";

/** "2 files" in a list row; nothing without files. */
export function FileCount({ count }: { count: number }) {
  if (!count) return null;
  return (
    <span className="inline-flex items-center gap-1">
      <Paperclip aria-hidden="true" className="size-4 shrink-0" />
      {fileCountText(count)}
    </span>
  );
}
