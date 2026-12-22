import { addDays, formatDay, todayIst } from "@/lib/dates";
import { isoWeekday } from "@/lib/planning";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Alert, Image, StyleSheet, View } from "react-native";
import { z } from "zod";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { Field } from "~/components/ui/Field";
import { DateField } from "~/components/ui/Fields";
import { Notice } from "~/components/ui/Notice";
import { Progress } from "~/components/ui/Progress";
import { Sheet } from "~/components/ui/Sheet";
import { useToast } from "~/components/ui/Toast";
import { useCreateRequest } from "~/features/shared/use-create-request";
import { useSaving } from "~/features/shared/use-save-edit";
import { QueryRegion } from "~/features/shell/QueryRegion";
import { ApiError } from "~/lib/api/client";
import { useApi, useSyncStatus } from "~/lib/sync/provider";
import { radius, space } from "~/lib/theme";

/**
 * Focus and visions on the Board (PRD FR-FOC-*). The web declares these shapes
 * in its component, so they follow API.md. Changes are online-only; vision
 * pictures are added on the web, and the phone shows them.
 */
const focusSchema = z
  .object({
    id: z.string(),
    text: z.string(),
    why: z.string().nullable(),
    startDate: z.string(),
    endDate: z.string(),
    dayNumber: z.number(),
    ended: z.boolean(),
  })
  .nullable();
const visionsSchema = z.array(
  z.object({
    id: z.string(),
    title: z.string(),
    icon: z.string().nullable(),
    imageUrl: z.string().nullable(),
    targetDate: z.string().nullable(),
  }),
);
type Focus = NonNullable<z.infer<typeof focusSchema>>;

const FOCUS_DAYS = 90;
const NEEDS_CONNECTION = "Needs a connection";
const errorText = (err: unknown) =>
  err instanceof ApiError ? err.message : "Couldn't save. Try again.";

function useFocusChanges() {
  const api = useApi();
  const create = useCreateRequest();
  const client = useQueryClient();
  // Not waited for: a form is done when the server has answered.
  const refresh = () => {
    void Promise.all([
      client.invalidateQueries({ queryKey: ["focus"] }),
      client.invalidateQueries({ queryKey: ["visions"] }),
      client.invalidateQueries({ queryKey: ["board"] }),
    ]);
  };
  const send = (method: "POST" | "PATCH" | "DELETE", path: string, body?: unknown) =>
    api.request(path, { method, ...(body !== undefined ? { body } : {}), schema: z.unknown() });
  return {
    start: useMutation({
      mutationFn: (body: { text: string; why?: string; startDate: string }) =>
        create("/api/focus", body, z.unknown()),
      onSettled: refresh,
    }),
    update: useMutation({
      mutationFn: ({ id, body }: { id: string; body: unknown }) =>
        send("PATCH", `/api/focus/${id}`, body),
      onSettled: refresh,
    }),
    addVision: useMutation({
      mutationFn: (body: unknown) => send("POST", "/api/visions", body),
      onSettled: refresh,
    }),
    removeVision: useMutation({
      mutationFn: (id: string) => send("DELETE", `/api/visions/${id}`),
      onSettled: refresh,
    }),
  };
}

/** The 90-day focus (DESIGN §14.1): day N of 90, the why, and finish or let go. */
export function FocusCard() {
  const api = useApi();
  const { online } = useSyncStatus();
  const changes = useFocusChanges();
  const toast = useToast();
  const focus = useQuery({
    queryKey: ["focus"],
    queryFn: async ({ signal }) =>
      (await api.request("/api/focus", { schema: focusSchema, signal })).data,
  });
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const finish = (current: Focus, status: "COMPLETED" | "ABANDONED") =>
    Alert.alert(
      status === "COMPLETED" ? "Mark this focus done?" : "Let this focus go?",
      current.text,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: status === "COMPLETED" ? "Done" : "Let go",
          onPress: () =>
            changes.update.mutate(
              { id: current.id, body: { status } },
              {
                onSuccess: () => toast(status === "COMPLETED" ? "Focus done" : "Focus closed"),
                onError: (e) => setError(errorText(e)),
              },
            ),
        },
      ],
    );

  return (
    <Card>
      <AppText variant="eyebrow" strong tone="accent">
        90-DAY FOCUS
      </AppText>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <QueryRegion
        query={focus}
        what="your focus"
        isEmpty={(f) => f === null || f.ended}
        empty={
          <>
            <AppText tone="inkMuted">Pick one thing to move forward over the next 90 days.</AppText>
            <Button
              label="Start a focus"
              variant="secondary"
              disabled={!online}
              accessibilityHint={online ? undefined : NEEDS_CONNECTION}
              onPress={() => setStarting(true)}
            />
          </>
        }
      >
        {(f) =>
          f && (
            <>
              <AppText variant="subheading" strong>
                {f.text}
              </AppText>
              {f.why ? <AppText tone="inkMuted">{f.why}</AppText> : null}
              <Progress
                label="Focus"
                value={Math.min(f.dayNumber / FOCUS_DAYS, 1)}
                caption={`Day ${f.dayNumber} of ${FOCUS_DAYS} · ends ${formatDay(f.endDate)}`}
              />
              <View style={styles.row}>
                <Button
                  label="Mark done"
                  variant="secondary"
                  disabled={!online}
                  accessibilityHint={online ? undefined : NEEDS_CONNECTION}
                  onPress={() => finish(f, "COMPLETED")}
                />
                <Button
                  label="Let go"
                  variant="ghost"
                  disabled={!online}
                  accessibilityHint={online ? undefined : NEEDS_CONNECTION}
                  onPress={() => finish(f, "ABANDONED")}
                />
              </View>
            </>
          )
        }
      </QueryRegion>
      <StartFocusSheet open={starting} onClose={() => setStarting(false)} />
    </Card>
  );
}

function StartFocusSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const today = todayIst();
  const changes = useFocusChanges();
  const toast = useToast();
  const saving = useSaving(open ? "new" : null);
  const [text, setText] = useState("");
  const [why, setWhy] = useState("");
  const [startDate, setStartDate] = useState(today);
  const [error, setError] = useState<string | undefined>();
  return (
    <Sheet
      open={open}
      title="Start a 90-day focus"
      onClose={onClose}
      busy={saving.pending}
      footer={
        <Button
          label="Start"
          fill
          loading={saving.pending}
          onPress={() => {
            if (!text.trim()) return setError("Write what you'll focus on.");
            saving.run(
              () =>
                changes.start.mutateAsync({
                  text: text.trim(),
                  ...(why.trim() ? { why: why.trim() } : {}),
                  startDate,
                }),
              {
                saved: () => {
                  toast("Focus started");
                  onClose();
                },
                failed: (e) => setError(errorText(e)),
              },
            );
          }}
        />
      }
    >
      <Field label="Focus" value={text} maxLength={200} error={error} onChangeText={setText} />
      <Field
        label="Why it matters (optional)"
        value={why}
        maxLength={500}
        multiline
        onChangeText={setWhy}
      />
      <DateField
        label="Starts"
        value={startDate}
        shortcuts={[
          { label: "Today", value: today },
          { label: "Next Monday", value: addDays(today, 8 - isoWeekday(today)) },
        ]}
        onChange={setStartDate}
      />
    </Sheet>
  );
}

/** The vision board (DESIGN §8.23): pictures or emoji, titles and target dates. */
export function VisionsCard() {
  const api = useApi();
  const { online } = useSyncStatus();
  const changes = useFocusChanges();
  const toast = useToast();
  const visions = useQuery({
    queryKey: ["visions"],
    queryFn: async ({ signal }) =>
      (await api.request("/api/visions", { schema: visionsSchema, signal })).data,
  });
  const [adding, setAdding] = useState(false);
  const saving = useSaving(adding ? "new" : null);
  const [title, setTitle] = useState("");
  const [icon, setIcon] = useState("");
  const [error, setError] = useState<string | null>(null);
  return (
    <Card>
      <AppText variant="heading" strong accessibilityRole="header">
        Visions
      </AppText>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <QueryRegion
        query={visions}
        what="your visions"
        isEmpty={(list) => list.length === 0}
        empty={<AppText tone="inkMuted">No visions yet.</AppText>}
      >
        {(list) => (
          <View style={styles.grid}>
            {list.map((v) => (
              <View key={v.id} style={styles.vision}>
                <View
                  style={styles.picture}
                  accessible
                  accessibilityLabel={`${v.title}${v.targetDate ? `, by ${formatDay(v.targetDate)}` : ""}`}
                >
                  {v.imageUrl ? (
                    <Image
                      source={{ uri: v.imageUrl }}
                      style={styles.image}
                      accessibilityIgnoresInvertColors
                    />
                  ) : (
                    <AppText variant="display">{v.icon ?? "✨"}</AppText>
                  )}
                  <AppText strong numberOfLines={2}>
                    {v.title}
                  </AppText>
                  {v.targetDate ? (
                    <AppText
                      variant="small"
                      tone="inkMuted"
                    >{`By ${formatDay(v.targetDate)}`}</AppText>
                  ) : null}
                </View>
                <Button
                  label="Remove"
                  accessibilityLabel={`Remove '${v.title}'`}
                  accessibilityHint={online ? undefined : NEEDS_CONNECTION}
                  variant="ghost"
                  disabled={!online}
                  onPress={() =>
                    Alert.alert(`Remove '${v.title}'?`, "This can't be undone.", [
                      { text: "Cancel", style: "cancel" },
                      {
                        text: "Remove",
                        style: "destructive",
                        onPress: () =>
                          changes.removeVision.mutate(v.id, {
                            onError: (e) => setError(errorText(e)),
                          }),
                      },
                    ])
                  }
                />
              </View>
            ))}
          </View>
        )}
      </QueryRegion>
      <Button
        label="Add a vision"
        variant="secondary"
        disabled={!online}
        accessibilityHint={online ? undefined : NEEDS_CONNECTION}
        onPress={() => setAdding(true)}
      />
      <Sheet
        open={adding}
        title="Add a vision"
        onClose={() => setAdding(false)}
        busy={saving.pending}
      >
        <Field label="Title" value={title} maxLength={120} onChangeText={setTitle} />
        <Field
          label="Emoji (optional)"
          hint="Pictures are added on the web."
          value={icon}
          maxLength={16}
          onChangeText={setIcon}
        />
        <Button
          label="Add vision"
          fill
          loading={saving.pending}
          onPress={() => {
            if (!title.trim()) return setError("Enter a title.");
            saving.run(
              () =>
                changes.addVision.mutateAsync({
                  title: title.trim(),
                  ...(icon.trim() ? { icon: icon.trim() } : {}),
                }),
              {
                saved: () => {
                  toast("Vision added");
                  setTitle("");
                  setIcon("");
                  setAdding(false);
                },
                failed: (e) => setError(errorText(e)),
              },
            );
          }}
        />
      </Sheet>
    </Card>
  );
}

const IMAGE = 120;

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: space[3] },
  vision: { width: IMAGE, gap: space[1] },
  picture: { gap: space[1] },
  image: { width: IMAGE, height: IMAGE, borderRadius: radius.md },
});
