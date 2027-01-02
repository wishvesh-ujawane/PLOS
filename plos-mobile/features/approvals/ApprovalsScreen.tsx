import { proposalFacts } from "@/features/approvals/proposal-facts";
import { todayIst } from "@/lib/dates";
import { useLocalSearchParams } from "expo-router";
import { useRef, useState, type ComponentRef } from "react";
import { StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { StatusChip } from "~/components/ui/Chip";
import { EmptyState } from "~/components/ui/EmptyState";
import { Field } from "~/components/ui/Field";
import { focusForReader } from "~/components/ui/focus";
import { ListRow } from "~/components/ui/ListRow";
import { Notice } from "~/components/ui/Notice";
import { Sheet } from "~/components/ui/Sheet";
import { QueryRegion } from "~/features/shell/QueryRegion";
import { openLink } from "~/features/shell/links";
import type { ScrollHandle } from "~/features/shell/RefreshScroll";
import { SplitDetail, SplitView, useTwoPanes } from "~/features/shell/SplitView";
import { closeIfAllowed } from "~/features/tasks/TaskSheets";
import { useSyncStatus } from "~/lib/sync/provider";
import { size, space, useTheme } from "~/lib/theme";
import { useApprovals } from "./hooks";
import { eyebrowFor, expiry, nextAfter, sourceLabel, type Approval } from "./schemas";
import { useDecisions } from "./use-decisions";

/**
 * Approvals (PRD §7.16, DESIGN §8.22): what the AI proposed, why and from where, with
 * Approve, Edit and Reject. Decisions work offline. On a tablet the proposals are a
 * list with the open one beside it, and the next one opens after each decision.
 * `?item=<id>` opens the screen at one proposal (the Board links to it).
 */
export function ApprovalsScreen() {
  const { query, items } = useApprovals();
  const { online } = useSyncStatus();
  const wide = useTwoPanes();
  const { item } = useLocalSearchParams<{ item?: string }>();
  const [openId, setOpenId] = useState<string | null>(item ?? null);
  const { hidden, error, approve, reject } = useDecisions(openId);
  const [editing, setEditing] = useState<Approval | null>(null);
  const scroll = useRef<ScrollHandle>(null);

  const shown = items.filter((a) => !hidden.has(a.id));
  const openAt = shown.findIndex((a) => a.id === openId);
  const open = shown[openAt];

  /** Beside the list, the next proposal takes a decided one's place. */
  const goOn = (a: Approval) =>
    setOpenId((current) => (current === a.id ? nextAfter(shown, a.id) : current));

  async function decideApprove(a: Approval, edited?: Record<string, unknown>) {
    const done = await approve(a, edited);
    if (done) goOn(a);
    return done;
  }

  const card = (a: Approval) => (
    <ProposalCard
      key={a.id}
      approval={a}
      onReveal={!wide && a.id === item ? (top) => scroll.current?.scrollTo({ y: top }) : undefined}
      onApprove={() => void decideApprove(a)}
      onEdit={() => setEditing(a)}
      onReject={() => {
        if (reject(a)) goOn(a);
      }}
    />
  );

  const list = (
    <>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <QueryRegion
        query={{ ...query, data: query.data ? shown : undefined }}
        what="your approvals"
        isEmpty={(all) => all.length === 0}
        empty={
          <Card>
            <EmptyState
              title="Nothing to approve."
              explanation="When PLOS suggests a task, goal or memory, it waits here for you."
            />
          </Card>
        }
      >
        {(all) =>
          wide ? (
            <Card>
              <View>
                {all.map((a, index) => (
                  <ListRow
                    key={a.id}
                    first={index === 0}
                    title={a.title}
                    secondary={`${eyebrowFor(a)} · ${expiry(a.expiresAt).label}`}
                    selected={a.id === openId}
                    accessibilityHint="Opens it beside the list"
                    onPress={() => setOpenId(a.id)}
                  />
                ))}
              </View>
            </Card>
          ) : (
            <View style={styles.list}>{all.map(card)}</View>
          )
        }
      </QueryRegion>
      {query.hasNextPage ? (
        <Button
          label="Load more"
          variant="secondary"
          disabled={!online}
          accessibilityHint={online ? undefined : "Needs a connection"}
          loading={query.isFetchingNextPage}
          onPress={() => void query.fetchNextPage()}
        />
      ) : null}
    </>
  );

  return (
    <>
      <SplitView list={list} scrollRef={scroll}>
        {wide ? (
          <SplitDetail
            // Until the list is there, there is nothing to say about the proposal.
            itemId={query.data ? openId : null}
            title={open ? `Proposal ${openAt + 1} of ${shown.length}` : "Proposal"}
            nothing={{
              title: "No proposal selected.",
              explanation: "Pick one to read it in full and decide.",
            }}
            onClose={() => setOpenId(null)}
          >
            {open ? (
              card(open)
            ) : (
              <EmptyState
                title="This proposal isn't waiting any more."
                explanation="It was decided or it expired. Pick another one from the list."
              />
            )}
          </SplitDetail>
        ) : null}
      </SplitView>
      <EditSheet
        approval={editing}
        onClose={() => setEditing(null)}
        onApprove={async (a, title) => {
          if (await decideApprove(a, { ...a.proposal, title }))
            setEditing((now) => (now?.id === a.id ? null : now));
        }}
      />
    </>
  );
}

/** One proposal in full (DESIGN §8.22). */
function ProposalCard({
  approval: a,
  onReveal,
  onApprove,
  onEdit,
  onReject,
}: {
  approval: Approval;
  /** Set when the screen was opened at this proposal: scrolls the list to it, once. */
  onReveal?: ((top: number) => void) | undefined;
  onApprove: () => void;
  onEdit: () => void;
  onReject: () => void;
}) {
  const { colors } = useTheme();
  const revealed = useRef(false);
  const heading = useRef<ComponentRef<typeof View>>(null);
  const ex = expiry(a.expiresAt);
  const facts = proposalFacts(a, todayIst());
  return (
    <Card
      style={onReveal ? { borderColor: colors.accent, borderWidth: size.focusRing } : undefined}
      onLayout={(e) => {
        if (!onReveal || revealed.current) return;
        revealed.current = true;
        onReveal(e.nativeEvent.layout.y);
        focusForReader(heading.current);
      }}
    >
      <View ref={heading} accessible style={styles.heading}>
        <AppText variant="eyebrow" strong tone="accent">
          {eyebrowFor(a).toUpperCase()}
        </AppText>
        <AppText variant="subheading" strong>
          {a.title}
        </AppText>
        {a.reason ? <AppText tone="inkMuted">{a.reason}</AppText> : null}
      </View>
      {facts.length > 0 ? (
        <View>
          <AppText variant="small" strong accessibilityRole="header">
            What it sets
          </AppText>
          {facts.map((fact, index) => (
            <View
              key={fact.label}
              accessible
              accessibilityLabel={`${fact.label}: ${fact.value}`}
              style={[
                styles.fact,
                index > 0 && { borderTopWidth: size.border, borderTopColor: colors.line },
              ]}
            >
              <AppText tone="inkMuted" style={styles.factLabel}>
                {fact.label}
              </AppText>
              <AppText style={styles.factValue}>{fact.value}</AppText>
            </View>
          ))}
        </View>
      ) : null}
      <View style={styles.meta}>
        <AppText
          variant="small"
          tone={a.source.link ? "accent" : "inkMuted"}
          accessibilityRole={a.source.link ? "link" : "text"}
          onPress={a.source.link ? () => void openLink(a.source.link ?? "") : undefined}
        >
          {`From ${sourceLabel(a.source.type)}`}
        </AppText>
        <StatusChip label={ex.label} tone={ex.soon ? "attention" : "neutral"} />
      </View>
      <View style={styles.actions}>
        <Button label="Approve" accessibilityLabel={`Approve: ${a.title}`} onPress={onApprove} />
        {a.kind === "ACTION" ? (
          <Button
            label="Edit"
            accessibilityLabel={`Edit: ${a.title}`}
            variant="secondary"
            onPress={onEdit}
          />
        ) : null}
        <Button
          label="Reject"
          accessibilityLabel={`Reject: ${a.title}`}
          variant="ghost"
          onPress={onReject}
        />
      </View>
    </Card>
  );
}

/** Edit the title, then approve (the web's edit dialog). */
function EditSheet({
  approval,
  onClose,
  onApprove,
}: {
  approval: Approval | null;
  onClose: () => void;
  onApprove: (a: Approval, title: string) => Promise<void>;
}) {
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [forId, setForId] = useState<string | null>(null);
  if (approval && approval.id !== forId) {
    setForId(approval.id);
    setTitle(approval.title);
    setError(undefined);
  }
  // A discarded title doesn't come back when the same proposal is edited again.
  if (!approval && forId !== null) setForId(null);
  return (
    <Sheet
      open={approval !== null}
      title="Edit before approving"
      onClose={() => void closeIfAllowed(title !== approval?.title, onClose)}
    >
      <Field label="Title" value={title} maxLength={200} error={error} onChangeText={setTitle} />
      <Button
        label="Approve"
        fill
        onPress={() => {
          if (!approval) return;
          if (!title.trim()) return setError("Enter a title.");
          void onApprove(approval, title.trim());
        }}
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  list: { gap: space[4] },
  heading: { gap: space[4] },
  fact: { flexDirection: "row", gap: space[3], paddingVertical: space[2] },
  factLabel: { flex: 1 },
  factValue: { flex: 2 },
  meta: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space[2] },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
});
