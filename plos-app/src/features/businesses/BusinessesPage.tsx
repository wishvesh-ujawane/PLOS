"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { QueryRegion } from "@/components/layout/RegionBoundary";
import { StatusChip } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Sparkline } from "@/components/ui/charts/charts";
import { Money, Stat } from "@/components/ui/stat";
import { EmptyState } from "@/components/ui/states";
import { STAGE_LABELS, STATUS_LABELS } from "@/lib/businesses";
import { relativeDayInText, todayIst } from "@/lib/dates";
import { BusinessFormDialog, TargetDialog } from "./BusinessDialogs";
import { useBusinesses, type BusinessSummary } from "./use-businesses";

function kpiNumber(value: number): string {
  return value.toLocaleString("en-IN", { maximumFractionDigits: 2 });
}

function BusinessCard({ b, today }: { b: BusinessSummary; today: string }) {
  const star = b.northStar;
  return (
    <Card as="article" aria-labelledby={`biz-${b.id}`} className="h-full">
      <CardContent className="space-y-3 p-4">
        <div className="flex items-start justify-between gap-2">
          <h2 id={`biz-${b.id}`} className="text-subheading font-semibold">
            <Link href={`/businesses/${b.id}`} className="hover:underline">
              {b.name}
            </Link>
          </h2>
          <StatusChip tone={b.status === "ACTIVE" ? "ok" : "neutral"}>
            {STAGE_LABELS[b.stage]}
          </StatusChip>
        </div>
        {b.status !== "ACTIVE" ? (
          <p className="text-small text-ink-muted">{STATUS_LABELS[b.status]}</p>
        ) : null}
        {star ? (
          <div className="flex items-end justify-between gap-2">
            <div>
              <p className="text-small text-ink-muted">{star.name}</p>
              <p className="text-body font-semibold tabular">
                {star.value !== null ? `${kpiNumber(star.value)} ${star.unit}` : "No value yet"}
                {star.target !== null ? (
                  <span className="font-normal text-ink-muted"> of {kpiNumber(star.target)}</span>
                ) : null}
              </p>
            </div>
            <Sparkline
              values={star.points.map((p) => p.value)}
              label={`${star.name}, last ${star.points.length} weeks`}
            />
          </div>
        ) : (
          <p className="text-small text-ink-muted">No north-star KPI yet.</p>
        )}
        <div className="flex flex-wrap justify-between gap-2 text-small">
          <span>
            Profit, 30 days: <Money value={b.profitLast30} signed />
          </span>
          <span className="text-ink-muted">
            {b.lastActivityAt
              ? `Active ${relativeDayInText(todayIst(new Date(b.lastActivityAt)), today)}`
              : "No activity yet"}
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * Businesses (DESIGN §14.6, PRD §7.10): the second-income stat, then a card
 * per business with its stage, north-star KPI, 30-day profit and last activity.
 */
export function BusinessesPage() {
  const router = useRouter();
  const [archived, setArchived] = React.useState(false);
  const list = useBusinesses(archived);
  const [adding, setAdding] = React.useState(false);
  const [editingTarget, setEditingTarget] = React.useState(false);
  const today = todayIst();
  const income = list.data?.secondIncome;

  return (
    <div className="mx-auto max-w-[1100px] space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="min-w-0 animate-rise space-y-2">
            <p className="text-eyebrow font-semibold uppercase tracking-[0.14em] text-accent">
              Life
            </p>
            <h1 className="text-page font-semibold desktop:text-hero">Businesses</h1>
            <p className="text-body text-ink-muted">Your businesses, stage by stage.</p>
          </div>
          <p className="mt-1 text-body text-ink-muted">
            Each side business by stage, KPIs and profit.
          </p>
        </div>
        <Button onClick={() => setAdding(true)}>
          <Plus aria-hidden="true" />
          New business
        </Button>
      </div>

      {income ? (
        <Card as="section" aria-label="Second income">
          <CardContent className="flex flex-wrap items-end justify-between gap-3 p-4">
            <Stat
              label="Second income, last 30 days"
              value={<Money value={income.last30Days} />}
              comparison={
                income.target ? (
                  <>
                    Target <Money value={income.target} /> a month
                  </>
                ) : (
                  "No monthly target yet"
                )
              }
            />
            <Button variant="secondary" size="sm" onClick={() => setEditingTarget(true)}>
              {income.target ? "Change target" : "Set a target"}
            </Button>
          </CardContent>
        </Card>
      ) : null}

      <section aria-label={archived ? "Archived businesses" : "Businesses"} className="space-y-3">
        <div className="flex justify-end">
          <Button variant="ghost" size="sm" onClick={() => setArchived((v) => !v)}>
            {archived ? "Show active" : "Show archived"}
          </Button>
        </div>
        <QueryRegion
          query={list}
          loadingLabel="Loading businesses"
          isEmpty={(d) => d.items.length === 0}
          empty={
            archived ? (
              <p className="text-body text-ink-muted">No archived businesses.</p>
            ) : (
              <EmptyState
                title="No businesses yet."
                description="Add a side business to track its stage, KPIs and profit."
                action={<Button onClick={() => setAdding(true)}>Add business</Button>}
              />
            )
          }
        >
          {(d) => (
            <ul className="grid gap-3 tablet:grid-cols-2 desktop:grid-cols-3">
              {d.items.map((b) => (
                <li key={b.id}>
                  <BusinessCard b={b} today={today} />
                </li>
              ))}
            </ul>
          )}
        </QueryRegion>
      </section>

      <BusinessFormDialog
        open={adding}
        onOpenChange={setAdding}
        onCreated={(b) => router.push(`/businesses/${b.id}`)}
      />
      <TargetDialog
        open={editingTarget}
        onOpenChange={setEditingTarget}
        target={income?.target ?? null}
      />
    </div>
  );
}
