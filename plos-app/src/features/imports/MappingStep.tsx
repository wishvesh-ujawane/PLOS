"use client";

import * as React from "react";
import { StatusChip } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { ApiError, apiFetch } from "@/lib/query";
import { cn } from "@/lib/utils";
import { CLASS_LABELS, type Category, type FinanceClass } from "@/features/finance/use-finance";
import type { CsvPreview } from "./types";

const NEW = "__new__";
const RULE_NAMES: Record<string, string> = {
  PAYMENT_METHOD: "card bill",
  SAVINGS_CORRECTION: "savings correction",
  NOTE_RULE: "note rule",
};

type Source = CsvPreview["sources"][number];
interface Draft {
  categoryId: string;
  newName: string;
  cls: FinanceClass;
}

function guessClass(source: Source): FinanceClass {
  if (source.autoClassified.some((a) => a.rule === "SAVINGS_CORRECTION")) return "RECONCILIATION";
  return "SPEND";
}

/**
 * Mapping step (DESIGN §9.5): every source category gets a PLOS category and a
 * class. Unmapped ones come first with `attention`; "Unknown" is flagged.
 */
export function MappingStep({
  preview,
  categories,
  onPreview,
}: {
  preview: CsvPreview;
  categories: Category[];
  onPreview: (p: CsvPreview) => void;
}) {
  const active = categories.filter((c) => !c.archivedAt);
  const initial = React.useCallback(
    (s: Source): Draft => {
      const byName = active.find((c) => c.name.toLowerCase() === s.sourceName.toLowerCase());
      return {
        categoryId: s.categoryId ?? byName?.id ?? NEW,
        newName: s.sourceName === "Unknown" ? "" : s.sourceName,
        cls: s.categoryClass ?? byName?.class ?? guessClass(s),
      };
    },
    [active],
  );
  const [drafts, setDrafts] = React.useState<Record<string, Draft>>({});
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const draftOf = (s: Source) => drafts[s.sourceName] ?? initial(s);
  const set = (s: Source, next: Partial<Draft>) =>
    setDrafts((d) => ({ ...d, [s.sourceName]: { ...draftOf(s), ...next } }));

  const changed = preview.sources.filter((s) => {
    const d = draftOf(s);
    return (
      !s.mapped ||
      d.categoryId !== s.categoryId ||
      (s.categoryClass !== null && d.cls !== s.categoryClass)
    );
  });

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const mappings = changed.map((s) => {
        const d = draftOf(s);
        return d.categoryId === NEW
          ? { sourceName: s.sourceName, newCategory: { name: d.newName.trim(), class: d.cls } }
          : { sourceName: s.sourceName, categoryId: d.categoryId, class: d.cls };
      });
      if (mappings.some((m) => "newCategory" in m && !m.newCategory?.name)) {
        setError("Give each new category a name.");
        return;
      }
      const next = await apiFetch<CsvPreview>(`/api/imports/${preview.id}/mappings`, {
        method: "PATCH",
        body: { mappings },
      });
      setDrafts({});
      onPreview(next);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't save. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-body text-ink-muted">
        Map each Finance Clarity category to a PLOS category. The mapping is saved for future
        imports.
      </p>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <ul className="space-y-3">
        {preview.sources.map((s) => {
          const d = draftOf(s);
          return (
            <li
              key={s.sourceName}
              className={cn(
                "rounded-md border border-line bg-surface p-3",
                !s.mapped && "border-l-[5px] border-l-attention",
              )}
            >
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <p className="text-body font-semibold">{s.sourceName}</p>
                <span className="text-small text-ink-muted">
                  {s.rowCount} row{s.rowCount === 1 ? "" : "s"}
                </span>
                {s.isUnknownCategory ? (
                  <StatusChip tone="attention">Deleted in Finance Clarity</StatusChip>
                ) : null}
                {!s.mapped ? <StatusChip tone="attention">Not mapped</StatusChip> : null}
              </div>
              {s.autoClassified.length > 0 ? (
                <p className="mb-2 text-small text-ink-muted">
                  {s.autoClassified
                    .map((a) => `${a.count} classified by the ${RULE_NAMES[a.rule] ?? a.rule} rule`)
                    .join("; ")}
                  . Those keep their class.
                </p>
              ) : null}
              <div className="grid items-end gap-3 tablet:grid-cols-3">
                <Field label="PLOS category">
                  {(p) => (
                    <Select
                      {...p}
                      value={d.categoryId}
                      onChange={(e) => {
                        const picked = active.find((c) => c.id === e.target.value);
                        set(s, {
                          categoryId: e.target.value,
                          ...(picked ? { cls: picked.class } : {}),
                        });
                      }}
                    >
                      <option value={NEW}>New category…</option>
                      {active.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </Select>
                  )}
                </Field>
                {d.categoryId === NEW ? (
                  <Field label="New category name">
                    {(p) => (
                      <Input
                        {...p}
                        value={d.newName}
                        maxLength={60}
                        onChange={(e) => set(s, { newName: e.target.value })}
                      />
                    )}
                  </Field>
                ) : (
                  <span className="hidden tablet:block" />
                )}
                <Field label="Class">
                  {(p) => (
                    <Select
                      {...p}
                      value={d.cls}
                      onChange={(e) => set(s, { cls: e.target.value as FinanceClass })}
                    >
                      {(Object.keys(CLASS_LABELS) as FinanceClass[]).map((k) => (
                        <option key={k} value={k}>
                          {CLASS_LABELS[k]}
                        </option>
                      ))}
                    </Select>
                  )}
                </Field>
              </div>
            </li>
          );
        })}
      </ul>
      <Button
        variant="secondary"
        onClick={() => void save()}
        loading={saving}
        disabled={changed.length === 0}
      >
        {changed.length === 0
          ? "All categories mapped"
          : `Save ${changed.length} mapping${changed.length === 1 ? "" : "s"}`}
      </Button>
    </div>
  );
}
