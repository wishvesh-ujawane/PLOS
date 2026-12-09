"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Switch } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { notify } from "@/components/ui/toast";
import { fromTimeInput, toTimeInput } from "@/features/planning/timeline";
import {
  NOTIFICATION_INFO,
  NOTIFICATION_TYPES,
  isScheduledType,
  type Channel,
  type NotificationType,
} from "@/lib/notifications";
import { ApiError } from "@/lib/query";
import { DevicesCard, PushPrompt } from "./DevicesCard";
import { pushState } from "./push-client";
import {
  useDevices,
  usePrefs,
  useQuietHours,
  useSavePrefs,
  useSaveQuietHours,
  type Pref,
} from "./use-notifications";

const message = (err: unknown) =>
  err instanceof ApiError ? err.message : "Couldn't save. Check your connection and try again.";

/** Settings → Notifications (DESIGN §14.13, §8.27; PRD FR-NOT-01..05). */
export function NotificationsSettings() {
  return (
    <div className="mx-auto max-w-[720px] space-y-4">
      <Link
        href="/settings"
        className="inline-flex items-center gap-1 text-small font-semibold text-accent hover:underline"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Settings
      </Link>
      <h1 className="text-title font-semibold">Notifications</h1>
      <p className="text-body text-ink-muted">
        Reminders never include amounts, health values or other people&apos;s details; they link
        into PLOS. When push can&apos;t reach a device, the reminder comes by email.
      </p>
      <RemindersCard />
      <QuietHoursCard />
      <DevicesCard />
    </div>
  );
}

function RemindersCard() {
  const prefs = usePrefs();
  const devices = useDevices();
  const save = useSavePrefs();
  const [draft, setDraft] = React.useState<Pref[] | null>(null);
  const [prompting, setPrompting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const current = draft ?? prefs.data;

  const pref = (type: NotificationType, channel: Channel) =>
    current?.find((p) => p.type === type && p.channel === channel);

  function update(type: NotificationType, change: Partial<Pref>, channel?: Channel) {
    if (!current) return;
    setDraft(
      current.map((p) =>
        p.type === type && (!channel || p.channel === channel) ? { ...p, ...change } : p,
      ),
    );
    // DESIGN §8.27: turning push on is the moment to ask about this device.
    const state = pushState();
    if (channel === "PUSH" && change.enabled && devices.data?.length === 0 && state === "default") {
      setPrompting(true);
    }
  }

  async function submit() {
    if (!draft) return;
    setError(null);
    try {
      await save.mutateAsync(draft);
      setDraft(null);
      notify("Reminders saved");
    } catch (err) {
      setError(message(err));
    }
  }

  return (
    <Card as="section" aria-labelledby="reminders-heading">
      <CardHeader>
        <CardTitle as="h2" id="reminders-heading">
          Reminders
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {prompting ? <PushPrompt onDone={() => setPrompting(false)} /> : null}
        {prefs.isError ? (
          <Notice tone="danger">Couldn&apos;t load your reminders. Refresh to try again.</Notice>
        ) : !current ? (
          <p role="status" className="text-body text-ink-muted">
            Loading reminders…
          </p>
        ) : (
          NOTIFICATION_TYPES.map((type) => {
            const info = NOTIFICATION_INFO[type];
            const push = pref(type, "PUSH");
            const email = pref(type, "EMAIL");
            return (
              <fieldset
                key={type}
                className="space-y-3 border-t border-line pt-3 first:border-t-0 first:pt-0"
              >
                <legend className="text-body font-semibold text-ink">{info.label}</legend>
                <p className="text-small text-ink-muted">{info.description}</p>
                <div className="grid gap-3 tablet:grid-cols-3 tablet:items-end">
                  {isScheduledType(type) ? (
                    <Field label="Time">
                      {(control) => (
                        <Input
                          {...control}
                          type="time"
                          step={300}
                          value={push?.timeMin != null ? toTimeInput(push.timeMin) : ""}
                          onChange={(e) => {
                            const minutes = fromTimeInput(e.target.value);
                            if (minutes !== null) update(type, { timeMin: minutes });
                          }}
                        />
                      )}
                    </Field>
                  ) : (
                    <p className="text-small text-ink-muted">At each dose time</p>
                  )}
                  <Switch
                    label="Push"
                    checked={push?.enabled ?? false}
                    onChange={(on) => update(type, { enabled: on }, "PUSH")}
                  />
                  <Switch
                    label="Email"
                    checked={email?.enabled ?? false}
                    onChange={(on) => update(type, { enabled: on }, "EMAIL")}
                  />
                </div>
              </fieldset>
            );
          })
        )}
        {error ? <Notice tone="danger">{error}</Notice> : null}
        {draft ? (
          <div className="flex gap-2">
            <Button onClick={() => void submit()} loading={save.isPending}>
              Save reminders
            </Button>
            <Button variant="ghost" onClick={() => setDraft(null)}>
              Cancel
            </Button>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

function QuietHoursCard() {
  const me = useQuietHours();
  const save = useSaveQuietHours();
  const [times, setTimes] = React.useState<{ start: string; end: string } | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const user = me.data?.user;
  const current =
    times ??
    (user ? { start: toTimeInput(user.quietStartMin), end: toTimeInput(user.quietEndMin) } : null);

  async function submit() {
    if (!current) return;
    const quietStartMin = fromTimeInput(current.start);
    const quietEndMin = fromTimeInput(current.end);
    if (quietStartMin === null || quietEndMin === null) {
      setError("Enter both times.");
      return;
    }
    setError(null);
    try {
      await save.mutateAsync({ quietStartMin, quietEndMin });
      setTimes(null);
      notify("Quiet hours saved");
    } catch (err) {
      setError(message(err));
    }
  }

  return (
    <Card as="section" aria-labelledby="quiet-heading">
      <CardHeader>
        <CardTitle as="h2" id="quiet-heading">
          Quiet hours
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-small text-ink-muted">
          Nothing is sent in this time except medicine reminders. A reminder due now is sent when
          quiet hours end.
        </p>
        {me.isError ? (
          <Notice tone="danger">Couldn&apos;t load your quiet hours. Refresh to try again.</Notice>
        ) : !current ? (
          <p role="status" className="text-body text-ink-muted">
            Loading quiet hours…
          </p>
        ) : (
          <div className="grid gap-3 tablet:grid-cols-2">
            <Field label="From">
              {(control) => (
                <Input
                  {...control}
                  type="time"
                  step={300}
                  value={current.start}
                  onChange={(e) => setTimes({ ...current, start: e.target.value })}
                />
              )}
            </Field>
            <Field label="To">
              {(control) => (
                <Input
                  {...control}
                  type="time"
                  step={300}
                  value={current.end}
                  onChange={(e) => setTimes({ ...current, end: e.target.value })}
                />
              )}
            </Field>
          </div>
        )}
        {error ? <Notice tone="danger">{error}</Notice> : null}
        {times ? (
          <Button onClick={() => void submit()} loading={save.isPending}>
            Save quiet hours
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}
