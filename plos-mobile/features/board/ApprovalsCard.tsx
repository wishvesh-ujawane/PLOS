import { router } from "expo-router";
import { useRef } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { AiBadge } from "~/components/ui/AiBadge";
import { AppText } from "~/components/ui/AppText";
import { Button, type ButtonHandle } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { focusForReader } from "~/components/ui/focus";
import { Notice } from "~/components/ui/Notice";
import { withWaitingApprovals } from "~/features/approvals/offline";
import { eyebrowFor, needsReview, type Approval } from "~/features/approvals/schemas";
import { useDecisions } from "~/features/approvals/use-decisions";
import { useWaitingChanges } from "~/lib/sync/provider";
import { radius, size, space, useTheme } from "~/lib/theme";
import type { Board } from "./schemas";

const openProposal = (a: Approval) =>
  router.push({ pathname: "/approvals", params: { item: a.id } });

/**
 * The Board's Approvals (PRD FR-APR-03, DESIGN §14.1): the top proposals, decided in
 * place, also offline. Ones about money, health or people are opened in full first.
 */
export function ApprovalsCard({ board }: { board: Board }) {
  const { colors } = useTheme();
  const waiting = useWaitingChanges();
  const { hidden, decidedNow, error, approve, reject } = useDecisions();
  const titles = useRef(new Map<string, ButtonHandle>());
  const reviewAll = useRef<ButtonHandle>(null);
  const { count, top } = board.approvals;
  const shown = withWaitingApprovals(top, waiting).filter((a) => !hidden.has(a.id));
  const left = count - (top.length - shown.length);

  /** The decided row goes away: TalkBack moves to the next one, else the one before. */
  function focusBeside(id: string) {
    const at = shown.findIndex((a) => a.id === id);
    const beside = shown[at + 1] ?? shown[at - 1];
    focusForReader((beside && titles.current.get(beside.id)) ?? reviewAll.current);
  }

  if (left <= 0 && !decidedNow && !error) return null;
  return (
    <Card>
      <View style={styles.row}>
        <AppText variant="heading" strong accessibilityRole="header" style={styles.grow}>
          {left > 0 ? `Approvals (${left})` : "Approvals"}
        </AppText>
        <Button
          ref={reviewAll}
          label="Review all"
          variant="ghost"
          onPress={() => router.push("/approvals")}
        />
      </View>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      {shown.map((a) => (
        <View key={a.id} style={[styles.proposal, { borderColor: colors.lineStrong }]}>
          <View style={styles.row}>
            <AiBadge />
            <AppText variant="eyebrow" strong tone="inkMuted">
              {eyebrowFor(a).toUpperCase()}
            </AppText>
          </View>
          <Pressable
            ref={(node) => {
              if (node) titles.current.set(a.id, node);
              else titles.current.delete(a.id);
            }}
            accessibilityRole="link"
            accessibilityHint="Opens it in Approvals"
            style={styles.title}
            onPress={() => openProposal(a)}
          >
            <AppText strong>{a.title}</AppText>
            {a.reason ? (
              <AppText variant="small" tone="inkMuted">
                {a.reason}
              </AppText>
            ) : null}
          </Pressable>
          <View style={styles.row}>
            {needsReview(a) ? (
              <Button
                label="Review"
                accessibilityLabel={`Review '${a.title}' before approving`}
                variant="secondary"
                onPress={() => openProposal(a)}
              />
            ) : (
              <Button
                label="Approve"
                accessibilityLabel={`Approve '${a.title}'`}
                variant="secondary"
                onPress={() =>
                  void approve(a).then((done) => {
                    if (done) focusBeside(a.id);
                  })
                }
              />
            )}
            <Button
              label="Reject"
              accessibilityLabel={`Reject '${a.title}'`}
              variant="ghost"
              onPress={() => {
                if (reject(a)) focusBeside(a.id);
              }}
            />
          </View>
        </View>
      ))}
      {shown.length === 0 ? (
        <AppText variant="small" tone="inkMuted" accessibilityLiveRegion="polite">
          {left > 0 ? `${left} more waiting in Approvals.` : "Nothing else is waiting for you."}
        </AppText>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  row: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: space[2] },
  proposal: {
    gap: space[2],
    padding: space[3],
    borderWidth: size.border,
    borderStyle: "dashed",
    borderRadius: radius.md,
  },
  title: { minHeight: size.touch, justifyContent: "center", gap: space[1] },
});
