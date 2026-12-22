import { healthText } from "@/features/data/health-text";
import type { HealthCheck } from "@/features/data/use-data";
import { METRIC_AREAS, metricText } from "@/features/metrics/metrics-text";
import type { Metric, SuccessMetrics } from "@/features/metrics/use-metrics";
import { formatDay, formatRelativeDay, formatTime, todayIst } from "@/lib/dates";
import { StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { StatusChip, type ChipTone } from "~/components/ui/Chip";
import { openLink } from "~/features/shell/links";
import { QueryRegion } from "~/features/shell/QueryRegion";
import { space } from "~/lib/theme";
import { countText } from "./AiSettings";
import { useDiagnostics, useMetrics } from "./hooks";

const HEALTH_CHIP: Record<HealthCheck["status"], { tone: ChipTone; label: string }> = {
  OK: { tone: "accent", label: "OK" },
  WARN: { tone: "attention", label: "Needs attention" },
  OFF: { tone: "neutral", label: "Off" },
};

const METRIC_CHIP: Record<Metric["status"], { tone: ChipTone; label: string }> = {
  ON_TARGET: { tone: "accent", label: "On target" },
  BELOW: { tone: "attention", label: "Below target" },
  NO_DATA: { tone: "neutral", label: "Not enough data" },
  OUTSIDE: { tone: "neutral", label: "Outside the app" },
};

/** One row: what it is, the plain-words lines, an optional link, and its status chip. */
function StatusRow({
  title,
  lines,
  link,
  chip,
}: {
  title: string;
  lines: (string | null | undefined)[];
  link: { href: string; text: string } | null;
  chip: { tone: ChipTone; label: string };
}) {
  return (
    <View style={styles.row}>
      <View style={styles.text}>
        <AppText strong>{title}</AppText>
        {lines.filter(Boolean).map((line) => (
          <AppText key={line} variant="small" tone="inkMuted">
            {line ?? ""}
          </AppText>
        ))}
        {link ? (
          <Button label={link.text} variant="ghost" onPress={() => void openLink(link.href)} />
        ) : null}
      </View>
      <StatusChip label={chip.label} tone={chip.tone} />
    </View>
  );
}

/**
 * System health (ARCHITECTURE §14, IMPLEMENTATION-PLAN F10): one row per check
 * with a fix hint, then job failures and this month's AI usage.
 */
export function DiagnosticsSection() {
  const diagnostics = useDiagnostics();
  const today = todayIst();
  const when = (iso: string) => {
    const d = new Date(iso);
    return `${formatRelativeDay(todayIst(d), today)}, ${formatTime(d)}`;
  };
  return (
    <QueryRegion query={diagnostics} what="system health" isEmpty={() => false} empty={null}>
      {(d) => (
        <>
          <Card>
            <AppText variant="heading" strong accessibilityRole="header">
              Checks
            </AppText>
            {d.checks.map((c) => {
              const t = healthText(c, today);
              return (
                <StatusRow
                  key={c.key}
                  title={t.label}
                  lines={[t.detail, t.fix]}
                  link={t.link}
                  chip={HEALTH_CHIP[c.status]}
                />
              );
            })}
          </Card>
          <Card>
            <AppText variant="heading" strong accessibilityRole="header">
              Job failures (7 days)
            </AppText>
            {d.jobFailures.length === 0 ? (
              <AppText tone="inkMuted">No failures.</AppText>
            ) : (
              d.jobFailures.map((f) => (
                <StatusRow
                  key={`${f.job}-${f.at}`}
                  title={f.job}
                  lines={[when(f.at)]}
                  link={null}
                  chip={{ tone: "danger", label: f.errorCode ?? "Failed" }}
                />
              ))
            )}
          </Card>
          <Card>
            <AppText variant="heading" strong accessibilityRole="header">
              AI this month
            </AppText>
            <AppText>
              {`${countText(d.aiUsageThisMonth.calls)} calls · ${countText(d.aiUsageThisMonth.tokensIn + d.aiUsageThisMonth.tokensOut)} tokens · ${d.aiUsageThisMonth.costMeasured === false ? "cost not measured" : `about US$${d.aiUsageThisMonth.costEstimate}`}`}
            </AppText>
            <Button
              label="AI usage by feature"
              variant="ghost"
              onPress={() => void openLink("/settings/ai-usage")}
            />
          </Card>
        </>
      )}
    </QueryRegion>
  );
}

function windowText(w: SuccessMetrics["window"]): string {
  const range = `${formatDay(w.start, { today: w.today })} to ${formatDay(w.end, { today: w.today })}`;
  return w.finished
    ? `The 8 weeks ran from ${range}. These are the final results.`
    : `Week ${w.week ?? ""} of 8 · ${range}`;
}

const weekStrip = (weeks: NonNullable<Metric["weeks"]>) =>
  weeks.length === 0
    ? null
    : `By week: ${weeks.map((w) => `W${w.week} ${w.value}${w.complete ? "" : " so far"}`).join(" · ")}`;

/** Success metrics (PRD §16, IMPLEMENTATION-PLAN 14.8): one row per metric, grouped by area. */
export function MetricsSection() {
  const metrics = useMetrics();
  return (
    <QueryRegion query={metrics} what="the success metrics" isEmpty={() => false} empty={null}>
      {(data) => {
        const byKey = new Map(data.metrics.map((m) => [m.key, m]));
        return (
          <>
            <AppText>{windowText(data.window)}</AppText>
            {METRIC_AREAS.map((area) => (
              <Card key={area.title}>
                <AppText variant="heading" strong accessibilityRole="header">
                  {area.title}
                </AppText>
                {area.keys.map((key) => {
                  const m = byKey.get(key);
                  if (!m) return null;
                  const t = metricText(m);
                  return (
                    <StatusRow
                      key={key}
                      title={t.label}
                      lines={[`Target: ${t.target}`, t.detail, m.weeks ? weekStrip(m.weeks) : null]}
                      link={t.link}
                      chip={METRIC_CHIP[m.status]}
                    />
                  );
                })}
              </Card>
            ))}
          </>
        );
      }}
    </QueryRegion>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-start", gap: space[2], paddingVertical: space[2] },
  text: { flex: 1, gap: space[1], alignItems: "flex-start" },
});
