"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ExternalLink, MoreHorizontal, Plus } from "lucide-react";
import { StaleNotice } from "@/components/layout/RegionBoundary";
import { StatusChip } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Checklist } from "@/components/ui/flow";
import { Input } from "@/components/ui/input";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu";
import { Notice } from "@/components/ui/notice";
import { SkeletonRegion } from "@/components/ui/skeleton";
import { Money } from "@/components/ui/stat";
import { notify } from "@/components/ui/toast";
import { useIdempotencyKeys } from "@/components/ui/use-dialog-save";
import { CoachSteps } from "@/features/approvals/CoachSteps";
import {
  BUSINESS_STAGES,
  STAGE_LABELS,
  STATUS_LABELS,
  nextStage,
  type BusinessStage,
} from "@/lib/businesses";
import { formatDay, formatMonth, todayIst } from "@/lib/dates";
import { ApiError, apiFetch } from "@/lib/query";
import { cn } from "@/lib/utils";
import { BusinessFormDialog } from "./BusinessDialogs";
import { KpiPanel } from "./KpiPanel";
import { useBusiness, useRefreshBusinesses, type BusinessDetail } from "./use-businesses";

function message(err: unknown): string {
  return err instanceof ApiError
    ? err.message
    : "Couldn't save. Check your connection and try again.";
}

/** Stage stepper (FR-BIZ-02): 7 stages, the current one highlighted; moving asks first. */
function StageStepper({
  stage,
  onPick,
}: {
  stage: BusinessStage;
  onPick: (stage: BusinessStage) => void;
}) {
  const current = BUSINESS_STAGES.indexOf(stage);
  return (
    <ol aria-label="Stages" className="flex flex-wrap gap-1">
      {BUSINESS_STAGES.map((s, i) => (
        <li key={s}>
          <button
            type="button"
            onClick={() => s !== stage && onPick(s)}
            aria-current={s === stage ? "step" : undefined}
            className={cn(
              "rounded-sm px-2.5 py-1 text-small",
              s === stage
                ? "bg-accent font-semibold text-on-accent"
                : i < current
                  ? "bg-accent-soft text-ink"
                  : "bg-surface-sunken text-ink-muted hover:text-ink",
            )}
          >
            {STAGE_LABELS[s]}
          </button>
        </li>
      ))}
    </ol>
  );
}

function ChecklistCard({
  business,
  onMove,
}: {
  business: BusinessDetail;
  onMove: (stage: BusinessStage) => void;
}) {
  const refresh = useRefreshBusinesses();
  const [text, setText] = React.useState("");
  const [adding, setAdding] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const keyFor = useIdempotencyKeys();
  const items = business.checklist.filter((c) => c.stage === business.stage);
  const next = nextStage(business.stage);

  async function toggle(id: string, done: boolean) {
    setError(null);
    try {
      await apiFetch(`/api/checklist-items/${id}`, { method: "PATCH", body: { done } });
      await refresh();
    } catch (err) {
      setError(message(err));
    }
  }

  async function add() {
    if (!text.trim() || adding) return;
    setError(null);
    setAdding(true);
    try {
      const url = `/api/businesses/${business.id}/checklist`;
      const body = { stage: business.stage, text };
      await apiFetch(url, { method: "POST", body, idempotencyKey: keyFor([url, body]) });
      keyFor.reset();
      setText("");
      await refresh();
    } catch (err) {
      setError(message(err));
    } finally {
      setAdding(false);
    }
  }

  return (
    <div className="space-y-3">
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Checklist
        title={`${STAGE_LABELS[business.stage]} checklist`}
        items={items.map((i) => ({
          id: i.id,
          text: i.text,
          doneLabel: i.doneAt ? formatDay(todayIst(new Date(i.doneAt))) : null,
        }))}
        onToggle={(id, done) => void toggle(id, done)}
        completeMessage={next ? `All done. Move to ${STAGE_LABELS[next]}?` : "All done."}
        completeAction={
          next ? (
            <Button size="sm" onClick={() => onMove(next)}>
              Move to {STAGE_LABELS[next]}
            </Button>
          ) : undefined
        }
      />
      <form
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <Input
          aria-label="New checklist step"
          placeholder="Add a step"
          value={text}
          maxLength={200}
          onChange={(e) => setText(e.target.value)}
        />
        <Button type="submit" variant="secondary" loading={adding}>
          <Plus aria-hidden="true" />
          Add
        </Button>
      </form>
    </div>
  );
}

/**
 * Business detail (DESIGN §14.6): header with the stage stepper; left: the
 * stage checklist and linked tasks; right: KPIs, profit and loss by month and
 * linked projects.
 */
export function BusinessDetailPage({ id }: { id: string }) {
  const router = useRouter();
  const query = useBusiness(id);
  const refresh = useRefreshBusinesses();
  const [editing, setEditing] = React.useState(false);
  const [moving, setMoving] = React.useState<BusinessStage | null>(null);
  const [deleting, setDeleting] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const b = query.data;

  if (!b && query.isError) {
    return (
      <Notice tone="danger">
        Couldn&apos;t load this business.{" "}
        <Link href="/businesses" className="font-semibold underline">
          Back to businesses
        </Link>
      </Notice>
    );
  }
  if (!b) {
    return <SkeletonRegion label="Loading" lines={3} />;
  }
  const next = nextStage(b.stage);

  async function run(action: () => Promise<unknown>, done: string): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      await action();
      await refresh();
      notify(done);
      return true;
    } catch (err) {
      setError(message(err));
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-[1100px] space-y-4">
      <Link
        href="/businesses"
        className="inline-flex items-center gap-1 text-small font-semibold text-accent hover:underline"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Businesses
      </Link>
      {query.isError ? <StaleNotice query={query} /> : null}
      <header className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h1 className="animate-rise text-page font-semibold desktop:text-hero">{b.name}</h1>
            {b.pitch ? <p className="text-body text-ink-muted">{b.pitch}</p> : null}
            <p className="flex flex-wrap items-center gap-2 text-small text-ink-muted">
              <StatusChip tone={b.status === "ACTIVE" ? "ok" : "neutral"}>
                {STATUS_LABELS[b.status]}
              </StatusChip>
              {b.archivedAt ? <StatusChip>Archived</StatusChip> : null}
              <span>#biz-{b.slug}</span>
              {b.url ? (
                <a
                  href={b.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-accent hover:underline"
                >
                  Website
                  <ExternalLink aria-hidden="true" className="size-3.5" />
                  <span className="sr-only">(opens in a new tab)</span>
                </a>
              ) : null}
            </p>
          </div>
          <Menu>
            <MenuTrigger asChild>
              <Button variant="secondary" size="icon" aria-label="More for this business">
                <MoreHorizontal aria-hidden="true" />
              </Button>
            </MenuTrigger>
            <MenuContent>
              <MenuItem onSelect={() => setEditing(true)}>Edit</MenuItem>
              <MenuItem
                onSelect={() =>
                  void run(
                    () =>
                      apiFetch(`/api/businesses/${b.id}`, {
                        method: "PATCH",
                        body: { archived: !b.archivedAt },
                      }),
                    b.archivedAt ? "Unarchived" : "Archived",
                  )
                }
              >
                {b.archivedAt ? "Unarchive" : "Archive"}
              </MenuItem>
              <MenuSeparator />
              <MenuItem destructive onSelect={() => setDeleting(true)}>
                Delete
              </MenuItem>
            </MenuContent>
          </Menu>
        </div>
        <StageStepper stage={b.stage} onPick={setMoving} />
        {next ? (
          <Button variant="secondary" size="sm" onClick={() => setMoving(next)}>
            Move to {STAGE_LABELS[next]}
          </Button>
        ) : null}
        {error ? <Notice tone="danger">{error}</Notice> : null}
      </header>

      <div className="grid gap-4 desktop:grid-cols-2">
        <div className="space-y-4">
          <Card as="div">
            <CardContent className="p-4">
              <CoachSteps
                title="Next steps"
                steps={b.nextSteps}
                suggestUrl={`/api/businesses/${b.id}/next-steps`}
                sourceLabel="Business coach"
                emptyText={`Ask the coach for the next 3 steps for the ${STAGE_LABELS[b.stage]} stage, each up to 2 hours.`}
                onChanged={refresh}
              />
            </CardContent>
          </Card>
          <Card as="section" aria-label="Stage checklist">
            <CardContent className="p-4">
              <ChecklistCard business={b} onMove={setMoving} />
            </CardContent>
          </Card>
          <Card as="section" aria-labelledby="linked-tasks">
            <CardHeader>
              <CardTitle as="h2" id="linked-tasks">
                Open tasks
              </CardTitle>
            </CardHeader>
            <CardContent>
              {b.tasks.length === 0 ? (
                <p className="text-body text-ink-muted">No open tasks linked to this business.</p>
              ) : (
                <ul className="space-y-1">
                  {b.tasks.map((t) => (
                    <li key={t.id} className="flex justify-between gap-2 text-body">
                      <span className="truncate">{t.title}</span>
                      {t.dueDate ? (
                        <span className="text-small text-ink-muted">{formatDay(t.dueDate)}</span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-4">
          <Card as="div">
            <CardContent className="p-4">
              <KpiPanel business={b} />
            </CardContent>
          </Card>
          <Card as="section" aria-labelledby="pnl-heading">
            <CardHeader>
              <CardTitle as="h2" id="pnl-heading">
                Profit and loss
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <table className="w-full text-small">
                <caption className="sr-only">Income, expenses and profit by month</caption>
                <thead>
                  <tr className="text-left text-ink-muted">
                    <th scope="col" className="py-1 font-semibold">
                      Month
                    </th>
                    <th scope="col" className="py-1 text-right font-semibold">
                      Income
                    </th>
                    <th scope="col" className="py-1 text-right font-semibold">
                      Expenses
                    </th>
                    <th scope="col" className="py-1 text-right font-semibold">
                      Profit
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {b.profitAndLoss.map((m) => (
                    <tr key={m.month} className="border-t border-line">
                      <th scope="row" className="py-1 text-left font-normal">
                        {formatMonth(m.month)}
                      </th>
                      <td className="py-1 text-right">
                        <Money value={m.income} />
                      </td>
                      <td className="py-1 text-right">
                        <Money value={m.expenses} />
                      </td>
                      <td className="py-1 text-right font-semibold">
                        <Money value={m.profit} signed />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="text-small text-ink-muted">
                From Finance Clarity rows tagged #biz-{b.slug}.
              </p>
            </CardContent>
          </Card>
          <Card as="section" aria-labelledby="linked-projects">
            <CardHeader>
              <CardTitle as="h2" id="linked-projects">
                Projects
              </CardTitle>
            </CardHeader>
            <CardContent>
              {b.projects.length === 0 ? (
                <p className="text-body text-ink-muted">No projects linked to this business.</p>
              ) : (
                <ul className="space-y-1">
                  {b.projects.map((p) => (
                    <li key={p.id}>
                      <Link
                        href={`/projects/${p.id}`}
                        className="text-body text-accent hover:underline"
                      >
                        {p.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <BusinessFormDialog open={editing} onOpenChange={setEditing} business={b} />
      <ConfirmDialog
        open={moving !== null}
        onOpenChange={(open) => !open && setMoving(null)}
        title={moving ? `Move to ${STAGE_LABELS[moving]}?` : ""}
        description="The new stage gets its own checklist."
        confirmLabel={moving ? `Move to ${STAGE_LABELS[moving]}` : "Move"}
        destructive={false}
        loading={busy}
        onConfirm={() => {
          const stage = moving;
          if (!stage) return;
          void run(
            () => apiFetch(`/api/businesses/${b.id}/stage`, { method: "POST", body: { stage } }),
            `Moved to ${STAGE_LABELS[stage]}`,
          ).then(() => setMoving(null));
        }}
      />
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={`Delete ${b.name}?`}
        description="Its checklist and KPIs are deleted. Linked tasks, projects and transactions stay, unlinked."
        confirmLabel="Delete business"
        loading={busy}
        onConfirm={() =>
          void run(
            () => apiFetch(`/api/businesses/${b.id}`, { method: "DELETE" }),
            `Deleted ${b.name}`,
          ).then((ok) => {
            setDeleting(false);
            if (ok) router.push("/businesses");
          })
        }
      />
    </div>
  );
}
