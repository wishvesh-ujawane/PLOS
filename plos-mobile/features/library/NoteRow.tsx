import { formatDay, todayIst } from "@/lib/dates";
import { siteName } from "@/lib/links";
import { plainPreview } from "@/lib/note-format";
import { NOTE_KIND_LABELS, reviewDue } from "@/lib/notes";
import { Clock } from "lucide-react-native";
import { StyleSheet, View } from "react-native";
import { StatusChip } from "~/components/ui/Chip";
import { ListRow } from "~/components/ui/ListRow";
import { fileCountText } from "~/features/inbox/files";
import { size, space, useTheme } from "~/lib/theme";
import { fileCountOf } from "./schemas";
import type { ShownNote } from "./waiting";

/** One item in the Library list (DESIGN §14.9a). */
export function NoteRow({
  note,
  today,
  first,
  selected,
  onPress,
}: {
  note: ShownNote;
  today: string;
  first: boolean;
  selected: boolean | undefined;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const files = fileCountOf(note);
  const meta = [
    NOTE_KIND_LABELS[note.kind],
    note.kind === "RESOURCE" && note.url ? siteName(note.url) : null,
    files > 0 ? fileCountText(files) : null,
    `Changed ${formatDay(todayIst(new Date(note.updatedAt)), { today })}`,
  ]
    .filter(Boolean)
    .join(" · ");
  const preview = plainPreview(note.body.slice(0, 200)).trim().split("\n")[0] || undefined;
  const due = reviewDue(note.reviewOn, today);
  return (
    <ListRow
      first={first}
      title={note.title}
      secondary={meta}
      detail={preview}
      selected={selected}
      accessibilityLabel={[
        note.title,
        meta,
        due ? "Review due" : null,
        note.waiting ? "Waiting to sync" : null,
        preview,
      ]
        .filter(Boolean)
        .join(", ")}
      trailing={
        due || note.waiting ? (
          <View style={styles.trailing}>
            {due ? <StatusChip label="Review due" tone="attention" /> : null}
            {note.waiting ? <Clock size={size.icon} color={colors.inkMuted} /> : null}
          </View>
        ) : undefined
      }
      onPress={onPress}
    />
  );
}

const styles = StyleSheet.create({
  trailing: { flexDirection: "row", alignItems: "center", gap: space[1] },
});
