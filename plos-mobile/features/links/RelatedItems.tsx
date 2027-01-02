import type { LinkType, RelatedItem } from "@/lib/validations/link";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { z } from "zod";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { ErrorState } from "~/components/ui/ErrorState";
import { ListRow } from "~/components/ui/ListRow";
import { Notice } from "~/components/ui/Notice";
import { Skeleton } from "~/components/ui/Skeleton";
import { useToast } from "~/components/ui/Toast";
import { kindIcon } from "~/features/search/icons";
import { openLink } from "~/features/shell/links";
import { useApi, useSyncStatus } from "~/lib/sync/provider";
import { isTempId } from "~/lib/sync/temp-ids";
import { space } from "~/lib/theme";

const SHOWN = 10;

/** `type` is a plain string, so a kind added later still shows and opens. */
const relatedSchema: z.ZodType<RelatedItem[]> = z.array(
  z.object({
    id: z.string().nullable(),
    type: z.string(),
    itemId: z.string(),
    title: z.string(),
    group: z.string(),
    href: z.string(),
    mark: z.string().nullable(),
    derived: z.boolean(),
  }),
);

/**
 * What belongs with a record (PRD FR-LNK-02, DESIGN §8.33), read only: linking and
 * unlinking are on the web. It loads apart from the record itself.
 */
export function RelatedItems({ type, id }: { type: LinkType; id: string }) {
  const api = useApi();
  const { online } = useSyncStatus();
  const toast = useToast();
  const [all, setAll] = useState(false);
  // An item the server doesn't have yet has no links.
  const local = isTempId(id);
  const query = useQuery({
    queryKey: ["links", type, id],
    queryFn: async ({ signal }) =>
      (
        await api.request(`/api/links?${new URLSearchParams({ type, id })}`, {
          schema: relatedSchema,
          signal,
        })
      ).data,
    enabled: !local,
    // Renames and deletes happen elsewhere; what was saved shows while it is checked.
    staleTime: 0,
  });
  const items = local ? [] : query.data;

  return (
    <View style={styles.block}>
      <AppText variant="subheading" strong accessibilityRole="header">
        Related
      </AppText>
      {items ? (
        items.length === 0 ? (
          <AppText variant="small" tone="inkMuted">
            Nothing yet.
          </AppText>
        ) : (
          <View>
            {(all ? items : items.slice(0, SHOWN)).map((item, index) => (
              <ListRow
                key={`${item.type}:${item.itemId}`}
                first={index === 0}
                icon={kindIcon(item.type)}
                title={item.title}
                secondary={[item.group, item.mark].filter(Boolean).join(" · ")}
                accessibilityHint="Opens this item"
                onPress={() => void openLink(item.href).catch(() => toast("Couldn't open it."))}
              />
            ))}
            {items.length > SHOWN ? (
              <Button
                label={all ? "Show fewer" : `Show all ${items.length}`}
                variant="ghost"
                onPress={() => setAll((now) => !now)}
              />
            ) : null}
          </View>
        )
      ) : !online || query.fetchStatus === "paused" ? (
        <Notice>Related items need a connection.</Notice>
      ) : query.isError ? (
        <ErrorState
          message="Couldn't load related items. Your data is safe."
          onRetry={() => void query.refetch()}
        />
      ) : (
        <Skeleton label="Loading related items" rows={1} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: space[2] },
});
