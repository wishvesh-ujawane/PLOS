/*
 * PLOS service worker (API §10.3, IMPLEMENTATION-PLAN 12.3): shows push
 * notifications and opens their link. It caches nothing.
 */
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = typeof data.title === "string" ? data.title : "PLOS";
  const url = typeof data.url === "string" && data.url.startsWith("/") ? data.url : "/board";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: typeof data.body === "string" ? data.body : "",
      icon: "/icon-192.svg",
      tag: typeof data.tag === "string" ? data.tag : undefined,
      data: { url },
    }),
  );
});

/** Where a notification leads: only pages of this app, else the Board. */
function targetOf(notification) {
  const board = new URL("/board", self.location.origin).href;
  try {
    const target = new URL(notification.data?.url ?? "/board", self.location.origin);
    return target.origin === self.location.origin ? target.href : board;
  } catch {
    return board;
  }
}

/**
 * Brings an open PLOS tab to the front and takes it to the page; otherwise opens
 * one. Only tabs this worker controls can be navigated, and one tap allows one
 * focus or one new window, so the choice is made before either is used.
 */
async function openTarget(target) {
  const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const controlled = await self.clients.matchAll({ type: "window" });
  const open = all.find((w) => w.url === target) ?? controlled[0];
  if (!open) return self.clients.openWindow(target);
  let tab;
  try {
    tab = await open.focus();
  } catch {
    return self.clients.openWindow(target);
  }
  // Refused when the owner chooses to stay on unsaved changes: the tab is in front, that's enough.
  if (tab.url !== target) await tab.navigate(target).catch(() => {});
}
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(openTarget(targetOf(event.notification)));
});