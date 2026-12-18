import { validRange, type BlockKind } from "@/lib/planning";
import { blockCreateSchema } from "@/lib/validations/planning";
import { parseTime, timeText } from "~/features/shell/time";
import type { Block } from "./schemas";

/** The block form (the web's BlockDialog, DESIGN §8.26). Pure. */
export interface BlockFormValues {
  title: string;
  kind: BlockKind;
  start: string;
  end: string;
}

export function formFromBlock(block: Block | null, nowMin: number): BlockFormValues {
  const start = block?.startMin ?? Math.ceil(nowMin / 15) * 15;
  return {
    title: block?.title ?? "",
    kind: block?.kind ?? "DEEP_WORK",
    start: timeText(start),
    end: timeText(block?.endMin ?? Math.min(start + 60, 1439)),
  };
}

export type BlockFormResult =
  | { ok: true; body: { title: string; kind: BlockKind; startMin: number; endMin: number } }
  | { ok: false; fields: Partial<Record<keyof BlockFormValues, string>> };

export function checkBlockForm(form: BlockFormValues): BlockFormResult {
  const startMin = parseTime(form.start);
  const endMin = parseTime(form.end);
  if (startMin === null || Number.isNaN(startMin)) {
    return { ok: false, fields: { start: "Use a time like 7:30 or 19:00." } };
  }
  if (endMin === null || Number.isNaN(endMin)) {
    return { ok: false, fields: { end: "Use a time like 7:30 or 19:00." } };
  }
  if (!validRange(startMin, endMin)) {
    return { ok: false, fields: { end: "End after the start, on the same day." } };
  }
  const parsed = blockCreateSchema.safeParse({
    title: form.title,
    kind: form.kind,
    startMin,
    endMin,
  });
  if (!parsed.success) {
    const title = parsed.error.issues.find((i) => i.path[0] === "title")?.message;
    return { ok: false, fields: { title: title ?? "Check this block." } };
  }
  return {
    ok: true,
    body: { title: parsed.data.title, kind: parsed.data.kind, startMin, endMin },
  };
}
