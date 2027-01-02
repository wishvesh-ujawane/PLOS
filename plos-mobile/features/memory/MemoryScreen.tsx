import { QUOTED_IN_CHAT } from "@/lib/chat";
import { formatDay, todayIst } from "@/lib/dates";
import { router } from "expo-router";
import { Lock, MoreHorizontal, User } from "lucide-react-native";
import { useDeferredValue, useState } from "react";
import { Alert, StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { FilterChip } from "~/components/ui/Chip";
import { EmptyState } from "~/components/ui/EmptyState";
import { Field } from "~/components/ui/Field";
import { ChoiceField, SwitchField } from "~/components/ui/Fields";
import { IconButton } from "~/components/ui/IconButton";
import { ListRow } from "~/components/ui/ListRow";
import { MenuSheet, type MenuAction } from "~/components/ui/MenuSheet";
import { Notice } from "~/components/ui/Notice";
import { useToast } from "~/components/ui/Toast";
import { sourceLabel } from "~/features/approvals/schemas";
import { errorText, useMe, useOnline, useSettingsChanges } from "~/features/settings/hooks";
import { openLink } from "~/features/shell/links";
import { QueryRegion } from "~/features/shell/QueryRegion";
import { usePillarOptions } from "~/features/tasks/hooks";
import { size, space, useTheme } from "~/lib/theme";
import { useMemories, useMemoryChanges, type MemoryFilters } from "./hooks";
import { MemorySheet } from "./MemorySheet";
import { KIND_LABELS, STATUS_FILTERS, type Memory, type StatusFilter } from "./schemas";

const ANY = "ANY";

function confirm(title: string, message: string, action: string): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(
      title,
      message,
      [
        { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
        { text: action, style: "destructive", onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}

/**
 * Memory (PRD §7.17, DESIGN §14.13): what PLOS remembers, where each memory
 * came from, and Pin / Edit / Delete / "Never remember this". Online-only
 * (PRD FR-MOB-06): offline the last list shows and its actions say why they're off.
 */
export function MemoryScreen() {
  const { colors } = useTheme();
  const { online, hint } = useOnline();
  const [q, setQ] = useState("");
  const query = useDeferredValue(q.trim());
  const [status, setStatus] = useState<StatusFilter>("ALL");
  const [kind, setKind] = useState<Memory["kind"] | typeof ANY>(ANY);
  const [pillarId, setPillarId] = useState(ANY);
  const filters: MemoryFilters = {
    ...(query ? { q: query } : {}),
    ...(status !== "ALL" ? { status } : {}),
    ...(kind !== ANY ? { kind } : {}),
    ...(pillarId !== ANY ? { pillarId } : {}),
  };
  const list = useMemories(filters);
  const pillars = usePillarOptions();
  const { update, remove, decide } = useMemoryChanges();
  const toast = useToast();
  const [editing, setEditing] = useState<Memory | "new" | null>(null);
  const [menuFor, setMenuFor] = useState<Memory | null>(null);
  const [error, setError] = useState<string | null>(null);
  const today = todayIst();
  const pillarName = new Map((pillars.data ?? []).map((p) => [p.id, p.name]));

  const run = (promise: Promise<unknown>, done: string) => {
    setError(null);
    promise.then(
      () => toast(done),
      (e: unknown) => setError(errorText(e)),
    );
  };

  function actionsFor(m: Memory): MenuAction[] {
    const off = online ? undefined : "Needs a connection";
    const never = {
      label: "Never remember this",
      onPress: () =>
        run(decide.mutateAsync({ id: m.id, decision: "reject" }), "PLOS won't remember this"),
      disabledReason: off,
    };
    const actions: MenuAction[] = [];
    if (m.status === "PENDING")
      actions.push(
        {
          label: "Remember this",
          onPress: () => run(decide.mutateAsync({ id: m.id, decision: "approve" }), "Remembered"),
          disabledReason: off,
        },
        never,
      );
    if (m.status === "ACTIVE")
      actions.push(
        {
          label: m.pinned ? "Unpin" : "Pin",
          onPress: () =>
            run(
              update.mutateAsync({ id: m.id, input: { pinned: !m.pinned } }),
              m.pinned ? "Unpinned" : "Pinned",
            ),
          disabledReason: off,
        },
        { label: "Edit", onPress: () => setEditing(m), disabledReason: off },
        never,
      );
    if (m.source.link) {
      const link = m.source.link;
      actions.push({ label: "Open where it came from", onPress: () => void openLink(link) });
    }
    actions.push({
      label: m.status === "REJECTED" ? "Remove from this list" : "Delete",
      destructive: true,
      disabledReason: off,
      onPress: () =>
        void confirm(
          "Delete this memory?",
          `PLOS forgets it. It could learn it again from somewhere else; “Never remember this” stops that. ${QUOTED_IN_CHAT}`,
          "Delete",
        ).then((yes) => {
          if (yes) run(remove.mutateAsync(m.id), "Memory deleted");
        }),
    });
    return actions;
  }

  function secondary(m: Memory): string {
    const parts = [
      m.status === "PENDING"
        ? "Waiting for you"
        : m.status === "REJECTED"
          ? "Never remember"
          : null,
      m.pinned ? "Pinned" : null,
      KIND_LABELS[m.kind],
      m.pillarId ? pillarName.get(m.pillarId) : null,
      `From ${sourceLabel(m.source.type).toLowerCase()} · ${formatDay(todayIst(new Date(m.createdAt)), { today })}`,
    ];
    const line = parts.filter(Boolean).join(" · ");
    // First, because a row shows two lines at most and this is what the owner decides on.
    return m.replaces ? `Replaces: “${m.replaces.content}” · ${line}` : line;
  }

  const filtered = Boolean(query) || status !== "ALL" || kind !== ANY || pillarId !== ANY;
  return (
    <>
      <AppText tone="inkMuted">
        Review and manage what PLOS remembers about you. Health, money and family details wait for
        your approval before they&apos;re used.
      </AppText>
      <Button
        label="Add a memory"
        disabled={!online}
        accessibilityHint={hint}
        onPress={() => setEditing("new")}
      />
      <JournalLearning />
      <Field label="Search memories" value={q} autoCorrect={false} onChangeText={setQ} />
      <View style={styles.chips} accessibilityLabel="Filter by status">
        {STATUS_FILTERS.map((f) => (
          <FilterChip
            key={f.value}
            label={f.label}
            selected={status === f.value}
            onPress={() => setStatus(f.value)}
          />
        ))}
      </View>
      <ChoiceField
        label="Kind"
        value={kind}
        choices={[
          { value: ANY, label: "Any kind" },
          ...(Object.keys(KIND_LABELS) as Memory["kind"][]).map((k) => ({
            value: k,
            label: KIND_LABELS[k],
          })),
        ]}
        onChange={setKind}
      />
      <ChoiceField
        label="Pillar"
        value={pillarId}
        choices={[
          { value: ANY, label: "Any pillar" },
          ...(pillars.data ?? []).map((p) => ({ value: p.id, label: p.name })),
        ]}
        onChange={setPillarId}
      />
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Card>
        <QueryRegion
          query={list}
          what="your memories"
          isEmpty={(data) => data.pages.every((p) => p.items.length === 0)}
          empty={
            <EmptyState
              title={filtered ? "No memories match." : "Nothing remembered yet."}
              explanation="PLOS learns from your chats and reviews, or add something yourself."
            />
          }
        >
          {(data) => (
            <View accessibilityLabel="Memories">
              {data.pages
                .flatMap((p) => p.items)
                .map((m, index) => (
                  <ListRow
                    key={m.id}
                    first={index === 0}
                    title={m.content}
                    secondary={secondary(m)}
                    trailing={
                      <IconButton
                        icon={MoreHorizontal}
                        label={`More for '${m.content.slice(0, 60)}'`}
                        onPress={() => setMenuFor(m)}
                      />
                    }
                  />
                ))}
            </View>
          )}
        </QueryRegion>
        {list.hasNextPage ? (
          <Button
            label="Load more"
            variant="secondary"
            loading={list.isFetchingNextPage}
            disabled={!online}
            accessibilityHint={hint}
            onPress={() => void list.fetchNextPage()}
          />
        ) : null}
      </Card>
      <Card>
        <View style={styles.control}>
          <Lock size={size.icon} color={colors.accent} />
          <AppText strong tone="accent">
            You&apos;re in control
          </AppText>
        </View>
        <AppText tone="inkMuted">
          Health, money and family details wait for your approval before PLOS uses them.
        </AppText>
        <ListRow
          first
          icon={User}
          title="About me"
          secondary="Review your profile and notes."
          onPress={() => router.push("/profile")}
        />
      </Card>
      <MenuSheet
        open={menuFor !== null}
        title={menuFor ? menuFor.content.slice(0, 80) : ""}
        actions={menuFor ? actionsFor(menuFor) : []}
        onClose={() => setMenuFor(null)}
      />
      {editing !== null ? (
        <MemorySheet
          key={editing === "new" ? "new" : editing.id}
          memory={
            editing === "new"
              ? null
              : (list.data?.pages.flatMap((p) => p.items).find((m) => m.id === editing.id) ??
                editing)
          }
          pillars={pillars.data ?? []}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </>
  );
}

/** "Let AI learn from journal" (FR-AIM-02, API §7.2 `aiLearnFromJournal`). Off by default. */
function JournalLearning() {
  const me = useMe();
  const { online } = useOnline();
  const changes = useSettingsChanges();
  return (
    <Card>
      <SwitchField
        label="Let AI learn from journal"
        description="When on, saved journal entries are read to learn about you. Off by default."
        value={me.data?.user.aiLearnFromJournal ?? false}
        disabled={!online || !me.data || changes.me.isPending}
        onChange={(on) => changes.me.mutate({ aiLearnFromJournal: on })}
      />
      {changes.me.isError ? <Notice tone="danger">Couldn&apos;t save. Try again.</Notice> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  control: { flexDirection: "row", alignItems: "center", gap: space[2] },
});
