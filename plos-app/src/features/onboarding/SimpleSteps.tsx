"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { SkeletonRegion } from "@/components/ui/skeleton";
import { notify } from "@/components/ui/toast";
import { usePillarOptions } from "@/features/tasks/use-tasks";
import { ApiError } from "@/lib/query";
import { useRenamePillars } from "./use-onboarding";

/** Step 1: the eight pillars, renamed to fit (PRD FR-ONB-01 (1)). */
export function PillarsStep() {
  const pillars = usePillarOptions();
  const rename = useRenamePillars();
  const [names, setNames] = React.useState<Record<string, string>>({});
  const [error, setError] = React.useState<string | null>(null);

  const changed = (pillars.data ?? []).filter(
    (p) => names[p.id] !== undefined && names[p.id]!.trim() && names[p.id]!.trim() !== p.name,
  );

  async function save() {
    setError(null);
    try {
      await rename.mutateAsync(changed.map((p) => ({ id: p.id, name: names[p.id]!.trim() })));
      setNames({});
      notify("Pillar names saved");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't save. Try again.");
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-body text-ink-muted">
        PLOS groups your life into eight pillars. Rename any of them to fit you, or keep them as
        they are.
      </p>
      {pillars.isError ? (
        <Notice tone="danger">Couldn&apos;t load your pillars. You can rename them later.</Notice>
      ) : !pillars.data ? (
        <SkeletonRegion label="Loading pillars" lines={3} />
      ) : (
        <div className="grid gap-3 tablet:grid-cols-2">
          {pillars.data.map((p) => (
            <Field key={p.id} label={p.key.charAt(0) + p.key.slice(1).toLowerCase()}>
              {(control) => (
                <Input
                  {...control}
                  value={names[p.id] ?? p.name}
                  maxLength={40}
                  onChange={(e) => setNames({ ...names, [p.id]: e.target.value })}
                />
              )}
            </Field>
          ))}
        </div>
      )}
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {changed.length > 0 ? (
        <Button variant="secondary" onClick={() => void save()} loading={rename.isPending}>
          Save {changed.length} name{changed.length === 1 ? "" : "s"}
        </Button>
      ) : null}
    </div>
  );
}

const FINANCE_LINKS = [
  {
    href: "/finance/import",
    title: "Import a file",
    text: "A Finance Clarity CSV export, or a Master Planner backup.",
  },
  {
    href: "/settings/connections",
    title: "Connect the Master Planner",
    text: "A token so the planner keeps PLOS up to date by itself.",
  },
];

/** Step 5: optional finance imports (PRD FR-ONB-01 (5)); opening one finishes setup first. */
export function FinanceStep({ onOpen }: { onOpen: (href: string) => void }) {
  return (
    <div className="space-y-4">
      <p className="text-body text-ink-muted">
        Bring in your money data now, or later from Finance. Opening one of these finishes setup.
      </p>
      <ul className="space-y-2">
        {FINANCE_LINKS.map((link) => (
          <li
            key={link.href}
            className="flex flex-col gap-2 rounded-md border border-line p-3 tablet:flex-row tablet:items-center tablet:justify-between"
          >
            <div>
              <p className="text-body font-semibold text-ink">{link.title}</p>
              <p className="text-small text-ink-muted">{link.text}</p>
            </div>
            <Button variant="secondary" onClick={() => onOpen(link.href)}>
              {link.title}
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
