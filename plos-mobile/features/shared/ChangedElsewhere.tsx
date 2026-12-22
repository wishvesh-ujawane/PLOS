import { StyleSheet, View } from "react-native";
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

const styles = StyleSheet.create({
  ask: { gap: space[2] },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
});
