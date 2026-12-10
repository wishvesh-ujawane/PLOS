"use client";

import * as React from "react";
import { MoreHorizontal, Plus, Star } from "lucide-react";
import { StatusChip } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { LineChart } from "@/components/ui/charts/charts";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@/components/ui/menu";
import { Notice } from "@/components/ui/notice";
import { notify } from "@/components/ui/toast";
import { MAX_ACTIVE_KPIS } from "@/lib/businesses";
import { addDays, formatDay, todayIst, weekStart } from "@/lib/dates";
import { ApiError, apiFetch } from "@/lib/query";
import { KpiFormDialog } from "./BusinessDialogs";
import { useRefreshBusinesses, type BusinessDetail, type Kpi } from "./use-businesses";

const WEEKS = 12;

function weeksEndingWith(start: string): string[] {
  return Array.from({ length: WEEKS }, (_, i) => addDays(start, -7 * (WEEKS - 1 - i)));
}

function message(err: unknown): string {
  return err instanceof ApiError
    ? err.message
    : "Couldn't save. Check your connection and try again.";
}

/**
 * KPIs (DESIGN §14.6, FR-BIZ-03): a chart per KPI against its target, and
 * "Enter this week's numbers" with one field per KPI.
 */
export function KpiPanel({ business }: { business: BusinessDetail }) {
  const refresh = useRefreshBusinesses();
  const today = todayIst();
  const week = weekStart(today);
  const weeks = weeksEndingWith(week);
  const [values, setValues] = React.useState<Record<string, string>>({});
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [adding, setAdding] = React.useState(false);
  const [editing, setEditing] = React.useState<Kpi | null>(null);
  const [deleting, setDeleting] = React.useState<Kpi | null>(null);

  const current = (k: Kpi) => k.entries.find((e) => e.weekStart === week)?.value;
  const shown = (k: Kpi) => values[k.id] ?? (current(k) !== undefined ? String(current(k)) : "");

  async function saveWeek() {
    setSaving(true);
    setError(null);
    try {
      const changed = business.kpis.filter(
        (k) =>
          values[k.id] !== undefined &&
          values[k.id]!.trim() !== "" &&
          Number(values[k.id]) !== current(k),
      );
      await Promise.all(
        changed.map((k) =>
          apiFetch(`/api/kpis/${k.id}/entries/${week}`, {
            method: "PUT",
            body: { value: Number(values[k.id]) },
          }),
        ),
      );
      setValues({});
      await refresh();
      notify(changed.length > 0 ? "This week's numbers saved" : "Nothing to save");
    } catch (err) {
      setError(message(err));
    } finally {
      setSaving(false);
    }
  }

  async function act(
    kpi: Kpi,
    body: Record<string, unknown>,
    done: string,
    url = `/api/kpis/${kpi.id}`,
  ) {
    setError(null);
    try {
      await apiFetch(url, { method: "PATCH", body });
      await refresh();
      notify(done);
    } catch (err) {
      setError(message(err));
    }
  }

  async function remove(kpi: Kpi) {
    try {
      await apiFetch(`/api/kpis/${kpi.id}`, { method: "DELETE" });
      setDeleting(null);
      await refresh();
      notify(`Deleted ${kpi.name}`);
    } catch (err) {
      setError(message(err));
    }
  }

  return (
    <section aria-labelledby="kpis-heading" className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2 id="kpis-heading" className="text-heading font-semibold">
          KPIs
        </h2>
        <Button variant="secondary" size="sm" onClick={() => setAdding(true)}>
          <Plus aria-hidden="true" />
          Add KPI
        </Button>
      </div>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {business.kpis.length === 0 ? (
        <p className="text-body text-ink-muted">
          No KPIs yet. Track up to {MAX_ACTIVE_KPIS} numbers that show progress, such as paying
          users or videos published.
        </p>
      ) : (
        <>
          <ul className="space-y-4">
            {business.kpis.map((k) => {
              const byWeek = new Map(k.entries.map((e) => [e.weekStart, e.value]));
              const isStar = business.northStarKpiId === k.id;
              return (
                <li key={k.id} className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="flex items-center gap-2 text-subheading font-semibold">
                      {k.name}
                      <span className="text-small font-normal text-ink-muted">({k.unit})</span>
                      {isStar ? <StatusChip tone="ok">North star</StatusChip> : null}
                    </h3>
                    <Menu>
                      <MenuTrigger asChild>
                        <Button variant="ghost" size="icon" aria-label={`More for ${k.name}`}>
                          <MoreHorizontal aria-hidden="true" />
                        </Button>
                      </MenuTrigger>
                      <MenuContent>
                        <MenuItem onSelect={() => setEditing(k)}>Edit</MenuItem>
                        {!isStar ? (
                          <MenuItem
                            onSelect={() =>
                              void act(
                                k,
                                { northStarKpiId: k.id },
                                `${k.name} is now the north star`,
                                `/api/businesses/${business.id}`,
                              )
                            }
                          >
                            <Star aria-hidden="true" />
                            Make north star
                          </MenuItem>
                        ) : null}
                        <MenuItem
                          onSelect={() => void act(k, { archived: true }, `Archived ${k.name}`)}
                        >
                          Archive
                        </MenuItem>
                        <MenuItem destructive onSelect={() => setDeleting(k)}>
                          Delete
                        </MenuItem>
                      </MenuContent>
                    </Menu>
                  </div>
                  <LineChart
                    summary={`${k.name} by week${k.target !== null ? `, target ${k.target}` : ""}`}
                    categories={weeks.map((w) => formatDay(w, { today }))}
                    series={[
                      {
                        name: k.name,
                        values: weeks.map((w) => byWeek.get(w) ?? null),
                        kind: "actual",
                      },
                      ...(k.target !== null
                        ? [
                            {
                              name: "Target",
                              values: weeks.map(() => k.target),
                              kind: "plan" as const,
                            },
                          ]
                        : []),
                    ]}
                  />
                </li>
              );
            })}
          </ul>
          <form
            className="space-y-3 rounded-lg border border-line p-4"
            onSubmit={(e) => {
              e.preventDefault();
              void saveWeek();
            }}
          >
            <h3 className="text-subheading font-semibold">
              Enter this week&apos;s numbers ({formatDay(week, { today })})
            </h3>
            {business.kpis.map((k) => (
              <Field key={k.id} label={`${k.name} (${k.unit})`}>
                {(p) => (
                  <Input
                    {...p}
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="0.01"
                    className="max-w-[200px]"
                    value={shown(k)}
                    onChange={(e) => setValues((v) => ({ ...v, [k.id]: e.target.value }))}
                  />
                )}
              </Field>
            ))}
            <Button type="submit" loading={saving}>
              Save this week
            </Button>
          </form>
        </>
      )}

      <KpiFormDialog
        open={adding || editing !== null}
        onOpenChange={(open) => {
          if (!open) {
            setAdding(false);
            setEditing(null);
          }
        }}
        businessId={business.id}
        kpi={editing}
      />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={`Delete ${deleting?.name ?? "this KPI"}?`}
        description="Its weekly values are deleted too. Archive it instead to keep the history."
        confirmLabel="Delete KPI"
        onConfirm={() => deleting && void remove(deleting)}
      />
    </section>
  );
}
