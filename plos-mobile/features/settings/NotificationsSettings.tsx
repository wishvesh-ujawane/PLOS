import { formatDay, todayIst } from "@/lib/dates";
import { NOTIFICATION_INFO, NOTIFICATION_TYPES, isScheduledType } from "@/lib/notifications";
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
import {
  ChangedElsewhere,
  ChooseFirst,
  EditClashes,
  sayOnOff,
} from "~/features/shared/ChangedElsewhere";
import { useEdits } from "~/features/shared/use-edits";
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
import { formFromPrefs, prefsFromForm, type SwitchKey, type TimeKey } from "./prefs-form";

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
        {(p) => <PrefsCard prefs={p} />}
      </QueryRegion>
      <QueryRegion query={me} what="your quiet hours" isEmpty={() => false} empty={null}>
        {(m) => <QuietHoursCard me={m.user} />}
      </QueryRegion>
      <DevicesCard />
    </>
  );
}

function PrefsCard({ prefs }: { prefs: Pref[] }) {
  const { online, hint } = useOnline();
  const refreshPhone = useRefreshPhoneNotifications();
  const changes = useSettingsChanges();
  const toast = useToast();
  // Only what was changed is kept, so a refresh never drops it (edits.ts).
  const edits = useEdits(formFromPrefs(prefs), "prefs");
  const { form } = edits;
  const [error, setError] = useState<string | null>(null);

  function save() {
    const checked = prefsFromForm(form, prefs);
    if (!checked.ok) return setError(checked.error);
    setError(null);
    changes.prefs.mutate(checked.prefs, {
      onSuccess: () => {
        edits.saved(form, checked.stored);
        toast("Notifications saved");
        refreshPhone().catch(() => undefined);
      },
      onError: (e) => setError(errorText(e)),
    });
  }

  /** The choice under a field that was also changed on another device. */
  const ask = (key: SwitchKey | TimeKey, what: string, about: string) => {
    if (!edits.changedElsewhere.includes(key)) return null;
    const latest = edits.latest[key];
    return (
      <ChangedElsewhere
        what={what}
        about={about}
        latest={typeof latest === "boolean" ? sayOnOff(latest) : latest}
        disabled={changes.prefs.isPending}
        onKeepMine={() => edits.keepMine(key)}
        onUseLatest={() => edits.drop(key)}
      />
    );
  };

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
              value={form[`${type}:PUSH`]}
              onChange={(enabled) => edits.patch({ [`${type}:PUSH`]: enabled })}
            />
            {ask(`${type}:PUSH`, "push setting", info.label)}
            <SwitchField
              label="Email"
              accessibilityLabel={`${info.label}: email`}
              value={form[`${type}:EMAIL`]}
              onChange={(enabled) => edits.patch({ [`${type}:EMAIL`]: enabled })}
            />
            {ask(`${type}:EMAIL`, "email setting", info.label)}
            {isScheduledType(type) ? (
              <>
                <Field
                  label="Time"
                  accessibilityLabel={`${info.label}: time`}
                  value={form[`${type}:TIME`]}
                  maxLength={5}
                  keyboardType="numbers-and-punctuation"
                  onChangeText={(time) => edits.patch({ [`${type}:TIME`]: time })}
                />
                {ask(`${type}:TIME`, "time", info.label)}
              </>
            ) : null}
          </View>
        );
      })}
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <ChooseFirst edits={edits} where="It's under the setting." />
      <Button
        label="Save notifications"
        disabled={!online || edits.changedElsewhere.length > 0}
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
  const edits = useEdits(
    { start: timeText(me.quietStartMin), end: timeText(me.quietEndMin) },
    "quiet-hours",
  );
  const { form } = edits;
  const [error, setError] = useState<string | null>(null);

  function save() {
    const quietStartMin = parseTime(form.start);
    const quietEndMin = parseTime(form.end);
    if (!validTime(quietStartMin) || !validTime(quietEndMin))
      return setError("Enter both times, like 22:00 and 6:30.");
    setError(null);
    changes.me.mutate(
      { quietStartMin, quietEndMin },
      {
        onSuccess: () => {
          edits.saved(form, { start: timeText(quietStartMin), end: timeText(quietEndMin) });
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
      <EditClashes
        edits={edits}
        about="Quiet hours"
        disabled={changes.me.isPending}
        words={{ start: "start time", end: "end time" }}
      />
      <View style={styles.row}>
        <View style={styles.grow}>
          <Field
            label="From"
            value={form.start}
            maxLength={5}
            keyboardType="numbers-and-punctuation"
            onChangeText={(start) => edits.patch({ start })}
          />
        </View>
        <View style={styles.grow}>
          <Field
            label="To"
            value={form.end}
            maxLength={5}
            keyboardType="numbers-and-punctuation"
            onChangeText={(end) => edits.patch({ end })}
          />
        </View>
      </View>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {edits.changed.length > 0 ? (
        <Button
          label="Save quiet hours"
          disabled={!online || edits.changedElsewhere.length > 0}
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
