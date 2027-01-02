"use client";

import { Sheet } from "@/components/ui/sheet";
import { TABLET_UP, useMediaQuery } from "@/lib/use-media-query";
import type { LinkType } from "@/lib/validations/link";
import { RelatedPanel } from "./RelatedPanel";

/** Related items of a record that has no detail of its own, such as a goal (DESIGN §8.33). */
export function RelatedSheet({
  type,
  item,
  onClose,
}: {
  type: LinkType;
  /** The record to show; `null` keeps the sheet closed. */
  item: { id: string; title: string } | null;
  onClose: () => void;
}) {
  const wide = useMediaQuery(TABLET_UP);
  return (
    <Sheet
      open={item !== null}
      onOpenChange={(open) => !open && onClose()}
      side={wide ? "right" : "bottom"}
      title={item?.title ?? ""}
    >
      {item ? <RelatedPanel type={type} id={item.id} onNavigate={onClose} /> : null}
    </Sheet>
  );
}
