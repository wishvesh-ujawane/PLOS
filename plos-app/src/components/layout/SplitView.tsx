"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DiscardDialog } from "@/components/ui/dialog";
import { Sheet } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/ui/states";
import { IconButton } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { isPlainClick } from "./leave-guard";
import { rowTarget } from "./split-selection";
import type { SplitSelection } from "./use-split-selection";

const ROWS = "[data-split-rows] > li > :is(a, button):not([aria-haspopup])";

/** Arrow keys, Home and End move between the rows of a `split-rows` list. */
function onRowKeys(event: React.KeyboardEvent<HTMLElement>) {
  if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
  const rows = [...event.currentTarget.querySelectorAll<HTMLElement>(ROWS)];
  const target = rowTarget(event.key, rows.indexOf(event.target as HTMLElement), rows.length);
  if (target === null) return;
  event.preventDefault();
  rows[target]?.focus();
}

const PANES = {
  tablet: {
    root: "tablet:flex tablet:h-full",
    list: "tablet:block tablet:h-full tablet:shrink-0 tablet:overflow-y-auto tablet:overscroll-contain tablet:border-r tablet:border-line tablet:px-4 tablet:pb-12 tablet:pt-5 desktop:px-6 desktop:pt-8",
    width: { wide: "tablet:w-[clamp(280px,40%,400px)]", narrow: "tablet:w-[280px]" },
    detail: "tablet:flex tablet:h-full tablet:min-w-0 tablet:flex-1 tablet:flex-col",
    hide: "max-tablet:hidden",
  },
  desktop: {
    root: "desktop:flex desktop:h-full",
    list: "desktop:block desktop:h-full desktop:shrink-0 desktop:overflow-y-auto desktop:overscroll-contain desktop:border-r desktop:border-line desktop:px-6 desktop:pb-12 desktop:pt-8",
    width: { wide: "desktop:w-[clamp(280px,40%,400px)]", narrow: "desktop:w-[280px]" },
    detail: "desktop:flex desktop:h-full desktop:min-w-0 desktop:flex-1 desktop:flex-col",
    hide: "max-desktop:hidden",
  },
} as const;

/**
 * Two panes that fill the page below the top bar and scroll on their own (DESIGN §8.30).
 * Under the `from` width there is one column, showing the `narrow` pane. `AppShell` gives
 * pages with this layout the full height.
 */
export function SplitPanes({
  from = "tablet",
  narrow = "list",
  width = "wide",
  listLabel,
  list,
  listRef,
  onListClick,
  onClickCapture,
  detailProps,
  children,
}: {
  from?: "tablet" | "desktop";
  /** The pane shown when there is room for one. */
  narrow?: "list" | "detail";
  /** `wide`: 40%, 280–400 px; `narrow`: 280 px. */
  width?: "wide" | "narrow";
  listLabel: string;
  list: React.ReactNode;
  listRef?: React.Ref<HTMLElement>;
  onListClick?: (event: React.MouseEvent<HTMLElement>) => void;
  /** Sees every click in both panes first. */
  onClickCapture?: (event: React.MouseEvent) => void;
  /** Name and handlers of the detail region. */
  detailProps: React.ComponentPropsWithRef<"section">;
  children: React.ReactNode;
}) {
  const panes = PANES[from];
  return (
    <div data-split={from} className={panes.root} onClickCapture={onClickCapture}>
      <section
        ref={listRef}
        aria-label={listLabel}
        onKeyDown={onRowKeys}
        onClickCapture={onListClick}
        className={cn(panes.list, panes.width[width], narrow === "detail" && panes.hide)}
      >
        {list}
      </section>
      <section
        {...detailProps}
        className={cn(panes.detail, narrow === "list" && panes.hide, detailProps.className)}
      >
        {children}
      </section>
    </div>
  );
}

/**
 * Put in a row's `actions` (inside `<ul className="split-rows" data-split-rows>`): ties the
 * row to its item, so focus finds it again, and marks the open one with `aria-current`.
 */
export function SplitRow({ id, current }: { id: string; current: boolean }) {
  const ref = React.useRef<HTMLSpanElement>(null);
  React.useLayoutEffect(() => {
    const row = ref.current?.closest("li");
    if (!row) return;
    const main = row.querySelector(":scope > :is(a, button)");
    row.dataset.splitRow = id;
    if (current) main?.setAttribute("aria-current", "true");
    return () => {
      delete row.dataset.splitRow;
      main?.removeAttribute("aria-current");
    };
  }, [id, current]);
  return <span ref={ref} data-split-mark hidden />;
}

/** The closing sheet gives the focus back to its row a moment after it is gone. */
const SHEET_CLOSED_MS = 100;

/** The detail's own element. It moves between the pane and the sheet with the form in it. */
class DetailNode {
  readonly element = document.createElement("div");
  private focused: HTMLElement | null = null;

  private rememberFocus() {
    const active = document.activeElement;
    if (active instanceof HTMLElement && this.element.contains(active)) this.focused = active;
  }

  /** Puts the detail into `slot`; the returned function takes it out again. */
  attach(slot: HTMLElement, inSheet: boolean): () => void {
    // The sheet closes on a press outside its own React tree, which this element isn't in.
    const inside = (event: Event) => event.stopPropagation();
    if (inSheet) this.element.addEventListener("pointerdown", inside);
    // Moving an element takes the focus from it: typing goes on where it was.
    this.rememberFocus();
    slot.append(this.element);
    const focused = this.focused;
    this.focused = null;
    focused?.focus();
    const timer = window.setTimeout(() => {
      if (focused && !this.element.contains(document.activeElement)) focused.focus();
    }, SHEET_CLOSED_MS);
    return () => {
      window.clearTimeout(timer);
      this.element.removeEventListener("pointerdown", inside);
      // The sheet leaves the page late: by then the detail can already be in the pane.
      if (this.element.parentElement !== slot) return;
      this.rememberFocus();
      this.element.remove();
    };
  }
}

function DetailSlot({ node, inSheet = false }: { node: DetailNode; inSheet?: boolean }) {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(
    () => (ref.current ? node.attach(ref.current, inSheet) : undefined),
    [node, inSheet],
  );
  return <div ref={ref} />;
}

const never = () => () => {};
/** `false` on the server and for the first client render. */
const useHydrated = () =>
  React.useSyncExternalStore(
    never,
    () => true,
    () => false,
  );

/**
 * List and detail (DESIGN §8.30). From 700 px the open item sits beside the list. On a
 * phone `phone` decides: `sheet` opens it as a bottom sheet, `page` shows it instead of
 * the list, `list` leaves the list as it is. The same mounted detail is used at every
 * width, so turning a tablet never loses typed text.
 */
export function SplitView({
  selection,
  phone,
  listLabel,
  list,
  title,
  backLabel = "Back",
  nothing,
  children,
}: {
  selection: SplitSelection;
  phone: "sheet" | "page" | "list";
  listLabel: string;
  list: React.ReactNode;
  /** The open item's name; `undefined` while it loads. */
  title: string | undefined;
  /** On a phone with `page`: where the back button goes, e.g. "Relations". */
  backLabel?: string;
  /** What the detail pane says when no item is open. */
  nothing: { title: string; description: string };
  /** The detail of the open item. */
  children: React.ReactNode;
}) {
  const { id, wide, listRef, returnToRef, question } = selection;
  const hydrated = useHydrated();
  const [node] = React.useState(() => (typeof document === "undefined" ? null : new DetailNode()));
  const paneRef = React.useRef<HTMLElement>(null);
  const headingRef = React.useRef<HTMLHeadingElement>(null);
  const bodyRef = React.useRef<HTMLDivElement>(null);
  const headingId = React.useId();
  const isOpen = id !== null;
  const host =
    !hydrated || !isOpen
      ? null
      : wide || phone === "page"
        ? "pane"
        : phone === "sheet"
          ? "sheet"
          : null;

  // Focus goes to the detail's heading when an item opens and back to its row when it
  // closes (DESIGN §11.3). After a timer, so it's later than the shell and the sheet.
  const last = React.useRef<string | null>(null);
  const headingDue = React.useRef(false);
  const ready = title !== undefined;
  React.useEffect(() => {
    const before = last.current;
    last.current = id;
    if (id !== before) {
      headingDue.current = id !== null;
      bodyRef.current?.scrollTo(0, 0);
    }
    if (id === null && before !== null) {
      const target = returnToRef.current ?? before;
      returnToRef.current = null;
      window.setTimeout(() => {
        const active = document.activeElement;
        // A closing sheet gives the focus to the closed item's row, which may be leaving.
        const onClosed = active?.closest(`[data-split-row="${CSS.escape(before)}"]`);
        if (active && active !== document.body && !onClosed && !paneRef.current?.contains(active))
          return;
        const row = listRef.current?.querySelector<HTMLElement>(
          `[data-split-row="${CSS.escape(target)}"] > :is(a, button)`,
        );
        const heading = listRef.current?.querySelector<HTMLElement>("h1");
        if (heading) heading.tabIndex = -1;
        (row ?? heading)?.focus();
      }, 0);
    }
    if (headingDue.current && host === "pane" && ready) {
      headingDue.current = false;
      window.setTimeout(() => {
        if (!paneRef.current?.contains(document.activeElement)) headingRef.current?.focus();
      }, 0);
    }
  }, [id, host, ready, listRef, returnToRef]);

  // Esc closes the pane. Dialogs and menus are elsewhere in the page and close themselves; the
  // page itself has the focus after a button that was pressed got disabled ("Save changes").
  const onEscape = React.useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    const target = event.target as Node;
    if (target === document.body || paneRef.current?.contains(target)) selection.close();
  });
  React.useEffect(() => {
    if (host !== "pane") return;
    document.addEventListener("keydown", onEscape);
    return () => document.removeEventListener("keydown", onEscape);
  }, [host]);

  // A row can be a link to the item's own page (a new tab, a phone); beside the list it opens here.
  const openBeside = (event: React.MouseEvent<HTMLElement>) => {
    if (!wide || !isPlainClick(event) || !(event.target instanceof Element)) return;
    const link = event.target.closest<HTMLElement>("[data-split-row] > a");
    const target = link?.parentElement?.dataset.splitRow;
    if (!target) return;
    event.preventDefault();
    selection.open(target);
  };

  const Heading = wide || phone !== "page" ? "h2" : "h1";
  return (
    <>
      <SplitPanes
        listLabel={listLabel}
        list={list}
        listRef={listRef}
        onListClick={openBeside}
        onClickCapture={selection.onClickCapture}
        narrow={phone === "page" && isOpen ? "detail" : "list"}
        detailProps={{
          ref: paneRef,
          ...(isOpen ? { "aria-labelledby": headingId } : { "aria-label": nothing.title }),
          className: "tablet:bg-surface",
        }}
      >
        {isOpen ? (
          <>
            <header className="border-line max-tablet:pb-4 tablet:border-b tablet:px-4 tablet:py-3 desktop:px-8">
              {phone === "page" ? (
                <Button
                  variant="ghost"
                  className="-ml-3 mb-2 px-3 tablet:hidden"
                  onClick={() => selection.close()}
                >
                  <ChevronLeft aria-hidden="true" />
                  {backLabel}
                </Button>
              ) : null}
              <div className="mx-auto flex max-w-[720px] items-center gap-2">
                <Heading
                  ref={headingRef}
                  id={headingId}
                  tabIndex={-1}
                  className="line-clamp-2 min-w-0 flex-1 text-heading font-semibold outline-none max-tablet:text-page"
                >
                  {title ?? (
                    <>
                      <span className="sr-only">Loading</span>
                      <Skeleton className="h-6 w-2/3" />
                    </>
                  )}
                </Heading>
                <IconButton
                  label="Close details"
                  className="-mr-2 max-tablet:hidden"
                  onClick={() => selection.close()}
                >
                  <X aria-hidden="true" />
                </IconButton>
              </div>
            </header>
            <div
              ref={bodyRef}
              className="tablet:min-h-0 tablet:flex-1 tablet:overflow-y-auto tablet:overscroll-contain tablet:px-4 tablet:pb-12 tablet:pt-5 desktop:px-8"
            >
              <div className="mx-auto max-w-[720px]">
                {node && host === "pane" ? <DetailSlot node={node} /> : null}
              </div>
            </div>
          </>
        ) : (
          <div className="flex h-full items-center justify-center p-6">
            <EmptyState {...nothing} className="items-center text-center" />
          </div>
        )}
        {node && host
          ? createPortal(
              <React.Fragment key={selection.resets}>{children}</React.Fragment>,
              node.element,
            )
          : null}
      </SplitPanes>

      {phone === "sheet" ? (
        <Sheet
          open={host === "sheet"}
          onOpenChange={(open) => !open && selection.closeDiscarding()}
          title={title ?? "Details"}
          dirty={selection.dirty}
          guardsPage={false}
        >
          {node ? <DetailSlot node={node} inSheet /> : null}
        </Sheet>
      ) : null}

      <DiscardDialog
        open={question.open}
        onOpenChange={(open) => !open && question.keep()}
        onDiscard={question.discard}
      />
    </>
  );
}
