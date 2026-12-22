"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { ClashNotices, wordsFor } from "@/components/ui/clash-notice";
import { Dialog } from "@/components/ui/dialog";
import { Field, MoneyInput } from "@/components/ui/field";
import { Input, Select } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { useDialogSave } from "@/components/ui/use-dialog-save";
import { useEditForm } from "@/components/ui/use-synced-form";
import {
  BUSINESS_STATUSES,
  BUSINESS_TYPES,
  STATUS_LABELS,
  TYPE_LABELS,
  slugify,
  type BusinessStatus,
  type BusinessType,
} from "@/lib/businesses";
import { formatMoney } from "@/lib/money";
import { apiFetch } from "@/lib/query";
import {
  useRefreshBusinesses,
  type Business,
  type BusinessDetail,
  type Kpi,
} from "./use-businesses";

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

const businessBody = (form: BusinessForm) => ({
  name: form.name,
  slug: form.slug,
  url: form.url,
  type: form.type,
  pitch: form.pitch,
  revenueTarget: form.revenueTarget,
});

const BUSINESS_WORDS = wordsFor<BusinessForm>({
  name: "Name",
  slug: "Tag",
  url: "Website",
  type: ["Type", (type) => TYPE_LABELS[type]],
  pitch: "One-line pitch",
  revenueTarget: ["Monthly revenue target", (value) => (value ? formatMoney(value) : "")],
  status: ["Status", (status) => STATUS_LABELS[status]],
});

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
  const edit = useEditForm(open, business, businessForm);
  const { form, patch: set, dirty } = edit;
  const [slugEdited, setSlugEdited] = React.useState(Boolean(business));
  const refresh = useRefreshBusinesses();
  const onClose = () => onOpenChange(false);
  const { fields, saving, save } = useDialogSave({ open, onClose, refresh });
  useOnOpen(open, () => setSlugEdited(Boolean(business)));

  function submit() {
    const name = form.name.trim();
    void save<Business | true>(
      (limit, keyFor) =>
        business
          ? edit.save({
              url: `/api/businesses/${business.id}`,
              toBody: (f) => ({ ...businessBody(f), status: f.status }),
              load: () => apiFetch<BusinessDetail>(`/api/businesses/${business.id}`),
              limit,
            })
          : apiFetch<Business>("/api/businesses", {
              method: "POST",
              body: businessBody(form),
              idempotencyKey: keyFor(businessBody(form)),
              signal: limit,
            }),
      {
        name,
        message: business ? "Saved" : `Added ${name}`,
        onSaved: (result) => result !== true && onCreated?.(result),
      },
    );
  }

  return (
    <Dialog
      open={open}
      busy={saving}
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
        <ClashNotices edit={edit} describe={BUSINESS_WORDS} />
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

const kpiBody = (form: KpiForm) => ({
  name: form.name,
  unit: form.unit,
  target: form.target.trim() ? Number(form.target) : null,
});

const KPI_WORDS = wordsFor<KpiForm>({ name: "Name", unit: "Unit", target: "Weekly target" });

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
  const edit = useEditForm(open, kpi, kpiForm);
  const { form, patch: set, dirty } = edit;
  const refresh = useRefreshBusinesses();
  const onClose = () => onOpenChange(false);
  const { fields, saving, save } = useDialogSave({ open, onClose, refresh });

  function submit() {
    const name = form.name.trim();
    void save(
      (limit, keyFor) =>
        kpi
          ? edit.save({
              url: `/api/kpis/${kpi.id}`,
              toBody: kpiBody,
              load: async () =>
                (await apiFetch<BusinessDetail>(`/api/businesses/${businessId}`)).kpis.find(
                  (k) => k.id === kpi.id,
                ),
              limit,
            })
          : apiFetch(`/api/businesses/${businessId}/kpis`, {
              method: "POST",
              body: kpiBody(form),
              idempotencyKey: keyFor(kpiBody(form)),
              signal: limit,
            }),
      { name, message: kpi ? "Saved" : `Added ${name}` },
    );
  }

  return (
    <Dialog
      open={open}
      busy={saving}
      onOpenChange={onOpenChange}
      title={kpi ? "Edit KPI" : "Add a KPI"}
      dirty={dirty}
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
        <ClashNotices edit={edit} describe={KPI_WORDS} />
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
  const refresh = useRefreshBusinesses();
  const onClose = () => onOpenChange(false);
  const { fields, saving, save } = useDialogSave({ open, onClose, refresh });
  useOnOpen(open, () => setValue(target));
  return (
    <Dialog
      open={open}
      busy={saving}
      onOpenChange={onOpenChange}
      title="Second-income target"
      dirty={value !== target}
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
                (limit) =>
                  apiFetch("/api/me", {
                    method: "PATCH",
                    body: { secondIncomeTarget: value },
                    signal: limit,
                  }),
                { name: "Second-income target", message: "Target saved" },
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
