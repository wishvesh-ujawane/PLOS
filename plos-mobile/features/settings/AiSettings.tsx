import { addMonths, formatMonth, todayIst } from "@/lib/dates";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { Field } from "~/components/ui/Field";
import { ChoiceField } from "~/components/ui/Fields";
import { ListRow } from "~/components/ui/ListRow";
import { Notice } from "~/components/ui/Notice";
import { useToast } from "~/components/ui/Toast";
import { QueryRegion } from "~/features/shell/QueryRegion";
import { ApiError } from "~/lib/api/client";
import { space } from "~/lib/theme";
import { useAiModel, useAiUsage, useOnline, useSettingsChanges } from "./hooks";

export const countText = (n: number) => n.toLocaleString("en-IN");

/** AI model (F1, API §7.2): the owner's choice overrides the server's default. */
export function AiSection() {
  const model = useAiModel();
  const { online, hint } = useOnline();
  const changes = useSettingsChanges();
  const toast = useToast();
  const [value, setValue] = useState<string | null>(null);
  const [error, setError] = useState<string | undefined>();
  return (
    <QueryRegion query={model} what="the AI settings" isEmpty={() => false} empty={null}>
      {(m) => (
        <Card>
          {!m.configured ? (
            <Notice>
              AI isn&apos;t set up on the server, so PLOS uses rule-based suggestions.
            </Notice>
          ) : null}
          <AppText>{`In use: ${m.activeModel ?? "none"}${m.model ? "" : " (the default)"}`}</AppText>
          <Field
            label="Model (optional)"
            hint={`Leave empty for the default${m.defaultModel ? `, ${m.defaultModel}` : ""}.`}
            value={value ?? m.model ?? ""}
            autoCapitalize="none"
            autoCorrect={false}
            error={error}
            onChangeText={setValue}
          />
          <Button
            label="Save model"
            disabled={!online || value === null}
            accessibilityHint={hint}
            loading={changes.aiModel.isPending}
            onPress={() => {
              setError(undefined);
              changes.aiModel.mutate((value ?? "").trim() || null, {
                onSuccess: () => {
                  setValue(null);
                  toast("Model saved");
                },
                onError: (e) =>
                  setError(
                    e instanceof ApiError
                      ? (e.fields?.model ?? e.message)
                      : "Couldn't save. Try again.",
                  ),
              });
            }}
          />
        </Card>
      )}
    </QueryRegion>
  );
}

/** AI usage (DESIGN §14.13): read-only, by feature and month; no budgets. */
export function AiUsageSection() {
  const current = todayIst().slice(0, 7);
  const [month, setMonth] = useState(current);
  const usage = useAiUsage(month);
  const months = Array.from({ length: 6 }, (_, i) => addMonths(`${current}-01`, -i).slice(0, 7));
  return (
    <>
      <ChoiceField
        label="Month"
        value={month}
        choices={months.map((m) => ({ value: m, label: formatMonth(m) }))}
        onChange={setMonth}
      />
      <QueryRegion
        query={usage}
        what="AI usage"
        isEmpty={(u) => u.rows.length === 0}
        empty={<AppText tone="inkMuted">{`No AI calls in ${formatMonth(month)}.`}</AppText>}
      >
        {(u) => (
          <Card>
            {u.rows.map((r, index) => (
              <ListRow
                key={r.feature}
                first={index === 0}
                title={r.feature.replace(/_/g, " ")}
                secondary={`${countText(r.calls)} calls · ${countText(r.tokensIn)} tokens in · ${countText(r.tokensOut)} out`}
                trailing={
                  r.costMeasured === false ? (
                    <AppText variant="small" tone="inkMuted">
                      Not measured
                    </AppText>
                  ) : (
                    <View style={styles.cost}>
                      <AppText variant="small" tone="inkMuted">
                        US$
                      </AppText>
                      <AppText strong>{r.costEstimate}</AppText>
                    </View>
                  )
                }
              />
            ))}
          </Card>
        )}
      </QueryRegion>
    </>
  );
}

const styles = StyleSheet.create({
  cost: { alignItems: "flex-end", gap: space[1] },
});
