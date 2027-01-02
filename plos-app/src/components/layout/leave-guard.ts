import { depthOf, depthState, itemOf, nextDepth } from "./split-selection";

/**
 * Unsaved text (DESIGN §8.15, §8.30): Back, links, the palette and the shortcuts ask first.
 * Several things can hold the page at once, such as a dialog over a pane; the newest is asked.
 */
export type Leave = (close?: () => void) => void;
/**
 * Asks the owner. To discard, release the hold first and then call `leave`, with what
 * closes the asker if it doesn't go with the page.
 */
type Ask = (leave: Leave) => void;

interface Holder {
  ask: Ask;
  navigate: (path: string) => void;
  /** The page it survives moves within, such as opening an item; `null` when any move loses it. */
  keptOn: string | null;
}

const holders: Holder[] = [];
const newest = () => holders[holders.length - 1];
/** The newest holder that a move to this page would lose. */
const losing = (pathname: string) => holders.findLast((holder) => holder.keptOn !== pathname);
/** The history entry with the unsaved text in it. */
let held: { path: string; pathname: string; search: string; state: object | null } | null = null;

function remember() {
  const { pathname, search, hash } = window.location;
  held = {
    path: `${pathname}${search}${hash}`,
    pathname,
    search,
    state: window.history.state as object | null,
  };
}

/**
 * Back and Forward. The browser has already moved when it reports them, so the entry that was
 * left is put back at once; pressing Back again only asks again.
 */
function onPop(event: PopStateEvent) {
  const to = window.location;
  // A jump to a heading on this page is reported too.
  if (!newest() || !held || (to.pathname === held.pathname && to.search === held.search)) return;
  const destination = to.pathname;
  const holder = losing(destination);
  if (!holder) return remember();
  event.stopImmediatePropagation();
  const depth =
    itemOf(held.search) === null
      ? depthOf(held.state)
      : to.pathname === held.pathname
        ? nextDepth(window.history.state, to.search)
        : 0;
  window.history.pushState({ ...held.state, ...depthState(depth) }, "", held.path);
  holder.ask((close) => {
    // While something below still has unsaved text, Back only closes what was on top of it.
    if (losing(destination)) return close?.();
    // Added after the router's listener, so it runs once the page has moved.
    if (close) window.addEventListener("popstate", () => close(), { once: true });
    window.history.back();
  });
}
// `window` calls its listeners in the order they were added, and the router must not hear of
// a Back that didn't happen. So this is added when the app loads (see `banners.tsx`).
if (typeof window !== "undefined") window.addEventListener("popstate", onPop);

/**
 * Goes on at once, or after the owner chose to discard everything that holds the page.
 * With `to`, the address being opened, what survives a move there isn't asked about.
 */
export function leavePage(proceed: () => void, to?: string): void {
  const holder = to === undefined ? newest() : losing(new URL(to, window.location.href).pathname);
  if (!holder) return proceed();
  holder.ask((close) => {
    close?.();
    leavePage(proceed, to);
  });
}

/** The path a plain click on this link opens in the app; `null` when it isn't our concern. */
export function appPath(link: HTMLAnchorElement, current: Location): string | null {
  if ((link.target && link.target !== "_self") || link.hasAttribute("download")) return null;
  const url = new URL(link.href, current.href);
  if (url.origin !== current.origin) return null;
  if (url.pathname === current.pathname && url.search === current.search) return null;
  return `${url.pathname}${url.search}${url.hash}`;
}

export const isPlainClick = (e: {
  button: number;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}) => e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey;

function onClick(event: MouseEvent) {
  if (!newest() || event.defaultPrevented || !isPlainClick(event)) return;
  const link = event.target instanceof Element ? event.target.closest("a") : null;
  const path = link?.href ? appPath(link, window.location) : null;
  if (path === null) return;
  const holder = losing(new URL(path, window.location.href).pathname);
  if (!holder) return;
  event.preventDefault();
  event.stopPropagation();
  leavePage(() => holder.navigate(path), path);
}

/**
 * Holds the page until the returned function is called: links, Back and Forward ask first.
 * Releasing gives the page back to the holder below and never moves through the history.
 * `keptOnThisPage`: what is held stays through moves within the page (a box beside a list),
 * so only leaving the page asks.
 */
export function holdPage(
  ask: Ask,
  navigate: (path: string) => void,
  keptOnThisPage = false,
): () => void {
  const keptOn = keptOnThisPage ? window.location.pathname : null;
  const holder: Holder = { ask, navigate, keptOn };
  holders.push(holder);
  remember();
  if (holders.length === 1) document.addEventListener("click", onClick, true);
  return () => {
    const index = holders.indexOf(holder);
    if (index === -1) return;
    holders.splice(index, 1);
    if (holders.length > 0) return remember();
    held = null;
    document.removeEventListener("click", onClick, true);
  };
}
