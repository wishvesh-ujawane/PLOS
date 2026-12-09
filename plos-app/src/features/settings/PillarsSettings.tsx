"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowDown, ArrowLeft, ArrowUp } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Notice } from "@/components/ui/notice";
import { notify } from "@/components/ui/toast";
import { IconButton } from "@/components/ui/tooltip";
import { PillarsStep } from "@/features/onboarding/SimpleSteps";
import { useReorderPillars } from "@/features/onboarding/use-onboarding";
import { usePillarOptions } from "@/features/tasks/use-tasks";
import { ApiError } from "@/lib/query";

/** Settings → Pillars (DESIGN §14.13): rename and reorder the eight pillars. */
export function PillarsSettings() {
  const pillars = usePillarOptions();
  const reorder = useReorderPillars();
  const [error, setError] = React.useState<string | null>(null);
  const list = pillars.data ?? [];

  async function move(index: number, by: -1 | 1) {
    const ids = list.map((p) => p.id);
    const target = index + by;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target]!, ids[index]!];
    setError(null);
    try {
      await reorder.mutateAsync(ids);
      notify("Order saved");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't save the order. Try again.");
    }
  }

  return (
    <div className="mx-auto max-w-[720px] space-y-4">
      <Link
        href="/settings"
        className="inline-flex items-center gap-1 text-small font-semibold text-accent hover:underline"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Settings
      </Link>
      <h1 className="text-title font-semibold">Pillars</h1>
      <Card as="section" aria-labelledby="names-heading">
        <CardHeader>
          <CardTitle as="h2" id="names-heading">
            Names
          </CardTitle>
        </CardHeader>
        <CardContent>
          <PillarsStep />
        </CardContent>
      </Card>
      <Card as="section" aria-labelledby="order-heading">
        <CardHeader>
          <CardTitle as="h2" id="order-heading">
            Order
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-small text-ink-muted">The Board shows the pillars in this order.</p>
          {error ? <Notice tone="danger">{error}</Notice> : null}
          {pillars.isError ? (
            <Notice tone="danger">Couldn&apos;t load your pillars. Refresh to try again.</Notice>
          ) : (
            <ol aria-label="Pillar order">
              {list.map((p, i) => (
                <li
                  key={p.id}
                  className="flex items-center justify-between gap-2 border-t border-line py-1 first:border-t-0"
                >
                  <span className="text-body">{p.name}</span>
                  <span className="flex gap-1">
                    <IconButton
                      label={`Move ${p.name} up`}
                      disabled={i === 0 || reorder.isPending}
                      onClick={() => void move(i, -1)}
                    >
                      <ArrowUp aria-hidden="true" />
                    </IconButton>
                    <IconButton
                      label={`Move ${p.name} down`}
                      disabled={i === list.length - 1 || reorder.isPending}
                      onClick={() => void move(i, 1)}
                    >
                      <ArrowDown aria-hidden="true" />
                    </IconButton>
                  </span>
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
