"use client";

import * as React from "react";
import { File, Plus, Unlink } from "lucide-react";
import { isPlainClick } from "@/components/layout/leave-guard";
import { QueryRegion } from "@/components/layout/RegionBoundary";
import { StatusChip } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ListRow } from "@/components/ui/list-row";
import { Notice } from "@/components/ui/notice";
import { notify, notifyUndo } from "@/components/ui/toast";
import { IconButton } from "@/components/ui/tooltip";
import { KIND_ICONS } from "@/features/search/SearchResults";
import { ApiError } from "@/lib/query";
import { cn } from "@/lib/utils";
import type { LinkType, RelatedItem } from "@/lib/validations/link";
import { LinkPicker } from "./LinkPicker";
import { useLinkActions, useRelated, type LinkEnd } from "./use-links";

const SHOWN = 10;

interface Props extends LinkEnd {
  /** One level below the detail's own heading. */
  heading?: "h2" | "h3";
  /** A kind of derived relation the screen already lists itself. */
  hideDerived?: LinkType;
  /** A related item is being opened. */
  onNavigate?: () => void;
  className?: string;
}

/** What belongs with this record (PRD FR-LNK-01..03, DESIGN §8.33). */
export function RelatedPanel(props: Props) {
  // Nothing from one record's panel carries over to the next.
  return <Panel key={`${props.type}:${props.id}`} {...props} />;
}

function Panel({ type, id, heading: Heading = "h3", hideDerived, onNavigate, className }: Props) {
  const related = useRelated({ type, id });
  const actions = useLinkActions({ type, id });
  const headingId = React.useId();
  const [picking, setPicking] = React.useState(false);
  const [all, setAll] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const addRef = React.useRef<HTMLButtonElement>(null);
  const listRef = React.useRef<HTMLUListElement>(null);
  const focusAt = React.useRef<number | null>(null);
  const items = related.data?.filter((item) => !(item.derived && item.type === hideDerived));

  // After a removal the focus goes to the row that took its place (DESIGN §11.3).
  React.useLayoutEffect(() => {
    const index = focusAt.current;
    if (index === null) return;
    focusAt.current = null;
    const rows = listRef.current?.querySelectorAll<HTMLElement>("li > a");
    (rows?.[Math.min(index, rows.length - 1)] ?? addRef.current)?.focus();
  }, [items?.length]);

  async function remove(item: RelatedItem & { id: string }, index: number) {
    setError(null);
    focusAt.current = index;
    try {
      await actions.remove(item.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't remove the link. Try again.");
      return;
    }
    notifyUndo("Link removed", () => {
      void actions
        .add(item.type, item.itemId)
        .catch(() => notify("Couldn't undo. Link it again."))
        .finally(actions.refresh);
    });
  }

  return (
    <section aria-labelledby={headingId} className={cn("space-y-1", className)}>
      <div className="flex flex-wrap items-center gap-x-2">
        <Heading id={headingId} className="text-subheading font-semibold">
          Related
        </Heading>
        {items?.length === 0 ? <p className="text-small text-ink-muted">Nothing yet.</p> : null}
        <Button
          ref={addRef}
          type="button"
          variant="ghost"
          size="sm"
          className="-mr-3 ml-auto"
          onClick={() => setPicking(true)}
        >
          <Plus aria-hidden="true" />
          Link something
        </Button>
      </div>

      {error ? <Notice tone="danger">{error}</Notice> : null}

      <QueryRegion
        query={related}
        loadingLabel="Loading related items"
        errorMessage="Couldn't load related items. Your data is safe. Try again."
      >
        {() =>
          items?.length ? (
            <>
              <ul
                ref={listRef}
                aria-labelledby={headingId}
                onClick={(e) => {
                  if (isPlainClick(e) && (e.target as Element).closest("a")) onNavigate?.();
                }}
              >
                {(all ? items : items.slice(0, SHOWN)).map((item, index) => {
                  const Icon = KIND_ICONS[item.type] ?? File;
                  const linkId = item.id;
                  return (
                    <ListRow
                      key={`${item.type}:${item.itemId}`}
                      leading={<Icon aria-hidden="true" className="size-4 text-ink-muted" />}
                      href={item.href}
                      title={
                        <span className="wrap-anywhere">
                          <span className="sr-only">{item.group}: </span>
                          {item.title}
                        </span>
                      }
                      meta={item.mark ? <StatusChip>{item.mark}</StatusChip> : undefined}
                      actions={
                        linkId ? (
                          <IconButton
                            small
                            label={`Remove link to '${item.title}'`}
                            onClick={() => void remove({ ...item, id: linkId }, index)}
                          >
                            <Unlink aria-hidden="true" />
                          </IconButton>
                        ) : undefined
                      }
                    />
                  );
                })}
              </ul>
              {items.length > SHOWN ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="-ml-3"
                  aria-expanded={all}
                  onClick={() => setAll((v) => !v)}
                >
                  {all ? "Show fewer" : `Show all ${items.length}`}
                </Button>
              ) : null}
            </>
          ) : null
        }
      </QueryRegion>

      <LinkPicker
        open={picking}
        onOpenChange={setPicking}
        item={{ type, id }}
        linked={related.data ?? []}
      />
    </section>
  );
}
