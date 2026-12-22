"use client";

import { PageHeader } from "@/components/layout/PageHeader";
import { TabLinks } from "@/components/ui/tabs";
import { AiModelSettings } from "@/features/data/AiModelSettings";
import { AiUsageSettings, DiagnosticsSettings } from "@/features/data/DiagnosticsSettings";
import { SuccessMetrics } from "@/features/metrics/SuccessMetrics";
import { SYSTEM_TABS, SYSTEM_TAB_LABELS, systemHref, type SystemTab } from "./system-tabs";

/** Settings → System (DESIGN §14.13): health, success metrics, AI usage and the AI model. */
export function SystemPage({ tab }: { tab: SystemTab }) {
  return (
    <div className="mx-auto max-w-[960px] space-y-6">
      <PageHeader
        back={{ href: "/settings", label: "All settings" }}
        title="System"
        description="Whether PLOS is working, how it's doing against its goals, and the AI behind it."
      />
      <TabLinks
        label="System sections"
        className="[&>li]:shrink-0"
        activeHref={systemHref(tab)}
        tabs={SYSTEM_TABS.map((t) => ({ href: systemHref(t), label: SYSTEM_TAB_LABELS[t] }))}
      />
      {tab === "health" ? <DiagnosticsSettings /> : null}
      {tab === "metrics" ? <SuccessMetrics /> : null}
      {tab === "usage" ? <AiUsageSettings /> : null}
      {tab === "model" ? <AiModelSettings /> : null}
    </div>
  );
}
