import { formatDay, todayIst } from "@/lib/dates";
import { useState } from "react";
import { Alert } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { StatusChip } from "~/components/ui/Chip";
import { Field } from "~/components/ui/Field";
import { ListRow } from "~/components/ui/ListRow";
import { Notice } from "~/components/ui/Notice";
import { useToast } from "~/components/ui/Toast";
import { QueryRegion } from "~/features/shell/QueryRegion";
import { ApiError } from "~/lib/api/client";
import { errorText, useOnline, useSettingsChanges, useTokens } from "./hooks";

/**
 * Connections (DESIGN §14.13, API §8): access tokens that let the Master
 * Planner send its data. The secret is shown once, right after creation.
 */
export function ConnectionsSection() {
  const [secret, setSecret] = useState<string | null>(null);
  return (
    <>
      {secret ? (
        <Card>
          <Notice tone="attention">
            Copy this token now. You won&apos;t see it again. Paste it into the planner&apos;s
            &quot;Sync to PLOS&quot; settings.
          </Notice>
          {/* No clipboard package (ARCHITECTURE §19.2): the text is selectable instead. */}
          <AppText selectable accessibilityLabel="New token">
            {secret}
          </AppText>
          <Button label="Done" variant="secondary" onPress={() => setSecret(null)} />
        </Card>
      ) : (
        <NewTokenCard onCreated={setSecret} />
      )}
      <TokenList />
    </>
  );
}

function NewTokenCard({ onCreated }: { onCreated: (secret: string) => void }) {
  const { online, hint } = useOnline();
  const changes = useSettingsChanges();
  const [name, setName] = useState("Master Planner");
  const [origin, setOrigin] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  return (
    <Card>
      <AppText variant="heading" strong accessibilityRole="header">
        New token
      </AppText>
      <AppText variant="small" tone="inkMuted">
        Access tokens let the Master Planner send its data to PLOS. Each token works only from the
        site you name.
      </AppText>
      <Field label="Name" value={name} maxLength={60} error={fields.name} onChangeText={setName} />
      <Field
        label="Allowed site"
        hint="The planner's address, like https://planner.example.com. Requests from any other site are refused."
        value={origin}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        error={fields.allowedOrigin}
        onChangeText={setOrigin}
      />
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Button
        label="Create token"
        disabled={!online || !name.trim() || !origin.trim()}
        accessibilityHint={hint}
        loading={changes.createToken.isPending}
        onPress={() => {
          setFields({});
          setError(null);
          changes.createToken.mutate(
            { name: name.trim(), scopes: ["IMPORT_PLANNER"], allowedOrigin: origin.trim() },
            {
              onSuccess: (r) => onCreated(r.secret),
              onError: (e) =>
                e instanceof ApiError && e.fields ? setFields(e.fields) : setError(errorText(e)),
            },
          );
        }}
      />
    </Card>
  );
}

function TokenList() {
  const tokens = useTokens();
  const { online, hint } = useOnline();
  const changes = useSettingsChanges();
  const toast = useToast();
  const today = todayIst();
  const revoke = (id: string, name: string) =>
    Alert.alert(`Revoke '${name}'?`, "The planner can't send data with it any more.", [
      { text: "Keep it", style: "cancel" },
      {
        text: "Revoke",
        style: "destructive",
        onPress: () =>
          changes.revokeToken.mutate(id, {
            onSuccess: () => toast("Token revoked"),
            onError: (e) => toast(errorText(e)),
          }),
      },
    ]);
  return (
    <Card>
      <AppText variant="heading" strong accessibilityRole="header">
        Your tokens
      </AppText>
      <QueryRegion
        query={tokens}
        what="your tokens"
        isEmpty={(l) => l.length === 0}
        empty={
          <AppText tone="inkMuted">
            No tokens yet. Create one to connect the Master Planner.
          </AppText>
        }
      >
        {(list) =>
          list.map((t, index) => (
            <ListRow
              key={t.id}
              first={index === 0}
              title={t.name}
              secondary={[
                t.allowedOrigin,
                t.lastUsedAt
                  ? `Last used ${formatDay(todayIst(new Date(t.lastUsedAt)), { today })}`
                  : "Never used",
              ]
                .filter(Boolean)
                .join(" · ")}
              trailing={
                t.revokedAt ? (
                  <StatusChip label="Revoked" />
                ) : (
                  <Button
                    label="Revoke"
                    accessibilityLabel={`Revoke '${t.name}'`}
                    variant="destructive-ghost"
                    disabled={!online}
                    accessibilityHint={hint}
                    onPress={() => revoke(t.id, t.name)}
                  />
                )
              }
            />
          ))
        }
      </QueryRegion>
    </Card>
  );
}
