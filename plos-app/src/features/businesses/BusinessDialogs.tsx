"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, MoneyInput } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { notify } from "@/components/ui/toast";
import {
  BUSINESS_STATUSES,
  BUSINESS_TYPES,
  STATUS_LABELS,
  TYPE_LABELS,
  slugify,
  type BusinessStatus,
  type BusinessType,
} from "@/lib/businesses";
import { ApiError, apiFetch, newIdempotencyKey } from "@/lib/query";
import { useRefreshBusinesses, type Business, type Kpi } from "./use-businesses";

type Fields = Record<string, string>;

function fieldsFrom(err: unknown): Fields {
  if (err instanceof ApiError) return err.fields ?? { _root: err.message };
  return { _root: "Couldn't save. Check your connection and try again." };
}

/** One idempotency key per dialog opening; field errors kept inline. */
function useSave(onDone: (result: unknown) => void) {
  const refresh = useRefreshBusinesses();
  const [fields, setFields] = React.useState<Fields>({});
  const [saving, setSaving] = React.useState(false);
  const [key, setKey] = React.useState(newIdempotencyKey);
  const reset = () => {
    setFields({});
    setKey(newIdempotencyKey());
  };
  async function save(request: (idempotencyKey: string) => Promise<unknown>, message: string) {
    setSaving(true);
    setFields({});
    try {
      const result = await request(key);
      await refresh();
      notify(message);
      onDone(result);
    } catch (err) {
      setFields(fieldsFrom(err));
    } finally {
      setSaving(false);
    }
  }
  return { fields, saving, save, reset };
}

function useOnOpen(open: boolean, onOpen: () => void) {
  const [wasOpen, setWasOpen] = React.useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) onOpen();
  }
}

interface BusinessForm {
  name: string;
  slug: string;
  url: string;
  type: BusinessType;
  pitch: string;
  revenueTarget: string | null;
  status: BusinessStatus;
}

function businessForm(b?: Business | null): BusinessForm {
  return {
    name: b?.name ?? "",
    slug: b?.slug ?? "",
    url: b?.url ?? "",
    type: b?.type ?? "SAAS",
    pitch: b?.pitch ?? "",
    revenueTarget: b?.revenueTarget ?? null,
    status: b?.status ?? "ACTIVE",
  };
}

export function BusinessFormDialog({
  open,
  onOpenChange,
  business,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  business?: Business | null;
  onCreated?: (business: Business) => void;
}) {
  const [form, setForm] = React.useState(() => businessForm(business));
  const [slugEdited, setSlugEdited] = React.useState(Boolean(business));
  const { fields, saving, save, reset } = useSave((result) => {
    onOpenChange(false);
    if (!business && onCreated) onCreated(result as Business);
  });
  useOnOpen(open, () => {
    setForm(businessForm(business));
    setSlugEdited(Boolean(business));
    reset();
  });
  const set = (patch: Partial<BusinessForm>) => setForm((f) => ({ ...f, ...patch }));
  const dirty = JSON.stringify(form) !== JSON.stringify(businessForm(business));

  function submit() {
    const body = {
      name: form.name,
      slug: form.slug,
      url: form.url,
      type: form.type,
      pitch: form.pitch,
      revenueTarget: form.revenueTarget,
      ...(business ? { status: form.status } : {}),
    };
    void save(
      (idempotencyKey) =>
        business
          ? apiFetch(`/api/businesses/${business.id}`, { method: "PATCH", body })
          : apiFetch("/api/businesses", { method: "POST", body, idempotencyKey }),
      business ? "Saved" : `Added ${form.name.trim()}`,
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={business ? "Edit business" : "New business"}
      dirty={dirty}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button loading={saving} onClick={submit}>
            {business ? "Save" : "Add business"}
          </Button>
        </>
      }
    >
      <form
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        {fields._root ? <Notice tone="danger">{fields._root}</Notice> : null}
        <Field label="Name" error={fields.name}>
          {(p) => (
            <Input
              {...p}
              value={form.name}
              maxLength={120}
              onChange={(e) =>
                set({
                  name: e.target.value,
                  ...(slugEdited ? {} : { slug: slugify(e.target.value) }),
                })
              }
            />
          )}
        </Field>
        <Field
          label="Tag"
          hint="Add #biz-tag to a Finance Clarity note to count it for this business."
          error={fields.slug}
        >
          {(p) => (
            <Input
              {...p}
              value={form.slug}
              maxLength={40}
              onChange={(e) => {
                setSlugEdited(true);
                set({ slug: e.target.value });
              }}
            />
          )}
        </Field>
        <Field label="Type" error={fields.type}>
          {(p) => (
            <Select
              {...p}
              value={form.type}
              onChange={(e) => set({ type: e.target.value as BusinessType })}
            >
              {BUSINESS_TYPES.map((t) => (
                <option key={t} value={t}>
                  {TYPE_LABELS[t]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="One-line pitch" optional error={fields.pitch}>
          {(p) => (
            <Input
              {...p}
              value={form.pitch}
              maxLength={200}
              onChange={(e) => set({ pitch: e.target.value })}
            />
          )}
        </Field>
        <Field label="Website" optional error={fields.url}>
          {(p) => (
            <Input
              {...p}
              type="url"
              inputMode="url"
              value={form.url}
              maxLength={500}
              onChange={(e) => set({ url: e.target.value })}
            />
          )}
        </Field>
        <Field label="Monthly revenue target" optional error={fields.revenueTarget}>
          {(p) => (
            <MoneyInput
              {...p}
              value={form.revenueTarget}
              onValueChange={(v) => set({ revenueTarget: v })}
            />
          )}
        </Field>
        {business ? (
          <Field label="Status" error={fields.status}>
            {(p) => (
              <Select
                {...p}
                value={form.status}
                onChange={(e) => set({ status: e.target.value as BusinessStatus })}
              >
                {BUSINESS_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABELS[s]}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        ) : null}
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}

interface KpiForm {
  name: string;
  unit: string;
  target: string;
}

const kpiForm = (k?: Kpi | null): KpiForm => ({
  name: k?.name ?? "",
  unit: k?.unit ?? "",
  target: k?.target != null ? String(k.target) : "",
});

export function KpiFormDialog({
  open,
  onOpenChange,
  businessId,
  kpi,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  businessId: string;
  kpi?: Kpi | null;
}) {
  const [form, setForm] = React.useState(() => kpiForm(kpi));
  const { fields, saving, save, reset } = useSave(() => onOpenChange(false));
  useOnOpen(open, () => {
    setForm(kpiForm(kpi));
    reset();
  });
  const set = (patch: Partial<KpiForm>) => setForm((f) => ({ ...f, ...patch }));

  function submit() {
    const target = form.target.trim();
    const body = { name: form.name, unit: form.unit, target: target ? Number(target) : null };
    void save(
      (idempotencyKey) =>
        kpi
          ? apiFetch(`/api/kpis/${kpi.id}`, { method: "PATCH", body })
          : apiFetch(`/api/businesses/${businessId}/kpis`, {
              method: "POST",
              body,
              idempotencyKey,
            }),
      kpi ? "Saved" : `Added ${form.name.trim()}`,
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={kpi ? "Edit KPI" : "Add a KPI"}
      dirty={JSON.stringify(form) !== JSON.stringify(kpiForm(kpi))}
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button loading={saving} onClick={submit}>
            {kpi ? "Save" : "Add KPI"}
          </Button>
        </>
      }
    >
      <form
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        {fields._root ? <Notice tone="danger">{fields._root}</Notice> : null}
        <Field label="Name" hint="For example: Paying users" error={fields.name}>
          {(p) => (
            <Input
              {...p}
              value={form.name}
              maxLength={60}
              onChange={(e) => set({ name: e.target.value })}
            />
          )}
        </Field>
        <Field label="Unit" hint="For example: users, ₹, videos" error={fields.unit}>
          {(p) => (
            <Input
              {...p}
              value={form.unit}
              maxLength={20}
              onChange={(e) => set({ unit: e.target.value })}
            />
          )}
        </Field>
        <Field label="Weekly target" optional error={fields.target}>
          {(p) => (
            <Input
              {...p}
              type="number"
              inputMode="decimal"
              min={0}
              step="0.01"
              value={form.target}
              onChange={(e) => set({ target: e.target.value })}
            />
          )}
        </Field>
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}

/** Second-income target (FR-BIZ-06), saved on the account (API §7.2). */
export function TargetDialog({
  open,
  onOpenChange,
  target,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  target: string | null;
}) {
  const [value, setValue] = React.useState<string | null>(target);
  const { fields, saving, save, reset } = useSave(() => onOpenChange(false));
  useOnOpen(open, () => {
    setValue(target);
    reset();
  });
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Second-income target"
      description="How much a month you want your businesses to bring in."
      footer={
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            loading={saving}
            onClick={() =>
              void save(
                () => apiFetch("/api/me", { method: "PATCH", body: { secondIncomeTarget: value } }),
                "Target saved",
              )
            }
          >
            Save target
          </Button>
        </>
      }
    >
      {fields._root ? <Notice tone="danger">{fields._root}</Notice> : null}
      <Field label="Monthly target" error={fields.secondIncomeTarget}>
        {(p) => <MoneyInput {...p} value={value} onValueChange={setValue} />}
      </Field>
    </Dialog>
  );
}
