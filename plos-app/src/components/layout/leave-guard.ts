import { depthState, nextDepth } from "./split-selection";

/**
 * Unsaved text beside a list (DESIGN §8.30) isn't behind an overlay, so the sidebar, the
 * palette and the shortcuts can still be used. While something is unsaved, they ask first.
 */
type Ask = (proceed: () => void) => void;

let ask: Ask | null = null;
/** The history entry with the unsaved text in it. */
let held: { path: string; pathname: string; search: string; state: object | null } | null = null;

/**
 * Back and Forward. The browser has already moved when it reports them, so the entry that was
 * left is put back at once; pressing Back again only asks again.
 */
function onPop(event: PopStateEvent) {
  const to = window.location;
  // A jump to a heading on this page is reported too.
  if (!ask || !held || (to.pathname === held.pathname && to.search === held.search)) return;
  event.stopImmediatePropagation();
  const depth = to.pathname === held.pathname ? nextDepth(window.history.state, to.search) : 0;
  window.history.pushState({ ...held.state, ...depthState(depth) }, "", held.path);
  ask(() => window.history.back());
}
// `window` calls its listeners in the order they were added, and the router must not hear of
// a Back that didn't happen. So this is added when the app loads (see `banners.tsx`).
if (typeof window !== "undefined") window.addEventListener("popstate", onPop);

/** Goes on at once, or after the owner chose to discard. */
export function leavePage(proceed: () => void): void {
  if (ask) ask(proceed);
  else proceed();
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

/** Holds the page until the returned function is called: links, Back and Forward ask first. */
export function holdPage(next: Ask, navigate: (path: string) => void): () => void {
  ask = next;
  const { pathname, search, hash } = window.location;
  held = {
    path: `${pathname}${search}${hash}`,
    pathname,
    search,
    state: window.history.state as object | null,
  };
  const onClick = (event: MouseEvent) => {
    if (event.defaultPrevented || !isPlainClick(event)) return;
    const link = event.target instanceof Element ? event.target.closest("a") : null;
    const path = link?.href ? appPath(link, window.location) : null;
    if (path === null) return;
    event.preventDefault();
    event.stopPropagation();
    next(() => navigate(path));
  };
  document.addEventListener("click", onClick, true);
  return () => {
    if (ask === next) ask = null;
    document.removeEventListener("click", onClick, true);
  };
}
