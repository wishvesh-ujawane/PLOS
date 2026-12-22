import { useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { StatusChip } from "~/components/ui/Chip";
import { EmptyState } from "~/components/ui/EmptyState";
import { Field } from "~/components/ui/Field";
import { Notice } from "~/components/ui/Notice";
import { Sheet } from "~/components/ui/Sheet";
import { useToast } from "~/components/ui/Toast";
import { QueryRegion } from "~/features/shell/QueryRegion";
import { openLink } from "~/features/shell/links";
import { useSyncActions, useSyncStatus } from "~/lib/sync/provider";
import { space } from "~/lib/theme";
import { useApprovals } from "./hooks";
import { decideApproval } from "./offline";
import { eyebrowFor, expiry, sourceLabel, type Approval } from "./schemas";

/** A reject waits behind an Undo toast before it's queued (the web's 10 s, DESIGN §8.14). */
const REJECT_UNDO_MS = 10_000;
const SAVE_FAILED = "Couldn't save that on this phone. Try again.";

/**
 * Approvals (PRD §7.16, DESIGN §8.22): what the AI proposed, why and from
 * where, with Approve, Edit and Reject. Decisions work offline.
 */
export function ApprovalsScreen() {
  const { query, items } = useApprovals();
  const { queueChange } = useSyncActions();
  const { online } = useSyncStatus();
  const toast = useToast();
  const [rejecting, setRejecting] = useState<ReadonlySet<string>>(new Set());
  const [editing, setEditing] = useState<Approval | null>(null);
  const [error, setError] = useState<string | null>(null);
  const timers = useRef(
    new Map<
      string,
      { timer: ReturnType<typeof setTimeout>; approval: Approval; hideToast: () => void }
    >(),
  );

  // Rejects still in their undo window are queued at once if the screen closes, and
  // their toast goes with them: its Undo couldn't bring the approval back any more.
  useEffect(() => {
    const pending = timers.current;
    return () => {
      for (const { timer, approval: a, hideToast } of pending.values()) {
        clearTimeout(timer);
        hideToast();
        // The screen is gone, so there's nowhere to show a failure; the approval
        // then stays pending and shows again next time.
        queueChange(decideApproval, {
          id: a.id,
          kind: a.kind,
          title: a.title,
          decision: "reject",
        }).catch(() => undefined);
      }
      pending.clear();
    };
  }, [queueChange]);

  async function decide(
    a: Approval,
    decision: "approve" | "reject",
    edited?: Record<string, unknown>,
  ) {
    setError(null);
    try {
      await queueChange(decideApproval, {
        id: a.id,
        kind: a.kind,
        title: a.title,
        decision,
        ...(edited ? { editedPayload: edited } : {}),
      });
      if (decision === "approve") toast(`Approved: ${a.title}`);
      return true;
    } catch {
      setError(SAVE_FAILED);
      return false;
    }
  }

  function reject(a: Approval) {
    setRejecting((cur) => new Set(cur).add(a.id));
    const done = () =>
      setRejecting((cur) => {
        const next = new Set(cur);
        next.delete(a.id);
        return next;
      });
    const timer = setTimeout(() => {
      timers.current.delete(a.id);
      void decide(a, "reject").finally(done);
    }, REJECT_UNDO_MS);
    const hideToast = toast(`Rejected: ${a.title}`, {
      label: "Undo",
      onPress: () => {
        clearTimeout(timer);
        timers.current.delete(a.id);
        done();
      },
    });
    timers.current.set(a.id, { timer, approval: a, hideToast });
  }

  const shown = items.filter((a) => !rejecting.has(a.id));
  const hasRows = query.data !== undefined;
  return (
    <>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <QueryRegion
        query={{ ...query, data: hasRows ? shown : undefined }}
        what="your approvals"
        isEmpty={(list) => list.length === 0}
        empty={
          <Card>
            <EmptyState
              title="Nothing to approve."
              explanation="When PLOS suggests a task, goal or memory, it waits here for you."
            />
          </Card>
        }
      >
        {(list) => (
          <View style={styles.list}>
            {list.map((a) => {
              const ex = expiry(a.expiresAt);
              return (
                <Card key={a.id}>
                  <AppText variant="eyebrow" strong tone="accent">
                    {eyebrowFor(a).toUpperCase()}
                  </AppText>
                  <AppText variant="subheading" strong>
                    {a.title}
                  </AppText>
                  {a.reason ? <AppText tone="inkMuted">{a.reason}</AppText> : null}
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
                    <Button
                      label="Approve"
                      accessibilityLabel={`Approve: ${a.title}`}
                      onPress={() => void decide(a, "approve")}
                    />
                    {a.kind === "ACTION" ? (
                      <Button
                        label="Edit"
                        accessibilityLabel={`Edit: ${a.title}`}
                        variant="secondary"
                        onPress={() => setEditing(a)}
                      />
                    ) : null}
                    <Button
                      label="Reject"
                      accessibilityLabel={`Reject: ${a.title}`}
                      variant="ghost"
                      onPress={() => reject(a)}
                    />
                  </View>
                </Card>
              );
            })}
          </View>
        )}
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
      <EditSheet
        approval={editing}
        onClose={() => setEditing(null)}
        onApprove={async (a, title) => {
          if (await decide(a, "approve", { ...a.proposal, title })) setEditing(null);
        }}
      />
    </>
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
  return (
    <Sheet open={approval !== null} title="Edit before approving" onClose={onClose}>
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
  meta: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space[2] },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
});
