"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useUnsavedGuard } from "@/components/ui/use-unsaved-guard";
import { TABLET_UP, useMediaQuery } from "@/lib/use-media-query";
import { holdPage } from "./leave-guard";
import {
  depthOf,
  depthState,
  ITEM_PARAM,
  itemOf,
  neighbour,
  nextDepth,
  withItem,
} from "./split-selection";
import { useMoveGuard } from "./use-move-guard";

export interface SplitSelection {
  /** The item the detail shows. */
  id: string | null;
  /** The row to mark as open: only while the detail is beside the list. */
  current: string | null;
  /** From 700 px: the detail is beside the list. */
  wide: boolean;
  /** Opens an item; with unsaved changes it asks first. */
  open: (id: string) => void;
  /** Closes the detail; with unsaved changes it asks first. `then` runs once it may close. */
  close: (then?: () => void) => void;
  /** How often the detail's changes were discarded: it starts afresh each time. */
  resets: number;
  /** Closes without asking: the owner already chose to discard. */
  closeDiscarding: () => void;
  /** `from` is done with (deleted, completed): if it is still open, it closes and the next row gets the focus. */
  leave: (from: string) => void;
  /** The row after `id`. Read it before that one leaves the list. */
  peek: (id: string) => string | null;
  /** Rows changed place after a decision: a double click must not reach the next one. */
  moved: () => void;
  onClickCapture: (event: React.MouseEvent) => void;
  /** `from` is done with: if it is still open, `to` opens in its place, or the detail closes. */
  advance: (from: string, to: string | null) => void;
  /** The detail reports unsaved text here. */
  setDirty: (dirty: boolean) => void;
  dirty: boolean;
  /** "Discard changes?", rendered by `SplitView`. */
  question: { open: boolean; keep: () => void; discard: () => void };
  listRef: React.RefObject<HTMLElement | null>;
  /** The row that gets the focus after closing, when it isn't the closed one. */
  returnToRef: React.RefObject<string | null>;
}

/** Nothing left to go to in the list: the focus goes to the page's heading. */
const NO_ROW = "";

const go = (search: string) => `${window.location.pathname}${search}`;

function pushItem(id: string) {
  const { search } = window.location;
  window.history.pushState(
    depthState(nextDepth(window.history.state, search)),
    "",
    go(withItem(search, id)),
  );
}

function replaceItem(id: string | null) {
  const depth = id === null ? 0 : depthOf(window.history.state);
  window.history.replaceState(depthState(depth), "", go(withItem(window.location.search, id)));
}

/**
 * The open item of a two-pane page (DESIGN §8.30). It lives in the URL (`?item=`), so
 * Back, Forward, a refresh and a link all work, and it never changes while there is
 * unsaved text without asking.
 */
export function useSplitSelection(): SplitSelection {
  const router = useRouter();
  const urlId = useSearchParams().get(ITEM_PARAM);
  const wide = useMediaQuery(TABLET_UP);
  const [state, setState] = React.useState({ seen: urlId, shown: urlId });
  const [dirty, setDirty] = React.useState(false);
  const [pending, setPending] = React.useState<{ run: () => void } | null>(null);
  const [resets, setResets] = React.useState(0);
  const listRef = React.useRef<HTMLElement>(null);
  const returnToRef = React.useRef<string | null>(null);
  const release = React.useRef<(() => void) | null>(null);
  const { moved, onClickCapture } = useMoveGuard();
  useUnsavedGuard(dirty);

  if (urlId !== state.seen) setState({ seen: urlId, shown: urlId });

  // Before the browser can do anything else with what was typed.
  React.useLayoutEffect(() => {
    if (!dirty) return;
    const stop = holdPage(
      (run) => setPending({ run }),
      (path) => router.push(path),
    );
    release.current = stop;
    return stop;
  }, [dirty, router]);
  /** At once, not after the next render: going back in the history is about to follow. */
  const letGo = () => {
    release.current?.();
    setDirty(false);
  };

  const show = (id: string | null) => setState((s) => ({ ...s, shown: id }));
  const guarded = (run: () => void) => (dirty ? setPending({ run }) : run());

  const closeNow = () => {
    if (itemOf(window.location.search) === null) return;
    show(null);
    const depth = depthOf(window.history.state);
    // Going back leaves no trail of closed items for Back to step through.
    if (depth > 0) window.history.go(-depth);
    else replaceItem(null);
  };
  const peek = (id: string) => {
    const rows = [...(listRef.current?.querySelectorAll<HTMLElement>("[data-split-row]") ?? [])];
    const ids = rows.map((row) => row.dataset.splitRow ?? "");
    return neighbour(ids, id);
  };

  return {
    id: state.shown,
    current: wide ? state.shown : null,
    wide,
    dirty,
    setDirty,
    listRef,
    returnToRef,
    open: (id) => {
      if (id === state.shown) return;
      guarded(() => {
        show(id);
        pushItem(id);
      });
    },
    close: (then) =>
      guarded(() => {
        closeNow();
        then?.();
      }),
    resets,
    closeDiscarding: () => {
      letGo();
      closeNow();
    },
    moved,
    onClickCapture,
    leave: (from) => {
      // Saving and deleting take a moment; another item may be open, with text in it.
      if (itemOf(window.location.search) !== from) return;
      returnToRef.current = peek(from) ?? NO_ROW;
      letGo();
      closeNow();
    },
    peek,
    advance: (from, to) => {
      moved();
      // Deciding takes a moment; the owner may have opened another item since.
      if (itemOf(window.location.search) !== from) return;
      if (to === null || !wide) {
        returnToRef.current = to ?? NO_ROW;
        return closeNow();
      }
      show(to);
      replaceItem(to);
    },
    question: {
      open: pending !== null,
      keep: () => setPending(null),
      discard: () => {
        letGo();
        setPending(null);
        // What was asked for can stop short of leaving (something else holds the page),
        // so the detail itself is emptied: its text and uploads really go.
        setResets((n) => n + 1);
        pending?.run();
      },
    },
  };
}
