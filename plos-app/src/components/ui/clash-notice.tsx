"use client";

import { Button } from "./button";
import { Notice } from "./notice";

/**
 * A field that was changed on another device while it was being edited here: shows
 * the other version and lets the owner choose. What was typed stays until then.
 */
export function ClashNotice({
  label,
  other,
  onKeepMine,
  onUseOther,
}: {
  /** The field's label, e.g. "Next". */
  label: string;
  /** The other version in words; left out when it has no readable text. */
  other?: string | null;
  onKeepMine: () => void;
  onUseOther: () => void;
}) {
  return (
    <Notice tone="attention" className="mt-2">
      <p>
        &apos;{label}&apos; was also changed somewhere else
        {other === undefined ? "." : other ? " to:" : ": it was cleared."}
      </p>
      {other ? <p className="whitespace-pre-wrap break-words font-semibold">{other}</p> : null}
      <div className="mt-2 flex flex-wrap gap-2">
        <Button
          variant="secondary"
          size="sm"
          aria-label={`Keep mine: ${label}`}
          onClick={onKeepMine}
        >
          Keep mine
        </Button>
        <Button
          variant="secondary"
          size="sm"
          aria-label={`Use the other version: ${label}`}
          onClick={onUseOther}
        >
          Use the other version
        </Button>
      </div>
    </Notice>
  );
}

export const CHOOSE_FIRST = "Choose which version to keep first.";
