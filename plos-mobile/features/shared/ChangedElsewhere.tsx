import { formatDay } from "@/lib/dates";
import { StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Notice } from "~/components/ui/Notice";
import { space } from "~/lib/theme";

const LATEST_SHOWN = 120;

/**
 * Asks before a save would replace a newer value (edits.ts `changedElsewhere`).
 * What was typed stays in the field until the owner picks.
 */
export function ChangedElsewhere({
  what,
  about,
  latest,
  disabled = false,
  onKeepMine,
  onUseLatest,
}: {
  /** The field in a sentence, e.g. "notes" or "score". */
  what: string;
  /** What it belongs to, for the buttons' accessible names. */
  about: string;
  /** The saved value now; empty when it was cleared. */
  latest: string;
  disabled?: boolean;
  onKeepMine: () => void;
  onUseLatest: () => void;
}) {
  const text = latest.trim();
  const shown = text.length > LATEST_SHOWN ? `${text.slice(0, LATEST_SHOWN)}…` : text;
  return (
    <View style={styles.ask}>
      <Notice tone="attention">
        {`The saved ${what} changed while you were writing${shown ? ` to “${shown}”` : ": now empty"}. Pick which to keep before saving.`}
      </Notice>
      <View style={styles.actions}>
        <Button
          label="Keep mine"
          accessibilityLabel={`Keep my ${what}: ${about}`}
          variant="secondary"
          disabled={disabled}
          onPress={onKeepMine}
        />
        <Button
          label="Use the latest"
          accessibilityLabel={`Use the latest ${what}: ${about}`}
          variant="ghost"
          disabled={disabled}
          onPress={onUseLatest}
        />
      </View>
    </View>
  );
}

/** How each field is called in a sentence and, unless it's plain text, how its value reads. */
export type FieldWords<F extends object> = {
  [K in keyof F]: string | readonly [what: string, say: (value: F[K]) => string];
};

export const CHOOSE_FIRST = "Choose which version to keep first.";
export const sayOnOff = (on: boolean) => (on ? "on" : "off");
export const sayDay = (date: string) => (date ? formatDay(date) : "");

/** Every choice an edit form waits for, at its top (DESIGN §9.3). `edits` is `useEdits`' result. */
export function EditClashes<F extends object>({
  edits,
  words,
  about,
  disabled,
}: {
  edits: {
    changedElsewhere: readonly (keyof F)[];
    latest: F;
    keepMine: (key: keyof F) => void;
    drop: (key: keyof F) => void;
  };
  words: FieldWords<F>;
  /** The item's name. */
  about: string;
  disabled?: boolean;
}) {
  if (edits.changedElsewhere.length === 0) return null;
  const describe = <K extends keyof F>(key: K) => {
    const word = words[key];
    const value = edits.latest[key];
    return typeof word === "string"
      ? { what: word, latest: String(value ?? "") }
      : { what: word[0], latest: word[1](value) };
  };
  return (
    <View style={styles.clashes}>
      <AppText strong accessibilityRole="header">
        {CHOOSE_FIRST}
      </AppText>
      {edits.changedElsewhere.map((key) => (
        <ChangedElsewhere
          key={String(key)}
          {...describe(key)}
          about={about}
          disabled={disabled ?? false}
          onKeepMine={() => edits.keepMine(key)}
          onUseLatest={() => edits.drop(key)}
        />
      ))}
    </View>
  );
}

/** Says next to a switched-off Save why it is, because the choices can be scrolled out of sight. */
export function ChooseFirst({
  edits,
  where = "It's at the top.",
}: {
  edits: { changedElsewhere: readonly unknown[] };
  /** Where the choices are. */
  where?: string;
}) {
  if (edits.changedElsewhere.length === 0) return null;
  return (
    <AppText variant="small" tone="attention" accessibilityLiveRegion="polite">
      {`${CHOOSE_FIRST} ${where}`}
    </AppText>
  );
}

const styles = StyleSheet.create({
  clashes: { gap: space[3] },
  ask: { gap: space[2] },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
});
