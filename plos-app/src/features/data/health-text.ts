import { formatRelativeDay, formatTime, todayIst } from "@/lib/dates";
import type { HealthCheck } from "./use-data";

/** Plain-words text for each System health check (IMPLEMENTATION-PLAN F10). */
export interface HealthText {
  label: string;
  detail: string;
  /** How to fix it; only for WARN and OFF. */
  fix: string | null;
  link: { href: string; text: string } | null;
}

function when(iso: string | null, today: string): string {
  if (!iso) return "Never";
  const d = new Date(iso);
  return `${formatRelativeDay(todayIst(d), today)}, ${formatTime(d)}`;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function healthText(c: HealthCheck, today: string): HealthText {
  const last = (what: string) => `${what}: ${when(c.at, today)}`;
  switch (c.key) {
    case "finance_import":
      return {
        label: "Finance Clarity import",
        detail: c.status === "OFF" ? "No import yet" : last("Last import"),
        fix:
          c.status === "OK"
            ? null
            : "Export a CSV from Finance Clarity and import it to keep spending up to date.",
        link: c.status === "OK" ? null : { href: "/finance?tab=imports", text: "Go to imports" },
      };
    case "planner_sync":
      return {
        label: "Master Planner sync",
        detail: c.status === "OFF" ? "Not synced yet" : last("Last sync"),
        fix:
          c.status === "OK"
            ? null
            : "In the Master Planner, sync to PLOS with the token from Connections.",
        link:
          c.status === "OK" ? null : { href: "/settings/connections", text: "Open connections" },
      };
    case "scheduler":
      if (c.status === "OFF") {
        return {
          label: "Scheduled jobs",
          detail: "No scheduler has run yet",
          fix: "Set up the scheduler (RUNBOOK §3). Reminders, nudges and the morning plan need it.",
          link: null,
        };
      }
      return {
        label: "Scheduled jobs",
        detail:
          c.count && c.count > 0
            ? `${plural(c.count, "failure")} in 7 days · Last run: ${when(c.at, today)}`
            : last("Last run"),
        fix:
          c.status === "OK"
            ? null
            : c.count && c.count > 0
              ? "Failed jobs retry on the next run. If they keep failing, see the list below."
              : "Jobs haven't run for 30 minutes. Check the scheduler (RUNBOOK §3).",
        link: null,
      };
    case "backup":
      return {
        label: "Database backup",
        detail: c.status === "OFF" ? "Starts once scheduled jobs run" : last("Last backup"),
        fix:
          c.status === "WARN"
            ? "No backup in 35 days. Run the backup workflow (RUNBOOK §4)."
            : null,
        link: null,
      };
    case "ai":
      return {
        label: "AI",
        detail:
          c.status === "OFF"
            ? "AI isn't set up, so PLOS uses rule-based suggestions"
            : c.status === "WARN"
              ? last("The last AI call failed")
              : c.at
                ? last("Working · Last call")
                : "Working · no calls yet",
        fix:
          c.status === "OFF"
            ? "Set AI_PROVIDER, PORTKEY_API_KEY, PORTKEY_BASE_URL and AI_MODEL in Vercel, then redeploy."
            : c.status === "WARN"
              ? "Check the AI model in Settings. PLOS falls back to rules meanwhile."
              : null,
        // The phone app has its own screen at this path; on the web it opens the System page.
        link: c.status === "WARN" ? { href: "/settings/ai", text: "Open AI model" } : null,
      };
    case "email":
      return {
        label: "Email",
        detail: c.status === "OK" ? "Set up" : "Off",
        fix:
          c.status === "OK"
            ? null
            : "Set RESEND_API_KEY and EMAIL_FROM in Vercel. Until then, no reminder emails are sent.",
        link: null,
      };
    case "approvals":
      return {
        label: "Approvals",
        detail: c.count ? `${plural(c.count, "proposal")} waiting` : "Nothing waiting",
        fix: c.status === "WARN" ? "Approve or reject them before they expire." : null,
        link: c.status === "WARN" ? { href: "/approvals", text: "Review approvals" } : null,
      };
    case "memories":
      return {
        label: "Memories to review",
        detail: c.count
          ? `${c.count} ${c.count === 1 ? "memory" : "memories"} waiting`
          : "Nothing waiting",
        fix: c.status === "WARN" ? "Keep or drop them so PLOS remembers the right things." : null,
        link: c.status === "WARN" ? { href: "/approvals", text: "Review memories" } : null,
      };
  }
}
