"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Notice } from "@/components/ui/notice";
import { SkeletonRegion } from "@/components/ui/skeleton";
import { notify } from "@/components/ui/toast";
import { ApiError } from "@/lib/query";
import { useAiModel, useSaveAiModel } from "./use-data";

/**
 * Settings → AI model (IMPLEMENTATION-PLAN F1): change the model without
 * redeploying. A new slug is tried first; if it doesn't answer, nothing changes.
 */
export function AiModelSettings() {
  const setting = useAiModel();
  const save = useSaveAiModel();
  const [draft, setDraft] = React.useState<string | null>(null);
  const [fieldError, setFieldError] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const s = setting.data;
  const value = draft ?? s?.model ?? "";

  async function submit(model: string | null) {
    setFieldError(null);
    setError(null);
    try {
      await save.mutateAsync(model);
      setDraft(null);
      notify(model ? "Model checked and saved" : "Back to the default model");
    } catch (err) {
      if (err instanceof ApiError && err.fields?.model) setFieldError(err.fields.model);
      else setError(err instanceof ApiError ? err.message : "Couldn't save. Try again.");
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
      <h1 className="text-title font-semibold">AI model</h1>
      <Card as="section" aria-labelledby="model-heading">
        <CardHeader>
          <CardTitle as="h2" id="model-heading">
            Model
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {setting.isError ? (
            <Notice tone="danger">Couldn&apos;t load the AI setting. Refresh to try again.</Notice>
          ) : !s ? (
            <SkeletonRegion label="Loading the AI setting" lines={3} />
          ) : (
            <>
              {!s.configured ? (
                <Notice tone="attention">
                  AI isn&apos;t set up on this server, so PLOS uses rule-based suggestions.
                </Notice>
              ) : null}
              <dl className="grid gap-3 tablet:grid-cols-2">
                <div>
                  <dt className="text-small text-ink-muted">In use now</dt>
                  <dd className="break-all text-body font-semibold">{s.activeModel ?? "None"}</dd>
                </div>
                <div>
                  <dt className="text-small text-ink-muted">Server default (AI_MODEL)</dt>
                  <dd className="break-all text-body">{s.defaultModel ?? "Not set"}</dd>
                </div>
              </dl>
              <form
                className="space-y-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  const model = value.trim();
                  void submit(model ? model : null);
                }}
              >
                <Field
                  label="Model slug"
                  hint="From Portkey's Model Catalog, e.g. @openai-prod/gpt-4o-mini. PLOS tries it before saving."
                  {...(fieldError ? { error: fieldError } : {})}
                >
                  {(control) => (
                    <Input
                      {...control}
                      value={value}
                      maxLength={120}
                      autoComplete="off"
                      spellCheck={false}
                      onChange={(e) => setDraft(e.target.value)}
                    />
                  )}
                </Field>
                {error ? <Notice tone="danger">{error}</Notice> : null}
                <div className="flex flex-wrap gap-2">
                  <Button type="submit" loading={save.isPending}>
                    Check and save
                  </Button>
                  {s.model ? (
                    <Button
                      type="button"
                      variant="ghost"
                      disabled={save.isPending}
                      onClick={() => void submit(null)}
                    >
                      Use the default
                    </Button>
                  ) : null}
                </div>
              </form>
              <p className="text-small text-ink-muted">
                API keys stay in Portkey. AI usage shows which model answered each call.
              </p>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
