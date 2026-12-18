import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { space } from "~/lib/theme";
import { AppText } from "./AppText";

/**
 * Empty state (DESIGN §8.18), inside the region it belongs to: a sentence
 * saying what goes here, at most one sentence more, and one action.
 */
export function EmptyState({
  title,
  explanation,
  action,
}: {
  title: string;
  explanation?: string | undefined;
  action?: ReactNode;
}) {
  return (
    <View style={styles.empty}>
      <AppText variant="subheading" strong>
        {title}
      </AppText>
      {explanation ? (
        <AppText variant="small" tone="inkMuted">
          {explanation}
        </AppText>
      ) : null}
      {action}
    </View>
  );
}

const styles = StyleSheet.create({
  empty: { gap: space[2], paddingVertical: space[4] },
});
