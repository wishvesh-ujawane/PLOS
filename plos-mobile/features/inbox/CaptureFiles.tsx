import { CircleCheck, FileText, X } from "lucide-react-native";
import { Image, StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { IconButton } from "~/components/ui/IconButton";
import { ListRow } from "~/components/ui/ListRow";
import { Notice } from "~/components/ui/Notice";
import { radius, size, space, useTheme } from "~/lib/theme";
import { sizeText, type RefusedFile } from "./files";
import type { FileRow } from "./use-file-capture";

/** The files in the Capture sheet (DESIGN §17.7): what's chosen, and how each upload went. */
export function CaptureFiles({
  rows,
  refused,
  saved,
  online,
  uploading,
  onRemove,
  onRetry,
}: {
  rows: readonly FileRow[];
  refused: readonly RefusedFile[];
  /** The item is saved: files can't be taken out, only tried again. */
  saved: boolean;
  online: boolean;
  uploading: boolean;
  onRemove: (row: FileRow) => void;
  onRetry: (row: FileRow) => void;
}) {
  if (rows.length === 0 && refused.length === 0) return null;
  return (
    <View style={styles.block}>
      {rows.length > 0 ? (
        <View>
          <AppText variant="small" strong accessibilityRole="header">
            Files
          </AppText>
          {rows.map((row, index) => (
            <View key={row.uri}>
              <ListRow
                first={index === 0}
                title={row.name}
                secondary={`${sizeText(row.size)}${statusText(row, saved)}`}
                leading={<Preview row={row} />}
                trailing={
                  saved ? undefined : (
                    <IconButton
                      icon={X}
                      label={`Remove ${row.name}`}
                      onPress={() => onRemove(row)}
                    />
                  )
                }
              />
              {row.status === "failed" ? (
                <View style={styles.failed}>
                  <AppText variant="small" tone="danger">
                    {row.reason}
                  </AppText>
                  <Button
                    label="Try again"
                    variant="secondary"
                    accessibilityLabel={`Try again to upload ${row.name}`}
                    accessibilityHint={online ? undefined : "Needs a connection"}
                    disabled={!online || uploading}
                    onPress={() => onRetry(row)}
                  />
                </View>
              ) : null}
            </View>
          ))}
        </View>
      ) : null}
      {refused.map((file, index) => (
        <Notice key={`${index}-${file.uri}`} tone="attention">
          {`${file.name}: ${file.reason}`}
        </Notice>
      ))}
    </View>
  );
}

function statusText(row: FileRow, saved: boolean): string {
  switch (row.status) {
    case "ready":
      return saved ? " · Waiting" : "";
    case "uploading":
      return " · Uploading…";
    case "saved":
      return " · Saved";
    case "failed":
      return " · Not uploaded";
    default: {
      const exhaustive: never = row.status;
      return exhaustive;
    }
  }
}

/** A picture's preview, or an icon. The name beside it says what it is. */
function Preview({ row }: { row: FileRow }) {
  const { colors } = useTheme();
  // The copy of an uploaded file is deleted, so it has no preview any more.
  const saved = row.status === "saved";
  const Icon = saved ? CircleCheck : FileText;
  return (
    <View
      style={[styles.preview, { backgroundColor: colors.surfaceSunken }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {!saved && row.type !== "application/pdf" ? (
        <Image source={{ uri: row.uri }} style={styles.picture} resizeMethod="resize" />
      ) : (
        <Icon size={size.iconLg} color={saved ? colors.accent : colors.inkMuted} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: space[2] },
  preview: {
    width: size.rowH,
    height: size.rowH,
    borderRadius: radius.sm,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  picture: { width: size.rowH, height: size.rowH },
  failed: { gap: space[2], paddingBottom: space[3] },
});
