import { PROFILE_MAX_CHARS, type RoutineSuggestion } from "@/lib/validations/onboarding";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import { router } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Field } from "~/components/ui/Field";
import { ListRow } from "~/components/ui/ListRow";
import { Notice } from "~/components/ui/Notice";
import { Skeleton } from "~/components/ui/Skeleton";
import { useMe, useOnline } from "~/features/settings/hooks";
import { QueryRegion } from "~/features/shell/QueryRegion";
import { ApiError } from "~/lib/api/client";
import { space } from "~/lib/theme";
import { useOnboardingChanges } from "./hooks";
import { countsText } from "./lifeboard";
import { initialTimes, routineFields, toRoutineInput, type RoutineTimes } from "./routine";
import type { ProfileImport } from "./schemas";

const failed = (err: unknown, fallback: string) =>
  err instanceof ApiError ? err.message : fallback;

/** Step 2: the Life-Board JSON backup → preview → import (PRD FR-ONB-02). */
export function LifeBoardStep({ onDone }: { onDone: () => void }) {
  const { online, hint } = useOnline();
  const { uploadLifeBoard, confirmLifeBoard, discardImport } = useOnboardingChanges();
  const [file, setFile] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ id: string; text: string; notices: string[] } | null>(
    null,
  );
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function pick() {
    setError(null);
    const picked = await DocumentPicker.getDocumentAsync({
      type: ["application/json", "text/plain", "*/*"],
      copyToCacheDirectory: true,
    });
    const asset = picked.canceled ? null : picked.assets[0];
    if (!asset) return;
    setFile(asset.name);
    uploadLifeBoard.mutate(
      { uri: asset.uri, name: asset.name },
      {
        onSuccess: (p) =>
          setPreview({
            id: p.id,
            text: countsText(p.counts) || "nothing to import",
            notices: p.notices,
          }),
        onError: (e) =>
          setError(
            `${asset.name}: ${failed(e, "Couldn't upload. Check your connection and try again.")}`,
          ),
      },
    );
  }

  if (result) return <Notice tone="success">{result}</Notice>;
  return (
    <>
      <AppText tone="inkMuted">
        In the Life-Board, choose Export backup, then pick that file here. Your areas, focus,
        journal, visions, projects, lists and past weekly checks come across.
      </AppText>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {uploadLifeBoard.isPending ? <Skeleton label="Reading the backup" rows={2} /> : null}
      {!preview ? (
        <Button
          label="Choose the backup file"
          variant="secondary"
          disabled={!online || uploadLifeBoard.isPending}
          accessibilityHint={hint}
          onPress={() => void pick()}
        />
      ) : (
        <>
          <AppText>{`${file ?? "The backup"} has ${preview.text}.`}</AppText>
          {preview.notices.map((n) => (
            <Notice key={n}>{n}</Notice>
          ))}
          <View style={styles.row}>
            <Button
              label="Import"
              disabled={!online}
              accessibilityHint={hint}
              loading={confirmLifeBoard.isPending}
              onPress={() =>
                confirmLifeBoard.mutate(preview.id, {
                  onSuccess: (r) => {
                    const added = countsText(r.created);
                    setResult(
                      added
                        ? `Imported ${added}.`
                        : "Everything in this backup is already in PLOS.",
                    );
                    onDone();
                  },
                  onError: (e) => setError(failed(e, "Couldn't import. Try again.")),
                })
              }
            />
            <Button
              label="Choose another file"
              variant="secondary"
              loading={discardImport.isPending}
              onPress={() => {
                // Leaving the preview behind is harmless: it expires on the server.
                discardImport.mutate(preview.id);
                setPreview(null);
                setFile(null);
              }}
            />
          </View>
        </>
      )}
    </>
  );
}

/**
 * Step 3: a profile markdown file → suggestions in Approvals (PRD FR-ONB-03).
 * Routine times found in it pre-fill the next step; nothing is saved here.
 */
export function ProfileStep({ onDone }: { onDone: (routine: RoutineSuggestion | null) => void }) {
  const { online, hint } = useOnline();
  const { readProfile } = useOnboardingChanges();
  const [text, setText] = useState("");
  const [result, setResult] = useState<ProfileImport | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function pick() {
    setError(null);
    const picked = await DocumentPicker.getDocumentAsync({
      type: ["text/markdown", "text/plain", "*/*"],
      copyToCacheDirectory: true,
    });
    const asset = picked.canceled ? null : picked.assets[0];
    if (!asset) return;
    if ((asset.size ?? 0) > PROFILE_MAX_CHARS)
      return setError("The profile is too long (50 KB at most).");
    try {
      setText(await new File(asset.uri).text());
    } catch {
      setError("Couldn't read that file. Paste its text instead.");
    }
  }

  if (result) {
    const count = result.proposals.length;
    return (
      <>
        <Notice
          tone="success"
          action={
            count > 0 ? (
              <Button
                label="Open Approvals"
                variant="ghost"
                onPress={() => router.push("/approvals")}
              />
            ) : null
          }
        >
          {count > 0
            ? `${count} suggestion${count === 1 ? " is" : "s are"} waiting for you in Approvals: memories, people, key dates and goals. Nothing is saved until you approve it.`
            : "Nothing new was found in the profile."}
        </Notice>
        {result.routine ? (
          <AppText tone="inkMuted">Your routine times are filled in on the next step.</AppText>
        ) : null}
      </>
    );
  }
  return (
    <>
      <AppText tone="inkMuted">
        Add your profile.md (who you are, the people in your life, important dates, goals, your
        routine). The AI turns it into suggestions you approve one by one.
      </AppText>
      <Button label="Choose the profile file" variant="secondary" onPress={() => void pick()} />
      <Field
        label="Or paste it here"
        hint="50 KB at most."
        value={text}
        multiline
        maxLength={PROFILE_MAX_CHARS}
        onChangeText={setText}
      />
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Button
        label="Read my profile"
        disabled={!online}
        accessibilityHint={hint}
        loading={readProfile.isPending}
        onPress={() => {
          if (!text.trim()) return setError("Add your profile file or paste its text first.");
          setError(null);
          readProfile.mutate(text, {
            onSuccess: (r) => {
              setResult(r);
              onDone(r.routine);
            },
            onError: (e) =>
              setError(failed(e, "Couldn't read the profile. Check your connection.")),
          });
        }}
      />
    </>
  );
}

const TIME_FIELDS: readonly (readonly [keyof RoutineTimes, string])[] = [
  ["wake", "Wake up"],
  ["workStart", "Work starts"],
  ["workEnd", "Work ends"],
];
const SIDE_FIELDS: readonly (readonly [keyof RoutineTimes, string])[] = [
  ["weekdayStart", "Weekdays from"],
  ["weekdayEnd", "Weekdays to"],
  ["weekendStart", "Weekends from"],
  ["weekendEnd", "Weekends to"],
];

/**
 * Step 4: wake-up, work and side-project hours and quiet hours (PRD FR-ONB-01
 * (4)). Saving sets the weekday day templates and quiet hours.
 */
export function RoutineStep({
  suggestion,
  onDone,
}: {
  suggestion: RoutineSuggestion | null;
  onDone: () => void;
}) {
  const me = useMe();
  return (
    <QueryRegion query={me} what="your settings" isEmpty={() => false} empty={null}>
      {(m) => (
        <RoutineForm
          initial={initialTimes(suggestion, {
            start: m.user.quietStartMin,
            end: m.user.quietEndMin,
          })}
          fromProfile={suggestion !== null}
          onDone={onDone}
        />
      )}
    </QueryRegion>
  );
}

function RoutineForm({
  initial,
  fromProfile,
  onDone,
}: {
  initial: RoutineTimes;
  fromProfile: boolean;
  onDone: () => void;
}) {
  const { online, hint } = useOnline();
  const { saveRoutine } = useOnboardingChanges();
  const [times, setTimes] = useState(initial);
  const [fields, setFields] = useState<Partial<Record<keyof RoutineTimes, string>>>({});
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  if (saved)
    return (
      <Notice tone="success">
        Routine saved. New weekday plans start from it. Fine-tune it any time in Settings → Profile
        &amp; routine.
      </Notice>
    );
  const time = ([key, label]: readonly [keyof RoutineTimes, string], fieldHint?: string) => (
    <Field
      key={key}
      label={label}
      hint={fieldHint}
      value={times[key]}
      maxLength={5}
      keyboardType="numbers-and-punctuation"
      error={fields[key]}
      onChangeText={(v) => setTimes((t) => ({ ...t, [key]: v }))}
    />
  );
  return (
    <>
      <AppText tone="inkMuted">
        {`Your usual weekday. PLOS builds your work-from-home and office day templates from it.${fromProfile ? " Times from your profile are filled in; check them before saving." : ""}`}
      </AppText>
      {TIME_FIELDS.map((f) => time(f))}
      <AppText strong>Side project (optional)</AppText>
      {SIDE_FIELDS.map((f) => time(f))}
      {time(["quietStart", "Quiet hours from"], "No notifications from this time.")}
      {time(["quietEnd", "Quiet hours to"])}
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Button
        label="Save routine"
        disabled={!online}
        accessibilityHint={hint}
        loading={saveRoutine.isPending}
        onPress={() => {
          setError(null);
          const { input, fields: problems } = toRoutineInput(times);
          setFields(problems);
          if (!input) return;
          saveRoutine.mutate(input, {
            onSuccess: () => {
              setSaved(true);
              onDone();
            },
            onError: (e) => {
              if (e instanceof ApiError && e.fields) setFields(routineFields(e.fields));
              setError(failed(e, "Couldn't save. Try again."));
            },
          });
        }}
      />
    </>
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
] as const;

/** Step 5: optional finance imports (PRD FR-ONB-01 (5)); opening one finishes setup first. */
export function FinanceStep({ onOpen }: { onOpen: (href: string) => void }) {
  return (
    <>
      <AppText tone="inkMuted">
        Bring in your money data now, or later from Finance. Opening one of these finishes setup.
      </AppText>
      {FINANCE_LINKS.map((link, index) => (
        <ListRow
          key={link.href}
          first={index === 0}
          title={link.title}
          secondary={link.text}
          onPress={() => onOpen(link.href)}
        />
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
});
