import { formatDay } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import * as DocumentPicker from "expo-document-picker";
import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { ChoiceField, SwitchField } from "~/components/ui/Fields";
import { ListRow } from "~/components/ui/ListRow";
import { Notice } from "~/components/ui/Notice";
import { ApiError } from "~/lib/api/client";
import { useSyncStatus } from "~/lib/sync/provider";
import { space } from "~/lib/theme";
import { useCategories, useCsvImport } from "./hooks";
import { CLASS_LABELS, importCounts, type CsvPreview, type FinanceClass } from "./schemas";

export const MAX_IMPORT_BYTES = 4 * 1024 * 1024;

/** A file shared into PLOS from another app (DESIGN §17.7), already checked for size. */
export interface SharedFile {
  uri: string;
  name: string;
  mimeType: string;
}

const STEPS = ["Choose file", "Preview", "Map categories", "Confirm"] as const;

function errorText(err: unknown): string {
  return err instanceof ApiError
    ? err.message
    : "Couldn't upload. Check your connection and try again.";
}

/**
 * The Finance Clarity CSV import (DESIGN §9.5): choose a file with Android's
 * picker (or shared from another app, DESIGN §17.7), preview, map new
 * categories, confirm. Online-only (PRD FR-MOB-06).
 */
export function ImportScreen({ shared }: { shared?: SharedFile | undefined }) {
  const { online } = useSyncStatus();
  const flow = useCsvImport();
  const categories = useCategories();
  const [preview, setPreview] = useState<CsvPreview | null>(null);
  const [step, setStep] = useState(0);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [includeLikely, setIncludeLikely] = useState(false);
  const counts = preview ? importCounts(preview.counts, includeLikely) : null;
  const busy = flow.upload.isPending || flow.map.isPending || flow.confirm.isPending;

  const onUploaded = {
    onSuccess: (p: CsvPreview) => {
      setPreview(p);
      setIncludeLikely(false);
      setStep(1);
    },
    onError: (err: Error) => setError(errorText(err)),
  };

  async function choose() {
    setError(null);
    const picked = await DocumentPicker.getDocumentAsync({
      type: ["text/csv", "text/comma-separated-values", "application/vnd.ms-excel", "text/plain"],
      copyToCacheDirectory: true,
    });
    const file = picked.canceled ? null : picked.assets[0];
    if (!file) return;
    if (file.size !== undefined && file.size > MAX_IMPORT_BYTES)
      return setError("This file is over 4 MB.");
    flow.upload.mutate(
      { uri: file.uri, name: file.name, mimeType: file.mimeType ?? "text/csv" },
      onUploaded,
    );
  }

  // A shared file goes straight to its preview, once (DESIGN §17.7).
  const sendShared = flow.upload.mutate;
  const sharedSent = useRef(false);
  useEffect(() => {
    if (!shared || !online || sharedSent.current) return;
    sharedSent.current = true;
    sendShared(shared, {
      onSuccess: (p) => {
        setPreview(p);
        setStep(1);
      },
      onError: (err) => setError(errorText(err)),
    });
  }, [shared, online, sendShared]);

  function saveMappings() {
    if (!preview) return;
    const mappings = preview.unmappedSources
      .map((s) => ({ sourceName: s.sourceName, categoryId: mapping[s.sourceName] ?? "" }))
      .filter((m) => m.categoryId);
    if (mappings.length < preview.unmappedSources.length)
      return setError("Pick a category for each one.");
    setError(null);
    flow.map.mutate(
      { id: preview.id, mappings },
      {
        onSuccess: (p) => {
          setPreview(p);
          setStep(3);
        },
        onError: (err) => setError(errorText(err)),
      },
    );
  }

  function confirm() {
    if (!preview) return;
    setError(null);
    const input = { id: preview.id, includeLikely: includeLikely && (counts?.likely ?? 0) > 0 };
    flow.confirm.mutate(input, {
      onSuccess: (r) =>
        setDone(
          r.status === "APPLIED"
            ? `Imported ${r.newCount ?? 0} new transaction${r.newCount === 1 ? "" : "s"}${r.duplicateCount ? `; ${r.duplicateCount} were already in PLOS` : ""}.`
            : "Already up to date. Nothing changed.",
        ),
      onError: (err) => setError(errorText(err)),
    });
  }

  function leave() {
    if (preview && !done) flow.discard.mutate(preview.id);
    router.back();
  }

  if (!online) {
    return (
      <Notice action={<Button label="Back" variant="ghost" onPress={() => router.back()} />}>
        Importing needs a connection. Share or choose the file again when you&apos;re online.
      </Notice>
    );
  }
  if (done) {
    return (
      <Notice
        tone="success"
        action={
          <Button
            label="Go to Finance"
            variant="ghost"
            onPress={() => router.replace("/finance")}
          />
        }
      >
        {done}
      </Notice>
    );
  }

  return (
    <>
      <AppText
        variant="small"
        tone="inkMuted"
      >{`Step ${step + 1} of ${STEPS.length}: ${STEPS[step]}`}</AppText>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {step === 0 ? (
        <Card>
          <AppText>Choose the CSV you exported from Finance Clarity (up to 4 MB).</AppText>
          <Button
            label="Choose file"
            loading={flow.upload.isPending}
            onPress={() => void choose()}
          />
        </Card>
      ) : null}
      {step >= 1 && preview && counts ? (
        <Card>
          <AppText variant="heading" strong accessibilityRole="header">
            Preview
          </AppText>
          <AppText>{`${preview.counts.rows} rows: ${preview.counts.new} new, ${counts.alreadyIn} already in PLOS,${counts.likely > 0 ? ` ${counts.likely} possible duplicates,` : ""} ${preview.counts.invalid} can't be read.`}</AppText>
          {Object.entries(preview.totals).map(([cls, total]) => (
            <AppText
              key={cls}
              variant="small"
              tone="inkMuted"
            >{`${CLASS_LABELS[cls as FinanceClass] ?? cls}: ${formatMoney(total)}`}</AppText>
          ))}
          {preview.notices.map((n) => (
            <Notice key={n}>{n}</Notice>
          ))}
          {preview.invalidRows.slice(0, 5).map((r) => (
            <AppText
              key={`${r.row}-${r.column}`}
              variant="small"
              tone="danger"
            >{`Row ${r.row}, ${r.column}: ${r.reason}`}</AppText>
          ))}
        </Card>
      ) : null}
      {step === 2 && preview ? (
        <Card>
          <AppText variant="heading" strong accessibilityRole="header">
            Map categories
          </AppText>
          {preview.unmappedSources.map((s) => (
            <ChoiceField
              key={s.sourceName}
              label={`${s.sourceName} (${s.rowCount} rows)`}
              value={mapping[s.sourceName] ?? ""}
              choices={[
                { value: "", label: "Pick a category" },
                ...(categories.data ?? [])
                  .filter((c) => !c.archivedAt)
                  .map((c) => ({ value: c.id, label: `${c.name} (${CLASS_LABELS[c.class]})` })),
              ]}
              onChange={(categoryId) => setMapping((m) => ({ ...m, [s.sourceName]: categoryId }))}
            />
          ))}
          <AppText variant="small" tone="inkMuted">
            New categories are made on the web; here you can use the ones you have.
          </AppText>
        </Card>
      ) : null}
      {step >= 1 && preview && counts && counts.likely > 0 ? (
        <LikelyDuplicates preview={preview} count={counts.likely} />
      ) : null}
      {step === 3 && counts ? (
        <Card>
          {counts.likely > 0 ? (
            <SwitchField
              label="Import likely duplicates too"
              description={`${counts.likely} ${counts.likely === 1 ? "row looks" : "rows look"} already imported. Turn this on only if they're separate transactions.`}
              value={includeLikely}
              disabled={busy}
              onChange={setIncludeLikely}
            />
          ) : null}
          <AppText accessibilityLiveRegion="polite">
            {`Ready to import ${counts.adding} new ${counts.adding === 1 ? "transaction" : "transactions"}.`}
          </AppText>
        </Card>
      ) : null}
      <View style={styles.nav}>
        <Button label="Cancel" variant="ghost" disabled={busy} onPress={leave} />
        {step === 1 ? (
          <Button
            label="Continue"
            disabled={preview?.counts.invalid ? preview.counts.invalid > 0 : false}
            onPress={() => setStep(preview && preview.unmappedSources.length > 0 ? 2 : 3)}
          />
        ) : null}
        {step === 2 ? (
          <Button label="Save the mapping" loading={flow.map.isPending} onPress={saveMappings} />
        ) : null}
        {step === 3 ? (
          <Button label="Import" loading={flow.confirm.isPending} onPress={confirm} />
        ) : null}
      </View>
    </>
  );
}

const LIKELY_SHOWN = 10;

/** Rows that match a stored transaction in all but its category, so the owner can tell. */
function LikelyDuplicates({ preview, count }: { preview: CsvPreview; count: number }) {
  const rows = (preview.likelyDuplicates ?? []).slice(0, LIKELY_SHOWN);
  return (
    <Card>
      <AppText variant="heading" strong accessibilityRole="header">
        {`Possible duplicates (${count})`}
      </AppText>
      <AppText variant="small" tone="inkMuted">
        PLOS already has a transaction with the same date, amount and note under another category.
        They&apos;re left out unless you choose to import them.
      </AppText>
      <View>
        {rows.map((r, index) => (
          <ListRow
            key={r.row}
            first={index === 0}
            title={r.note || r.sourceCategory}
            secondary={`${formatDay(r.occurredOn)} · ${r.sourceCategory}, in PLOS as ${r.existingCategory}`}
            trailing={<AppText strong>{formatMoney(r.amount)}</AppText>}
          />
        ))}
      </View>
      {count > rows.length ? (
        <AppText variant="small" tone="inkMuted">{`And ${count - rows.length} more.`}</AppText>
      ) : null}
    </Card>
  );
}
const styles = StyleSheet.create({
  nav: { flexDirection: "row", justifyContent: "flex-end", gap: space[2] },
});
