"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { StatusChip } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { SkeletonRegion } from "@/components/ui/skeleton";
import { notify } from "@/components/ui/toast";
import { diffDays, formatRelativeDay, todayIst } from "@/lib/dates";
import { ApiError } from "@/lib/query";
import { pushState, subscribeThisDevice, type PushState } from "./push-client";
import {
  useDevices,
  useRegisterDevice,
  useRemoveDevice,
  useSendTest,
  type Device,
} from "./use-notifications";

const message = (err: unknown, fallback: string) =>
  err instanceof ApiError ? err.message : fallback;

/**
 * The push permission prompt (DESIGN §8.27): our own explanation first, then
 * the browser's dialog on Allow. Shown only after an owner action.
 */
export function PushPrompt({ onDone }: { onDone: () => void }) {
  const register = useRegisterDevice();
  const [state, setState] = React.useState<PushState>(() => pushState());
  const [busy, setBusy] = React.useState(false);

  async function allow() {
    setBusy(true);
    try {
      const sub = await subscribeThisDevice();
      if (!sub) {
        setState(pushState());
        return;
      }
      await register.mutateAsync(sub);
      notify("This device will get reminders");
      onDone();
    } catch (err) {
      notify(message(err, "Couldn't set up this device. Try again."));
    } finally {
      setBusy(false);
    }
  }

  if (state === "unsupported" || state === "unconfigured") {
    return (
      <Notice tone="neutral">
        {state === "unsupported"
          ? "This browser can't show push notifications. Reminders will go to your email."
          : "Push isn't set up on this server yet. Reminders will go to your email."}
      </Notice>
    );
  }
  if (state === "denied") {
    return (
      <Notice tone="attention">
        <span>Notifications are blocked on this device. Reminders will go to your email.</span>
        <details className="mt-1">
          <summary className="cursor-pointer font-semibold">How to turn them on</summary>
          <p className="mt-1 text-small">
            Chrome and Edge: select the icon left of the address bar, open Site settings and set
            Notifications to Allow. On Android, also allow notifications for the browser in the
            phone&apos;s settings. Then come back and choose Set up this device.
          </p>
        </details>
      </Notice>
    );
  }
  return (
    <Notice
      tone="neutral"
      action={
        <div className="flex gap-2">
          <Button size="sm" onClick={() => void allow()} loading={busy}>
            Allow
          </Button>
          <Button size="sm" variant="ghost" onClick={onDone}>
            Not now
          </Button>
        </div>
      }
    >
      Allow notifications on this device to get reminders. You can turn them off anytime.
    </Notice>
  );
}

/** The app sets its reminders a week ahead; after that without it, they come by email. */
const APP_SEEN_DAYS = 7;

const appMissing = (d: Device, today: string) =>
  d.kind === "FCM" &&
  (!d.lastSeenAt || diffDays(todayIst(new Date(d.lastSeenAt)), today) > APP_SEEN_DAYS);

function statusOf(
  d: Device,
  today: string,
): { label: string; tone: "ok" | "danger" | "attention" } {
  if (!d.active) return { label: d.kind === "FCM" ? "Not connected" : "Blocked", tone: "danger" };
  if (appMissing(d, today)) return { label: "Not seen lately", tone: "attention" };
  return d.failureCount > 0
    ? { label: "Failing", tone: "attention" }
    : { label: "Active", tone: "ok" };
}

/** Devices (DESIGN §8.27): label, status, Send test, Remove; plus a test email. */
export function DevicesCard() {
  const devices = useDevices();
  const remove = useRemoveDevice();
  const test = useSendTest();
  const [prompting, setPrompting] = React.useState(false);
  const today = todayIst();

  async function sendTest(body: { channel: "PUSH" | "EMAIL"; subscriptionId?: string }) {
    try {
      const r = await test.mutateAsync(body);
      notify(
        r.status === "SENT"
          ? body.channel === "EMAIL"
            ? "Test email sent"
            : "Test notification sent"
          : r.status === "SKIPPED"
            ? "No active device to send to"
            : body.channel === "EMAIL"
              ? "Couldn't send the test email. Try again later."
              : "Couldn't send the test. Check the device's status.",
      );
    } catch (err) {
      notify(message(err, "Couldn't send the test. Try again."));
    }
  }

  return (
    <Card as="section" aria-labelledby="devices-heading">
      <CardHeader>
        <CardTitle as="h2" id="devices-heading">
          Devices
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {devices.isError ? (
          <Notice tone="danger">Couldn&apos;t load your devices. Refresh to try again.</Notice>
        ) : !devices.data ? (
          <SkeletonRegion label="Loading devices" />
        ) : devices.data.length === 0 ? (
          <p className="text-body text-ink-muted">
            No device gets push notifications yet, so reminders go to your email.
          </p>
        ) : (
          <ul aria-label="Push devices">
            {devices.data.map((d) => {
              const s = statusOf(d, today);
              return (
                <li
                  key={d.id}
                  className="flex flex-wrap items-center justify-between gap-2 border-t border-line py-2 first:border-t-0"
                >
                  <div>
                    <p className="text-body font-semibold">{d.deviceLabel}</p>
                    <p className="text-small text-ink-muted">
                      {d.lastSuccessAt
                        ? `Last delivered ${formatRelativeDay(todayIst(new Date(d.lastSuccessAt)), today)}`
                        : "Nothing delivered yet"}
                    </p>
                    {d.active && appMissing(d, today) ? (
                      <p className="text-small text-ink-muted">
                        Open the app to get reminders on the phone. Until then they come by email.
                      </p>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusChip tone={s.tone}>{s.label}</StatusChip>
                    <Button
                      size="sm"
                      variant="secondary"
                      aria-label={`Send a test to ${d.deviceLabel}`}
                      loading={test.isPending && test.variables.subscriptionId === d.id}
                      onClick={() => void sendTest({ channel: "PUSH", subscriptionId: d.id })}
                    >
                      Send test
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive-ghost"
                      aria-label={`Remove ${d.deviceLabel}`}
                      loading={remove.isPending && remove.variables === d.id}
                      onClick={() =>
                        remove.mutate(d.id, {
                          onSuccess: () => notify("Device removed"),
                          onError: (err) => notify(message(err, "Couldn't remove it. Try again.")),
                        })
                      }
                    >
                      Remove
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {prompting ? <PushPrompt onDone={() => setPrompting(false)} /> : null}
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setPrompting(true)}>
            Set up this device
          </Button>
          <Button
            variant="ghost"
            loading={test.isPending && test.variables.channel === "EMAIL"}
            onClick={() => void sendTest({ channel: "EMAIL" })}
          >
            Send a test email
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
