import { formatDay, todayIst } from "@/lib/dates";
import { PILLARS, PILLAR_KEYS, type PillarKey } from "@/lib/pillars";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { z } from "zod";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { StatusChip } from "~/components/ui/Chip";
import { Field } from "~/components/ui/Field";
import { ListRow } from "~/components/ui/ListRow";
import { Notice } from "~/components/ui/Notice";
import { Progress } from "~/components/ui/Progress";
import { useToast } from "~/components/ui/Toast";
import { ChangedElsewhere } from "~/features/shared/ChangedElsewhere";
import { useEdits } from "~/features/shared/use-edits";
import { openLink } from "~/features/shell/links";
import { QueryRegion } from "~/features/shell/QueryRegion";
import { ApiError } from "~/lib/api/client";
import { useApi, useSyncStatus } from "~/lib/sync/provider";
import { pillarColour, space, useTheme } from "~/lib/theme";

/** Pillar detail (API §7.3). The web declares the shape in its page, so it follows API.md here. */
const detailSchema = z.object({
  pillar: z.object({
    id: z.string(),
    key: z.enum(PILLAR_KEYS),
    name: z.string(),
    score: z.number().nullable(),
    nowText: z.string().nullable(),
    targetText: z.string().nullable(),
    nextText: z.string().nullable(),
    updatedAt: z.string(),
  }),
  signals: z.array(
    z.object({
      code: z.string(),
      text: z.string(),
      severity: z.enum(["INFO", "WARN", "ALERT"]),
      link: z.string().nullable(),
    }),
  ),
  goals: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      progress: z.number(),
      targetDate: z.string().nullable(),
    }),
  ),
  habits: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      streak: z.number(),
      doneToday: z.boolean(),
      dueToday: z.boolean(),
    }),
  ),
  openTasks: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      dueDate: z.string().nullable(),
      isOverdue: z.boolean(),
    }),
  ),
  scoreHistory: z.array(z.object({ weekStart: z.string(), score: z.number() })),
});

const TONE = { INFO: "neutral", WARN: "attention", ALERT: "danger" } as const;
const FIELDS = [
  { key: "nowText", label: "Now" },
  { key: "targetText", label: "Target" },
  { key: "nextText", label: "Next" },
] as const;

/** The pillar for a web path slug (`/pillars/health`), or null. */
export function pillarForSlug(slug: string): PillarKey | null {
  return PILLAR_KEYS.find((k) => PILLARS[k].slug === slug) ?? null;
}

/** A pillar (PRD FR-PIL-03, DESIGN §14.2): score, signals, status text, goals, habits, tasks, history. */
export function PillarScreen({ pillarKey }: { pillarKey: PillarKey }) {
  const { colors } = useTheme();
  const api = useApi();
  const client = useQueryClient();
  const { online } = useSyncStatus();
  const toast = useToast();
  const today = todayIst();
  const query = useQuery({
    queryKey: ["pillars", "detail", pillarKey],
    queryFn: async ({ signal }) =>
      (await api.request(`/api/pillars/${pillarKey}`, { schema: detailSchema, signal })).data,
  });
  const pillar = query.data?.pillar;
  const saved = {
    nowText: pillar?.nowText ?? "",
    targetText: pillar?.targetText ?? "",
    nextText: pillar?.nextText ?? "",
  };
  const edits = useEdits(saved, pillar?.id ?? null);
  const [error, setError] = useState<string | null>(null);
  // Status text is a setting, saved online with the version it was based on (API §3.5).
  const save = useMutation({
    mutationFn: ({
      id,
      field,
      value,
      version,
    }: {
      id: string;
      field: string;
      value: string;
      version: string;
    }) =>
      api.request(`/api/pillars/${id}`, {
        method: "PATCH",
        body: { [field]: value.trim() || null, expectedUpdatedAt: version },
        schema: z.unknown(),
      }),
    onSettled: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: ["pillars"] }),
        client.invalidateQueries({ queryKey: ["board"] }),
      ]),
  });

  return (
    <QueryRegion query={query} what="this pillar" isEmpty={() => false} empty={null}>
      {(d) => (
        <>
          <View style={styles.header}>
            <View style={styles.row}>
              <View style={[styles.dot, { backgroundColor: pillarColour(colors, d.pillar.key) }]} />
              <AppText variant="title" strong accessibilityRole="header">
                {d.pillar.name}
              </AppText>
            </View>
            <AppText variant="subheading">
              {d.pillar.score === null ? "Not rated yet" : `Score ${d.pillar.score} out of 10`}
            </AppText>
          </View>
          {error ? <Notice tone="danger">{error}</Notice> : null}
          {d.signals.map((s) => (
            <Notice
              key={s.code}
              tone={TONE[s.severity]}
              action={
                s.link ? (
                  <Button
                    label="Open"
                    accessibilityLabel={`Open: ${s.text}`}
                    variant="ghost"
                    onPress={() => void openLink(s.link ?? "")}
                  />
                ) : undefined
              }
            >
              {s.text}
            </Notice>
          ))}
          <Card>
            {FIELDS.map((f) => {
              const value = edits.form[f.key];
              const ask = edits.changedElsewhere.includes(f.key);
              return (
                <View key={f.key} style={styles.status}>
                  <Field
                    label={f.label}
                    value={value}
                    maxLength={500}
                    multiline
                    onChangeText={(v) => edits.patch({ [f.key]: v })}
                  />
                  {ask ? (
                    <ChangedElsewhere
                      what={`“${f.label}” text`}
                      about={d.pillar.name}
                      latest={saved[f.key]}
                      disabled={save.isPending}
                      onKeepMine={() => edits.keepMine(f.key)}
                      onUseLatest={() => edits.drop(f.key)}
                    />
                  ) : null}
                  {edits.changed.includes(f.key) ? (
                    <Button
                      label={`Save ${f.label}`}
                      variant="secondary"
                      disabled={!online || ask}
                      accessibilityHint={online ? undefined : "Needs a connection"}
                      loading={save.isPending && save.variables?.field === f.key}
                      onPress={() => {
                        setError(null);
                        const sent = edits.form;
                        save.mutate(
                          { id: d.pillar.id, field: f.key, value, version: d.pillar.updatedAt },
                          {
                            onSuccess: () => {
                              toast("Saved");
                              edits.saved(sent, { ...sent, [f.key]: value.trim() }, [f.key]);
                            },
                            onError: (err) =>
                              setError(
                                err instanceof ApiError ? err.message : "Couldn't save. Try again.",
                              ),
                          },
                        );
                      }}
                    />
                  ) : null}
                </View>
              );
            })}
          </Card>
          {d.goals.length > 0 ? (
            <Card>
              <AppText variant="heading" strong accessibilityRole="header">
                Goals
              </AppText>
              {d.goals.map((g) => (
                <Progress
                  key={g.id}
                  label={g.title}
                  value={g.progress / 100}
                  caption={`${g.progress}%${g.targetDate ? ` · by ${formatDay(g.targetDate)}` : ""}`}
                />
              ))}
              <Button label="Open goals" variant="ghost" onPress={() => router.push("/goals")} />
            </Card>
          ) : null}
          {d.habits.length > 0 ? (
            <Card>
              <AppText variant="heading" strong accessibilityRole="header">
                Habits
              </AppText>
              {d.habits.map((h, index) => (
                <ListRow
                  key={h.id}
                  first={index === 0}
                  title={h.title}
                  secondary={`${h.streak}-day streak${h.dueToday ? (h.doneToday ? " · done today" : " · due today") : ""}`}
                  onPress={() => router.push("/habits")}
                />
              ))}
            </Card>
          ) : null}
          {d.openTasks.length > 0 ? (
            <Card>
              <AppText variant="heading" strong accessibilityRole="header">
                Open tasks
              </AppText>
              {d.openTasks.map((t, index) => (
                <ListRow
                  key={t.id}
                  first={index === 0}
                  title={t.title}
                  secondary={
                    t.dueDate
                      ? `${t.isOverdue ? "Overdue · " : ""}${formatDay(t.dueDate, { today })}`
                      : undefined
                  }
                  trailing={t.isOverdue ? <StatusChip label="Overdue" tone="attention" /> : null}
                  onPress={() => router.push("/tasks")}
                />
              ))}
            </Card>
          ) : null}
          {d.scoreHistory.length > 0 ? (
            <Card>
              <AppText variant="heading" strong accessibilityRole="header">
                Score by week
              </AppText>
              {[...d.scoreHistory].reverse().map((s) => (
                <View key={s.weekStart} style={styles.tableRow}>
                  <AppText
                    variant="small"
                    tone="inkMuted"
                  >{`Week of ${formatDay(s.weekStart)}`}</AppText>
                  <AppText variant="small" strong>
                    {String(s.score)}
                  </AppText>
                </View>
              ))}
            </Card>
          ) : null}
        </>
      )}
    </QueryRegion>
  );
}

const DOT = 12;

const styles = StyleSheet.create({
  header: { gap: space[2] },
  row: { flexDirection: "row", alignItems: "center", gap: space[2] },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2 },
  status: { gap: space[2], paddingBottom: space[2] },
  tableRow: { flexDirection: "row", justifyContent: "space-between" },
});
