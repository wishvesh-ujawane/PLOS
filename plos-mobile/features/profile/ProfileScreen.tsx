import { formatDay, todayIst } from "@/lib/dates";
import { MoreHorizontal } from "lucide-react-native";
import { useState } from "react";
import { Alert, StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { IconButton } from "~/components/ui/IconButton";
import { ListRow } from "~/components/ui/ListRow";
import { MenuSheet } from "~/components/ui/MenuSheet";
import { Notice } from "~/components/ui/Notice";
import { useToast } from "~/components/ui/Toast";
import { errorText, useOnline } from "~/features/settings/hooks";
import { QueryRegion } from "~/features/shell/QueryRegion";
import { usePillarOptions } from "~/features/tasks/hooks";
import { space } from "~/lib/theme";
import { useProfile, useProfileChanges } from "./hooks";
import { LifeEventSheet } from "./LifeEventSheet";
import { LIFE_EVENT_LABELS, type LifeEvent } from "./schemas";
import { SectionCard } from "./SectionCard";

function confirmDelete(title: string): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(
      `Delete '${title}'?`,
      "It's removed from your profile. This can't be undone.",
      [
        { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
        { text: "Delete", style: "destructive", onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}

/**
 * About me (PRD §7.21, DESIGN §14.2b): what PLOS knows, by section, and the
 * life events. Online-only (PRD FR-MOB-06); the last copy shows offline.
 */
export function ProfileScreen() {
  const profile = useProfile();
  const pillars = usePillarOptions();
  const { online, hint } = useOnline();
  const { refresh, removeEvent, reload } = useProfileChanges();
  const toast = useToast();
  const [editing, setEditing] = useState<LifeEvent | "new" | null>(null);
  const [menuFor, setMenuFor] = useState<LifeEvent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const today = todayIst();

  function refreshProfile() {
    setError(null);
    refresh.mutate(undefined, {
      onSuccess: (r) => {
        if (r.aiStatus === "OK") {
          toast("PLOS is updating your summaries. They'll appear in a minute.");
          // The rewrite runs after the response; look again shortly.
          for (const ms of [8_000, 30_000]) setTimeout(() => void reload(), ms);
        } else toast("Facts are up to date. AI is paused, so the summaries stay as they are.");
      },
      onError: (e) => setError(errorText(e)),
    });
  }

  return (
    <>
      <AppText tone="inkMuted">
        What PLOS knows about you. Your notes always win; change them as your life changes.
      </AppText>
      <View style={styles.actions}>
        <Button
          label="Refresh profile"
          variant="secondary"
          disabled={!online}
          accessibilityHint={hint}
          loading={refresh.isPending}
          onPress={refreshProfile}
        />
        <Button
          label="Add life event"
          disabled={!online}
          accessibilityHint={hint}
          onPress={() => setEditing("new")}
        />
      </View>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <QueryRegion query={profile} what="your profile" isEmpty={() => false} empty={null}>
        {(data) => (
          <>
            {data.aiStatus === "FALLBACK" ? (
              <Notice>
                AI is paused. Your facts are up to date; the summaries update when it&apos;s back.
              </Notice>
            ) : null}
            <Card>
              <AppText variant="heading" strong accessibilityRole="header">
                Life events
              </AppText>
              {data.lifeEvents.length === 0 ? (
                <AppText tone="inkMuted">
                  Add big changes, like a new child, a new home or a new job, so PLOS plans around
                  them.
                </AppText>
              ) : (
                data.lifeEvents.map((e, index) => (
                  <ListRow
                    key={e.id}
                    first={index === 0}
                    title={e.title}
                    secondary={[LIFE_EVENT_LABELS[e.kind], formatDay(e.date, { today }), e.notes]
                      .filter(Boolean)
                      .join(" · ")}
                    trailing={
                      <IconButton
                        icon={MoreHorizontal}
                        label={`More for '${e.title}'`}
                        onPress={() => setMenuFor(e)}
                      />
                    }
                  />
                ))
              )}
            </Card>
            {data.sections.map((s) => (
              <SectionCard key={s.id} section={s} />
            ))}
          </>
        )}
      </QueryRegion>
      <MenuSheet
        open={menuFor !== null}
        title={menuFor?.title ?? ""}
        actions={
          menuFor
            ? [
                {
                  label: "Edit",
                  onPress: () => setEditing(menuFor),
                  disabledReason: online ? undefined : "Needs a connection",
                },
                {
                  label: "Delete",
                  destructive: true,
                  disabledReason: online ? undefined : "Needs a connection",
                  onPress: () => {
                    const e = menuFor;
                    void confirmDelete(e.title).then((yes) => {
                      if (!yes) return;
                      setError(null);
                      removeEvent.mutate(e.id, {
                        onSuccess: () => toast("Deleted"),
                        onError: (err) => setError(errorText(err)),
                      });
                    });
                  },
                },
              ]
            : []
        }
        onClose={() => setMenuFor(null)}
      />
      {editing !== null ? (
        <LifeEventSheet
          key={editing === "new" ? "new" : editing.id}
          event={
            editing === "new"
              ? null
              : (profile.data?.lifeEvents.find((e) => e.id === editing.id) ?? editing)
          }
          pillars={pillars.data ?? []}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
});
