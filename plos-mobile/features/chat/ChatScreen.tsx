import { formatTime } from "@/lib/dates";
import { DEFAULT_PERSONA, PERSONA_OPTIONS, TOOL_LABELS, type PersonaId } from "@/lib/chat";
import { MessageSquarePlus, Send, Square } from "lucide-react-native";
import { useMemo, useState } from "react";
import { Alert, FlatList, Pressable, StyleSheet, TextInput, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { StatusChip } from "~/components/ui/Chip";
import { EmptyState } from "~/components/ui/EmptyState";
import { IconButton } from "~/components/ui/IconButton";
import { ListRow } from "~/components/ui/ListRow";
import { MenuSheet } from "~/components/ui/MenuSheet";
import { Notice } from "~/components/ui/Notice";
import { Sheet } from "~/components/ui/Sheet";
import { useToast } from "~/components/ui/Toast";
import { openLink } from "~/features/shell/links";
import { ApiError } from "~/lib/api/client";
import { useSyncStatus } from "~/lib/sync/provider";
import { radius, size, space, text, useTheme } from "~/lib/theme";
import { useLiveReply, useMessages, useSessionChanges, useSessions } from "./hooks";
import { personaLabel, type ActionChip, type ChatMessage, type ChatSession } from "./schemas";

const MAX_LENGTH = 4000;
type Row =
  | { kind: "message"; message: ChatMessage }
  | { kind: "live-user"; text: string }
  | {
      kind: "live-assistant";
      text: string;
      tool: string | null;
      streaming: boolean;
      actions: ActionChip[];
    };

/** Chat (PRD §7.15, DESIGN §8.21): online-only; the saved history still shows offline. */
export function ChatScreen() {
  const { colors } = useTheme();
  const { online } = useSyncStatus();
  const sessions = useSessions();
  const changes = useSessionChanges();
  const toast = useToast();
  const [chosen, setChosen] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [starting, setStarting] = useState(false);
  const [menuFor, setMenuFor] = useState<ChatSession | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const list = (sessions.data ?? []).filter((s) => !s.archived);
  const current = list.find((s) => s.id === chosen) ?? list[0] ?? null;
  const messages = useMessages(current?.id ?? null);
  const reply = useLiveReply(current?.id ?? null);
  const { live } = reply;

  const history = useMemo(
    () => (messages.data?.pages ?? []).flatMap((p) => p.items),
    [messages.data],
  );
  const rows = useMemo<Row[]>(() => {
    const known = new Set(history.map((m) => m.id));
    const extra: Row[] = [];
    if (live.assistantMessageId === null || !known.has(live.assistantMessageId)) {
      if (live.streaming || live.text) {
        extra.push({
          kind: "live-assistant",
          text: live.text,
          tool: live.tool,
          streaming: live.streaming,
          actions: live.actions,
        });
      }
    }
    if (live.userText && (live.userMessageId === null || !known.has(live.userMessageId))) {
      extra.push({ kind: "live-user", text: live.userText });
    }
    // Newest first, for the inverted list.
    return [...extra, ...history.map((message) => ({ kind: "message" as const, message }))];
  }, [history, live]);

  async function send() {
    const content = draft.trim();
    if (!content || !current) return;
    setError(null);
    setDraft("");
    // Not saved (offline, refused, stopped too early): the text comes back, before anything typed since.
    if (!(await reply.send(content)))
      setDraft((typed) => (typed.trim() ? `${content}\n${typed}` : content).slice(0, MAX_LENGTH));
  }

  function startChat(persona: PersonaId) {
    changes.create.mutate(persona, {
      onSuccess: (s) => {
        setChosen(s.id);
        setStarting(false);
        reply.clear();
      },
      onError: (err) =>
        setError(err instanceof ApiError ? err.message : "Couldn't start a chat. Try again."),
    });
  }

  const sendError = live.error && !live.assistantMessageId ? live.error.message : null;
  return (
    <View style={styles.fill}>
      <View style={[styles.top, { borderBottomColor: colors.line }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityHint="Choose a chat"
          style={styles.grow}
          onPress={() => setPicking(true)}
        >
          <AppText strong numberOfLines={1}>
            {current?.title ?? "No chat yet"}
          </AppText>
          <AppText variant="small" tone="inkMuted">
            {current ? `${personaLabel(current)} · all chats` : "Start one to ask PLOS anything"}
          </AppText>
        </Pressable>
        <IconButton
          icon={MessageSquarePlus}
          label="New chat"
          disabled={!online}
          onPress={() => setStarting(true)}
        />
      </View>
      {!online ? (
        <Notice>Chat needs a connection. Your saved conversations are below.</Notice>
      ) : null}
      {error || sendError ? <Notice tone="danger">{error ?? sendError ?? ""}</Notice> : null}
      {current ? (
        <FlatList
          inverted
          data={rows}
          keyExtractor={(row, index) =>
            row.kind === "message" ? row.message.id : `${row.kind}-${index}`
          }
          contentContainerStyle={styles.list}
          onEndReached={() => {
            if (messages.hasNextPage && !messages.isFetchingNextPage && online)
              void messages.fetchNextPage();
          }}
          renderItem={({ item }) => (
            <Bubble
              row={item}
              onRetry={(id) => void reply.retry(id)}
              onUndo={(chip) =>
                changes.undo.mutate(chip.id, {
                  onSuccess: () => toast(`Undone: ${chip.title}`),
                  onError: (err) =>
                    setError(err instanceof ApiError ? err.message : "Couldn't undo it."),
                })
              }
              online={online}
            />
          )}
        />
      ) : (
        <View style={styles.empty}>
          <EmptyState
            title="No chats yet."
            explanation="Ask about your week, your money or what to do next."
          />
        </View>
      )}
      <View style={[styles.composer, { borderTopColor: colors.line, backgroundColor: colors.bg }]}>
        <TextInput
          accessibilityLabel="Message"
          multiline
          value={draft}
          maxLength={MAX_LENGTH}
          editable={online && current !== null}
          placeholder={online ? "Ask PLOS…" : "Chat needs a connection"}
          placeholderTextColor={colors.inkMuted}
          selectionColor={colors.accent}
          style={[
            styles.input,
            {
              color: colors.ink,
              backgroundColor: colors.surfaceSunken,
              borderColor: colors.lineStrong,
            },
          ]}
          onChangeText={setDraft}
        />
        {live.streaming ? (
          <IconButton icon={Square} label="Stop" onPress={reply.stop} />
        ) : (
          <IconButton
            icon={Send}
            label="Send"
            disabled={!online || !draft.trim() || !current}
            onPress={() => void send()}
          />
        )}
      </View>
      <Sheet open={picking} title="Chats" onClose={() => setPicking(false)}>
        {[...list]
          .sort((a, b) => Number(b.pinned) - Number(a.pinned))
          .map((s, index) => (
            <ListRow
              key={s.id}
              first={index === 0}
              title={`${s.pinned ? "📌 " : ""}${s.title}`}
              secondary={personaLabel(s)}
              onPress={() => {
                setChosen(s.id);
                reply.clear();
                setPicking(false);
              }}
              trailing={
                <Button
                  label="More"
                  accessibilityLabel={`More for '${s.title}'`}
                  variant="ghost"
                  disabled={!online}
                  onPress={() => setMenuFor(s)}
                />
              }
            />
          ))}
      </Sheet>
      <Sheet
        open={starting}
        title="New chat"
        onClose={() => setStarting(false)}
        footer={
          <Button
            label={`Start with ${personaLabel({ persona: DEFAULT_PERSONA })}`}
            fill
            disabled={!online}
            accessibilityHint={online ? undefined : "Needs a connection"}
            loading={changes.create.isPending}
            onPress={() => startChat(DEFAULT_PERSONA)}
          />
        }
      >
        {PERSONA_OPTIONS.map((p, index) => (
          <ListRow
            key={p.id}
            first={index === 0}
            title={p.label}
            secondary={p.description}
            onPress={() => startChat(p.id)}
          />
        ))}
      </Sheet>
      <MenuSheet
        open={menuFor !== null}
        title={menuFor?.title ?? ""}
        onClose={() => setMenuFor(null)}
        actions={
          menuFor
            ? [
                {
                  label: menuFor.pinned ? "Unpin" : "Pin",
                  onPress: () =>
                    changes.update.mutate({ id: menuFor.id, input: { pinned: !menuFor.pinned } }),
                },
                {
                  label: "Archive",
                  onPress: () =>
                    changes.update.mutate({ id: menuFor.id, input: { archived: true } }),
                },
                {
                  label: "Delete",
                  destructive: true,
                  onPress: () =>
                    Alert.alert(
                      `Delete '${menuFor.title}'?`,
                      "The conversation is deleted. This can't be undone.",
                      [
                        { text: "Cancel", style: "cancel" },
                        {
                          text: "Delete",
                          style: "destructive",
                          onPress: () => changes.remove.mutate(menuFor.id),
                        },
                      ],
                    ),
                },
              ]
            : []
        }
      />
    </View>
  );
}

function Bubble({
  row,
  online,
  onRetry,
  onUndo,
}: {
  row: Row;
  online: boolean;
  onRetry: (assistantMessageId: string) => void;
  onUndo: (chip: ActionChip) => void;
}) {
  const { colors } = useTheme();
  const mine = row.kind === "live-user" || (row.kind === "message" && row.message.role === "USER");
  const content = row.kind === "message" ? row.message.content : row.text;
  const failed = row.kind === "message" && row.message.errorCode !== null;
  const chips =
    row.kind === "message" ? row.message.actions : row.kind === "live-assistant" ? row.actions : [];
  return (
    <View style={[styles.bubbleRow, mine ? styles.mine : styles.theirs]}>
      <View
        style={[
          styles.bubble,
          { backgroundColor: mine ? colors.accentSoft : colors.surface, borderColor: colors.line },
        ]}
      >
        {row.kind === "live-assistant" && row.tool ? (
          <AppText variant="small" tone="inkMuted">
            {TOOL_LABELS[row.tool] ?? "Working…"}
          </AppText>
        ) : null}
        {/* Replies are plain text, never rendered as markup (AGENTS §11). */}
        {content ? <AppText selectable>{content}</AppText> : null}
        {row.kind === "live-assistant" && row.streaming && !content ? (
          <AppText tone="inkMuted">Thinking…</AppText>
        ) : null}
        {failed ? (
          <View style={styles.failed}>
            <AppText variant="small" tone="danger">
              This reply couldn&apos;t be finished.
            </AppText>
            <Button
              label="Retry"
              accessibilityLabel="Retry this reply"
              variant="ghost"
              disabled={!online}
              onPress={() => row.kind === "message" && onRetry(row.message.id)}
            />
          </View>
        ) : null}
        {chips.map((chip) => (
          <View key={chip.id} style={styles.chip}>
            <Pressable
              accessibilityRole="link"
              onPress={() => void openLink(chip.link)}
              style={styles.grow}
            >
              <AppText variant="small" strong tone="accent">
                {chip.title}
              </AppText>
            </Pressable>
            <StatusChip
              label={
                chip.status === "PENDING"
                  ? "Waiting for approval"
                  : chip.status.charAt(0) + chip.status.slice(1).toLowerCase()
              }
            />
            {chip.status === "APPLIED" &&
            chip.undoUntil &&
            new Date(chip.undoUntil) > new Date() ? (
              <Button
                label="Undo"
                accessibilityLabel={`Undo: ${chip.title}`}
                variant="ghost"
                disabled={!online}
                onPress={() => onUndo(chip)}
              />
            ) : null}
          </View>
        ))}
        {row.kind === "message" ? (
          <AppText variant="small" tone="inkMuted">
            {formatTime(new Date(row.message.createdAt))}
          </AppText>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  grow: { flex: 1 },
  top: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    paddingHorizontal: space[4],
    paddingVertical: space[2],
    borderBottomWidth: size.border,
  },
  list: { padding: space[4], gap: space[3] },
  empty: { flex: 1, padding: space[4] },
  composer: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: space[2],
    padding: space[3],
    borderTopWidth: size.border,
  },
  input: {
    flex: 1,
    minHeight: size.controlH,
    maxHeight: size.controlH * 4,
    borderWidth: size.border,
    borderRadius: radius.md,
    paddingHorizontal: space[3],
    paddingVertical: space[2],
    fontSize: text.body.fontSize,
  },
  bubbleRow: { flexDirection: "row" },
  mine: { justifyContent: "flex-end" },
  theirs: { justifyContent: "flex-start" },
  bubble: {
    maxWidth: "85%",
    borderRadius: radius.lg,
    borderWidth: size.border,
    padding: space[3],
    gap: space[2],
  },
  failed: { gap: space[1] },
  chip: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: space[2] },
});
