/** Settings → System tabs (DESIGN §14.13); shared by the server pages and the client page. */
export const SYSTEM_TABS = ["health", "metrics", "usage", "model"] as const;
export type SystemTab = (typeof SYSTEM_TABS)[number];

export const SYSTEM_TAB_LABELS: Record<SystemTab, string> = {
  health: "System health",
  metrics: "Success metrics",
  usage: "AI usage",
  model: "AI model",
};

export const systemHref = (tab: SystemTab) =>
  tab === "health" ? "/settings/system" : `/settings/system?tab=${tab}`;
