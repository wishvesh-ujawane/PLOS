import { formatRelativeDay, todayIst } from "@/lib/dates";
import { StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { ErrorState } from "~/components/ui/ErrorState";
import type { MenuAction } from "~/components/ui/MenuSheet";
import { Notice } from "~/components/ui/Notice";
import { Sheet } from "~/components/ui/Sheet";
import { Skeleton } from "~/components/ui/Skeleton";
import { space } from "~/lib/theme";
import type { Linked } from "./linked";
import { ItemFiles } from "./ItemFiles";
import type { InboxRow } from "./waiting";

/**
 * A short item opened from its row or a link: its text, its files and what its row's
 * menu offers. (A long one opens in `NoteSheet`.)
 */
export function ItemSheet({
  item,
  actions,
  error,
  onClose,
}: {
  item: InboxRow | null;
  actions: MenuAction[];
  /** Why an action taken here didn't work. */
  error: string | null;
  onClose: () => void;
}) {
  const reason = actions.find((action) => action.disabledReason)?.disabledReason;
  return (
    <Sheet
      open={item !== null}
      title={
        item
          ? `Captured ${formatRelativeDay(todayIst(new Date(item.createdAt)), todayIst()).toLowerCase()}`
          : ""
      }
      onClose={onClose}
      footer={
        <>
          {error ? <Notice tone="danger">{error}</Notice> : null}
          {reason ? (
            <AppText variant="small" tone="inkMuted">
              {reason}
            </AppText>
          ) : null}
          <View style={styles.actions}>
            {actions.map((action) => (
              <Button
                key={action.label}
                label={action.label === "Delete" ? "Delete item" : action.label}
                variant={action.destructive ? "destructive-ghost" : "secondary"}
                disabled={Boolean(action.disabledReason)}
                onPress={action.onPress}
              />
            ))}
          </View>
        </>
      }
    >
      <AppText selectable>{item?.content}</AppText>
      {item ? <ItemFiles key={item.id} item={item} /> : null}
    </Sheet>
  );
}

/** Says why the item a link asked for isn't open yet (DESIGN §10.3). */
export function LinkedStatus({
  status,
  onRetry,
}: {
  status: Exclude<Linked["status"], "ready">;
  onRetry: () => void;
}) {
  switch (status) {
    case "loading":
      return <Skeleton label="Opening the item" rows={1} />;
    case "offline":
      return <Notice>That item needs a connection to open.</Notice>;
    case "gone":
      return <Notice>This item doesn&apos;t exist or was deleted.</Notice>;
    case "failed":
      return <ErrorState message="Couldn't open that item. Nothing was lost." onRetry={onRetry} />;
    default: {
      const exhaustive: never = status;
      return exhaustive;
    }
  }
}

const styles = StyleSheet.create({
  actions: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
});
