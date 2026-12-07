"use client";

import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, Copy } from "lucide-react";
import { QueryRegion } from "@/components/layout/RegionBoundary";
import { StatusChip } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ListRow } from "@/components/ui/list-row";
import { Notice } from "@/components/ui/notice";
import { EmptyState } from "@/components/ui/states";
import { notify } from "@/components/ui/toast";
import { formatDay, todayIst } from "@/lib/dates";
import { ApiError, apiFetch, queryKeys } from "@/lib/query";

interface Token {
  id: string;
  name: string;
  scopes: string[];
  allowedOrigin: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

const PLANNER_ORIGIN = "https://finance.wishveshujawane.in";
const KEY = queryKeys.list("tokens");

function dayOf(iso: string) {
  return formatDay(todayIst(new Date(iso)), { today: todayIst() });
}

/**
 * Settings → Connections (PRD §10, API §7.17): personal access tokens for the
 * Master Planner sync. The secret is shown once, right after creation.
 */
export function ConnectionsSettings() {
  const client = useQueryClient();
  const tokens = useQuery({ queryKey: KEY, queryFn: () => apiFetch<Token[]>("/api/tokens") });
  const [name, setName] = React.useState("Master Planner");
  const [origin, setOrigin] = React.useState(PLANNER_ORIGIN);
  const [fields, setFields] = React.useState<Record<string, string>>({});
  const [secret, setSecret] = React.useState<string | null>(null);
  const [revoking, setRevoking] = React.useState<Token | null>(null);

  const create = useMutation({
    mutationFn: () =>
      apiFetch<{ token: Token; secret: string }>("/api/tokens", {
        method: "POST",
        body: { name, scopes: ["IMPORT_PLANNER"], allowedOrigin: origin },
      }),
    onSuccess: async (result) => {
      setSecret(result.secret);
      setFields({});
      await client.invalidateQueries({ queryKey: KEY });
    },
    onError: (err) =>
      setFields(err instanceof ApiError ? (err.fields ?? { _root: err.message }) : {}),
  });

  const revoke = useMutation({
    mutationFn: (id: string) => apiFetch<Token>(`/api/tokens/${id}/revoke`, { method: "POST" }),
    onSuccess: async () => {
      setRevoking(null);
      notify("Token revoked");
      await client.invalidateQueries({ queryKey: KEY });
    },
  });

  return (
    <div className="mx-auto max-w-[720px] space-y-6">
      <div>
        <Link
          href="/settings"
          className="inline-flex items-center gap-1 text-small text-ink-muted hover:text-ink"
        >
          <ChevronLeft aria-hidden="true" className="size-4" />
          Settings
        </Link>
        <h1 className="mt-1 text-title font-semibold">Connections</h1>
        <p className="mt-1 text-body text-ink-muted">
          Access tokens let the Master Planner send its data to PLOS. Each token works only from the
          site you name.
        </p>
      </div>

      <Card as="section" aria-labelledby="new-token">
        <CardHeader>
          <CardTitle as="h2" id="new-token">
            New token
          </CardTitle>
        </CardHeader>
        <CardContent>
          {secret ? (
            <div className="space-y-3">
              <Notice tone="attention">
                Copy this token now. You won&apos;t see it again. Paste it into the planner&apos;s
                &quot;Sync to PLOS&quot; settings.
              </Notice>
              <div className="flex flex-wrap items-center gap-2">
                <code className="min-w-0 flex-1 break-all rounded-md bg-surface-sunken px-3 py-2 text-small">
                  {secret}
                </code>
                <Button
                  variant="secondary"
                  onClick={() =>
                    navigator.clipboard
                      .writeText(secret)
                      .then(() => notify("Token copied"))
                      .catch(() => notify("Couldn't copy. Select the text and copy it."))
                  }
                >
                  <Copy aria-hidden="true" />
                  Copy token
                </Button>
              </div>
              <Button variant="ghost" onClick={() => setSecret(null)}>
                Done
              </Button>
            </div>
          ) : (
            <form
              noValidate
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                create.mutate();
              }}
            >
              {fields._root ? <Notice tone="danger">{fields._root}</Notice> : null}
              <Field label="Name" error={fields.name}>
                {(p) => (
                  <Input
                    {...p}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={60}
                  />
                )}
              </Field>
              <Field
                label="Allowed site"
                hint="The planner's address. Requests from any other site are refused."
                error={fields.allowedOrigin}
              >
                {(p) => (
                  <Input
                    {...p}
                    type="url"
                    inputMode="url"
                    value={origin}
                    onChange={(e) => setOrigin(e.target.value)}
                  />
                )}
              </Field>
              <Button type="submit" loading={create.isPending}>
                Create token
              </Button>
            </form>
          )}
        </CardContent>
      </Card>

      <Card as="section" aria-labelledby="token-list">
        <CardHeader>
          <CardTitle as="h2" id="token-list">
            Tokens
          </CardTitle>
        </CardHeader>
        <CardContent>
          <QueryRegion
            query={tokens}
            loadingLabel="Loading tokens"
            isEmpty={(list) => list.length === 0}
            empty={
              <EmptyState
                title="No tokens yet."
                description="Create one to connect the Master Planner."
              />
            }
          >
            {(list) => (
              <ul aria-label="Access tokens">
                {list.map((t) => (
                  <ListRow
                    key={t.id}
                    title={t.name}
                    secondary={
                      <>
                        <span>{t.allowedOrigin ?? "Any site"}</span>
                        <span>Created {dayOf(t.createdAt)}</span>
                        <span>
                          {t.lastUsedAt ? `Last used ${dayOf(t.lastUsedAt)}` : "Never used"}
                        </span>
                      </>
                    }
                    meta={
                      t.revokedAt ? (
                        <StatusChip>Revoked</StatusChip>
                      ) : (
                        <StatusChip tone="ok">Active</StatusChip>
                      )
                    }
                    actions={
                      t.revokedAt ? undefined : (
                        <Button
                          variant="destructive-ghost"
                          size="sm"
                          onClick={() => setRevoking(t)}
                        >
                          Revoke
                        </Button>
                      )
                    }
                  />
                ))}
              </ul>
            )}
          </QueryRegion>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={revoking !== null}
        onOpenChange={(open) => !open && setRevoking(null)}
        title={`Revoke '${revoking?.name ?? ""}'?`}
        description="Anything using this token stops working at once. This can't be undone."
        confirmLabel="Revoke"
        loading={revoke.isPending}
        onConfirm={() => revoking && revoke.mutate(revoking.id)}
      />
    </div>
  );
}
