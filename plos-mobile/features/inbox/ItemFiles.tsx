import { FileImage, FileText } from "lucide-react-native";
import * as Linking from "expo-linking";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { ErrorState } from "~/components/ui/ErrorState";
import { ListRow } from "~/components/ui/ListRow";
import { Notice } from "~/components/ui/Notice";
import { Skeleton } from "~/components/ui/Skeleton";
import { ApiError } from "~/lib/api/client";
import { useApi, useSyncStatus } from "~/lib/sync/provider";
import { space } from "~/lib/theme";
import { sizeText } from "./files";
import { useInboxItem } from "./hooks";
import { fileUrlSchema, type Attachment } from "./schemas";
import type { InboxRow } from "./waiting";

/** An Inbox item's files, read with the item (DESIGN §17.7). */
export function ItemFiles({ item }: { item: InboxRow }) {
  const query = useInboxItem(item);
  if ((item.attachmentCount ?? 0) === 0) return null;
  return <Files files={query.data?.attachments} query={query} />;
}

/**
 * The files of an Inbox or Library item. Each opens through a fresh signed link,
 * valid for an hour, in the browser or the phone's viewer.
 */
export function Files({
  files,
  query,
}: {
  /** Undefined until the item has been read. */
  files: readonly Attachment[] | undefined;
  /** The request that reads the item. */
  query: {
    fetchStatus: "fetching" | "paused" | "idle";
    isError: boolean;
    refetch: () => unknown;
  };
}) {
  const api = useApi();
  const { online } = useSyncStatus();
  const [opening, setOpening] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  async function open(file: Attachment) {
    if (opening) return;
    setFailed(null);
    setOpening(file.id);
    try {
      const { data } = await api.request(`/api/attachments/${file.id}/url`, {
        schema: fileUrlSchema,
      });
      // The file is on the Storage host, not on PLOS, so it isn't an app screen.
      await Linking.openURL(data.url);
    } catch (error) {
      setFailed(error instanceof ApiError ? error.message : "Couldn't open that file.");
    } finally {
      setOpening(null);
    }
  }

  return (
    <View style={styles.block}>
      <AppText variant="small" strong accessibilityRole="header">
        Files
      </AppText>
      {failed ? <Notice tone="danger">{failed}</Notice> : null}
      {files && !online ? (
        <AppText variant="small" tone="inkMuted">
          Opening a file needs a connection.
        </AppText>
      ) : null}
      {files ? (
        <View>
          {files.map((file, index) => (
            <ListRow
              key={file.id}
              first={index === 0}
              icon={file.contentType === "application/pdf" ? FileText : FileImage}
              title={file.name}
              secondary={opening === file.id ? "Opening…" : sizeText(file.sizeBytes)}
              accessibilityHint="Opens the file in your browser or viewer"
              onPress={online ? () => void open(file) : undefined}
            />
          ))}
        </View>
      ) : !online || query.fetchStatus === "paused" ? (
        <Notice>The files need a connection.</Notice>
      ) : query.isError ? (
        <ErrorState
          message="Couldn't load the files. Nothing was lost."
          onRetry={() => void query.refetch()}
        />
      ) : (
        <Skeleton label="Loading the files" rows={1} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: space[2] },
});
