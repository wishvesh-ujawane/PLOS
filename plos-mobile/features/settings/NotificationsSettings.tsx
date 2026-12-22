import { formatDay, todayIst } from "@/lib/dates";
import {
  NOTIFICATION_INFO,
  NOTIFICATION_TYPES,
  isScheduledType,
  type NotificationType,
} from "@/lib/notifications";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { StatusChip } from "~/components/ui/Chip";
import { Field } from "~/components/ui/Field";
import { SwitchField } from "~/components/ui/Fields";
import { ListRow } from "~/components/ui/ListRow";
import { Notice } from "~/components/ui/Notice";
import { useToast } from "~/components/ui/Toast";
import { PhoneCard } from "~/features/notifications/PhoneCard";
import { useRefreshPhoneNotifications } from "~/features/notifications/PhoneNotifications";
import { QueryRegion } from "~/features/shell/QueryRegion";
import { parseTime, timeText } from "~/features/shell/time";
import { space } from "~/lib/theme";
import {
  errorText,
  useDevices,
  useMe,
  useOnline,
  usePrefs,
  useSettingsChanges,
  type Me,
  type Pref,
} from "./hooks";

const validTime = (minutes: number | null): minutes is number =>
  minutes !== null && !Number.isNaN(minutes);

/**
 * Notifications (DESIGN §14.13, §17.4): this phone, each type on push and
 * email with its time, quiet hours, and the devices. Saving rebuilds the
 * reminders this phone sets for itself (ARCHITECTURE §19.6).
 */
export function NotificationsSection() {
  const prefs = usePrefs();
  const me = useMe();
  const pushOn = (prefs.data ?? []).some((p) => p.channel === "PUSH" && p.enabled);
  return (
    <>
      <PhoneCard pushOn={pushOn} />
      <QueryRegion
        query={prefs}
        what="your notification settings"
        isEmpty={() => false}
        empty={null}
      >
        {(p) => <PrefsForm key={JSON.stringify(p)} prefs={p} />}
      </QueryRegion>
      <QueryRegion query={me} what="your quiet hours" isEmpty={() => false} empty={null}>
        {(m) => (
          <QuietHoursCard key={`${m.user.quietStartMin}-${m.user.quietEndMin}`} me={m.user} />
        )}
      </QueryRegion>
      <DevicesCard />
    </>
  );
}
function PrefsForm({ prefs }: { prefs: Pref[] }) {
  const { online, hint } = useOnline();
  const refreshPhone = useRefreshPhoneNotifications();
  const changes = useSettingsChanges();
  const toast = useToast();
  const [rows, setRows] = useState(prefs);
  // Times as typed; checked on save, so "7:" can be typed on the way to "7:30".
  const [times, setTimes] = useState<Partial<Record<NotificationType, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const find = (type: NotificationType, channel: Pref["channel"]) =>
    rows.find((r) => r.type === type && r.channel === channel);
  const toggle = (type: NotificationType, channel: Pref["channel"], enabled: boolean) =>
    setRows((cur) =>
      cur.map((r) => (r.type === type && r.channel === channel ? { ...r, enabled } : r)),
    );
  const shownTime = (type: NotificationType) =>
    times[type] ??
    timeText(
      find(type, "PUSH")?.timeMin ??
        find(type, "EMAIL")?.timeMin ??
        NOTIFICATION_INFO[type].defaultTimeMin,
    );

  function save() {
    const next: Pref[] = [];
    for (const row of rows) {
      if (!isScheduledType(row.type)) {
        next.push(row);
        continue;
      }
      const minutes = parseTime(shownTime(row.type));
      if (!validTime(minutes))
        return setError(`Use a time like 6:30 for ${NOTIFICATION_INFO[row.type].label}.`);
      next.push({ ...row, timeMin: minutes });
    }
    setError(null);
    changes.prefs.mutate(next, {
      onSuccess: () => {
        toast("Notifications saved");
        refreshPhone().catch(() => undefined);
      },
      onError: (e) => setError(errorText(e)),
    });
  }

  return (
    <Card>
      {NOTIFICATION_TYPES.map((type) => {
        const info = NOTIFICATION_INFO[type];
        return (
          <View key={type} style={styles.pref}>
            <AppText strong>{info.label}</AppText>
            <AppText variant="small" tone="inkMuted">
              {info.description}
            </AppText>
            <SwitchField
              label="Push"
              accessibilityLabel={`${info.label}: push`}
              value={find(type, "PUSH")?.enabled ?? false}
              onChange={(enabled) => toggle(type, "PUSH", enabled)}
            />
            <SwitchField
              label="Email"
              accessibilityLabel={`${info.label}: email`}
              value={find(type, "EMAIL")?.enabled ?? false}
              onChange={(enabled) => toggle(type, "EMAIL", enabled)}
            />
            {isScheduledType(type) ? (
              <Field
                label="Time"
                accessibilityLabel={`${info.label}: time`}
                value={shownTime(type)}
                maxLength={5}
                keyboardType="numbers-and-punctuation"
                onChangeText={(v) => setTimes((cur) => ({ ...cur, [type]: v }))}
              />
            ) : null}
          </View>
        );
      })}
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Button
        label="Save notifications"
        disabled={!online}
        accessibilityHint={hint}
        loading={changes.prefs.isPending}
        onPress={save}
      />
    </Card>
  );
}

function QuietHoursCard({ me }: { me: Me }) {
  const { online, hint } = useOnline();
  const refreshPhone = useRefreshPhoneNotifications();
  const changes = useSettingsChanges();
  const toast = useToast();
  const [start, setStart] = useState(timeText(me.quietStartMin));
  const [end, setEnd] = useState(timeText(me.quietEndMin));
  const [error, setError] = useState<string | null>(null);
  const changed = start !== timeText(me.quietStartMin) || end !== timeText(me.quietEndMin);

  function save() {
    const quietStartMin = parseTime(start);
    const quietEndMin = parseTime(end);
    if (!validTime(quietStartMin) || !validTime(quietEndMin))
      return setError("Enter both times, like 22:00 and 6:30.");
    setError(null);
    changes.me.mutate(
      { quietStartMin, quietEndMin },
      {
        onSuccess: () => {
          toast("Quiet hours saved");
          refreshPhone().catch(() => undefined);
        },
        onError: (e) => setError(errorText(e)),
      },
    );
  }

  return (
    <Card>
      <AppText variant="heading" strong accessibilityRole="header">
        Quiet hours
      </AppText>
      <AppText variant="small" tone="inkMuted">
        Nothing is sent in this time except medicine reminders. A reminder due now is sent when
        quiet hours end.
      </AppText>
      <View style={styles.row}>
        <View style={styles.grow}>
          <Field
            label="From"
            value={start}
            maxLength={5}
            keyboardType="numbers-and-punctuation"
            onChangeText={setStart}
          />
        </View>
        <View style={styles.grow}>
          <Field
            label="To"
            value={end}
            maxLength={5}
            keyboardType="numbers-and-punctuation"
            onChangeText={setEnd}
          />
        </View>
      </View>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {changed ? (
        <Button
          label="Save quiet hours"
          disabled={!online}
          accessibilityHint={hint}
          loading={changes.me.isPending}
          onPress={save}
        />
      ) : null}
    </Card>
  );
}

function DevicesCard() {
  const devices = useDevices();
  const { online, hint } = useOnline();
  const changes = useSettingsChanges();
  const toast = useToast();
  const today = todayIst();
  const tested = (r: { status: "SENT" | "FAILED" | "SKIPPED" }, sent: string) =>
    toast(
      r.status === "SENT"
        ? sent
        : r.status === "SKIPPED"
          ? "No device is set up for push yet."
          : "Couldn't send it. Try again.",
    );
  return (
    <Card>
      <AppText variant="heading" strong accessibilityRole="header">
        Devices
      </AppText>
      <QueryRegion
        query={devices}
        what="your devices"
        isEmpty={(l) => l.length === 0}
        empty={<AppText tone="inkMuted">No devices get push notifications yet.</AppText>}
      >
        {(list) =>
          list.map((d, index) => (
            <View key={d.id}>
              <ListRow
                first={index === 0}
                title={d.deviceLabel}
                secondary={
                  d.lastSuccessAt
                    ? `Last sent ${formatDay(todayIst(new Date(d.lastSuccessAt)), { today })}`
                    : "Nothing sent yet"
                }
                trailing={
                  <StatusChip
                    label={!d.active ? "Blocked" : d.failureCount > 0 ? "Failing" : "Active"}
                    tone={!d.active ? "danger" : d.failureCount > 0 ? "attention" : "accent"}
                  />
                }
              />
              <View style={styles.row}>
                <Button
                  label="Send test"
                  accessibilityLabel={`Send a test to ${d.deviceLabel}`}
                  variant="ghost"
                  disabled={!online}
                  accessibilityHint={hint}
                  onPress={() =>
                    changes.test.mutate(
                      { channel: "PUSH", subscriptionId: d.id },
                      { onSuccess: (r) => tested(r, "Test sent") },
                    )
                  }
                />
                <Button
                  label="Remove"
                  accessibilityLabel={`Remove ${d.deviceLabel}`}
                  variant="destructive-ghost"
                  disabled={!online}
                  accessibilityHint={hint}
                  onPress={() =>
                    changes.removeDevice.mutate(d.id, { onSuccess: () => toast("Removed") })
                  }
                />
              </View>
            </View>
          ))
        }
      </QueryRegion>
      <Button
        label="Send a test email"
        variant="secondary"
        disabled={!online}
        accessibilityHint={hint}
        onPress={() =>
          changes.test.mutate(
            { channel: "EMAIL" },
            { onSuccess: (r) => tested(r, "Test email sent") },
          )
        }
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-end", gap: space[2] },
  grow: { flex: 1 },
  pref: { gap: space[1], paddingVertical: space[2] },
});
