import type { Diagnostics, HealthCheck, UsageRow } from "@/features/data/use-data";
import type { Metric, SuccessMetrics } from "@/features/metrics/use-metrics";
import { CHANNELS, NOTIFICATION_TYPES } from "@/lib/notifications";
import { z } from "zod";

/** Settings answers (API §7.2, §7.17–§7.19), typed against the web's shapes where it has them. */
const workMode = z.enum(["WFH", "WFO", "SATURDAY", "SUNDAY"]);
export const meSchema = z.object({
  user: z
    .object({
      email: z.string(),
      firstName: z.string().nullable(),
      lastName: z.string().nullable(),
      theme: z.enum(["SYSTEM", "LIGHT", "DARK"]),
      quietStartMin: z.number(),
      quietEndMin: z.number(),
      aiLearnFromJournal: z.boolean(),
      secondIncomeTarget: z.string().nullable(),
      workModeByWeekday: z.record(z.string(), workMode),
      onboardedAt: z.string().nullable(),
    })
    .passthrough(),
});
export type Me = z.infer<typeof meSchema>["user"];

export const prefListSchema = z.array(
  z.object({
    type: z.enum(NOTIFICATION_TYPES),
    channel: z.enum(CHANNELS),
    enabled: z.boolean(),
    timeMin: z.number().nullable(),
  }),
);
export type Pref = z.infer<typeof prefListSchema>[number];
export const deviceListSchema = z.array(
  z.object({
    id: z.string(),
    kind: z.enum(["WEB_PUSH", "FCM"]),
    deviceLabel: z.string(),
    active: z.boolean(),
    failureCount: z.number(),
    lastSuccessAt: z.string().nullable(),
  }),
);
export type Device = z.infer<typeof deviceListSchema>[number];
export const aiModelSchema = z.object({
  model: z.string().nullable(),
  defaultModel: z.string().nullable(),
  activeModel: z.string().nullable(),
  configured: z.boolean(),
});
export const tokenListSchema = z.array(
  z.object({
    id: z.string(),
    name: z.string(),
    scopes: z.array(z.string()),
    allowedOrigin: z.string().nullable(),
    lastUsedAt: z.string().nullable(),
    revokedAt: z.string().nullable(),
    createdAt: z.string(),
  }),
);
export const pillarListSchema = z.array(
  z.object({ id: z.string(), key: z.string(), name: z.string() }),
);

const healthCheckSchema: z.ZodType<HealthCheck> = z.object({
  key: z.enum([
    "finance_import",
    "planner_sync",
    "scheduler",
    "backup",
    "ai",
    "email",
    "approvals",
    "memories",
  ]),
  status: z.enum(["OK", "WARN", "OFF"]),
  at: z.string().nullable(),
  count: z.number().nullable(),
});
export const diagnosticsSchema: z.ZodType<Diagnostics> = z.object({
  checks: z.array(healthCheckSchema),
  lastTickAt: z.string().nullable(),
  lastBackupAt: z.string().nullable(),
  jobFailures: z.array(
    z.object({ job: z.string(), errorCode: z.string().nullable(), at: z.string() }),
  ),
  aiUsageThisMonth: z.object({
    calls: z.number(),
    tokensIn: z.number(),
    tokensOut: z.number(),
    costEstimate: z.string(),
    costMeasured: z.boolean().optional(),
  }),
});

const usageRowSchema: z.ZodType<UsageRow> = z.object({
  feature: z.string(),
  calls: z.number(),
  tokensIn: z.number(),
  tokensOut: z.number(),
  costEstimate: z.string(),
  costMeasured: z.boolean().optional(),
});
export const aiUsageSchema = z.object({ month: z.string(), rows: z.array(usageRowSchema) });

const metricSchema = z.object({
  key: z.enum([
    "board_days",
    "checkins",
    "reviews",
    "ai_suggestions",
    "tier1_undone",
    "memories_approved",
    "pillar_coverage",
    "finance_totals",
    "finance_reimport",
    "business_kpis",
    "workouts",
    "key_date_reminders",
    "board_speed",
    "privacy",
    "regressions",
    "planning_days",
    "planner_duplicates",
  ]),
  status: z.enum(["ON_TARGET", "BELOW", "NO_DATA", "OUTSIDE"]),
  value: z.number().nullable(),
  total: z.number().nullable(),
  weeks: z
    .array(
      z.object({ week: z.number(), start: z.string(), value: z.number(), complete: z.boolean() }),
    )
    .optional(),
  missing: z.array(z.string()).optional(),
}) satisfies z.ZodType<Metric>;
export const metricsSchema: z.ZodType<SuccessMetrics> = z.object({
  window: z.object({
    start: z.string(),
    end: z.string(),
    today: z.string(),
    week: z.number().nullable(),
    finished: z.boolean(),
  }),
  metrics: z.array(metricSchema),
});

export const routineSuggestionsSchema = z.object({
  proposals: z.array(z.unknown()),
  aiStatus: z.enum(["OK", "FALLBACK"]),
});
