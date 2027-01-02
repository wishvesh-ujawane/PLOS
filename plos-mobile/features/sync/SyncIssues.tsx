import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import { Alert, StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { EmptyState } from "~/components/ui/EmptyState";
import { Notice } from "~/components/ui/Notice";
import type { IssueSummary } from "~/lib/sync/runner";
import { useSyncActions, useSyncStatus } from "~/lib/sync/provider";
import { size, space, useTheme } from "~/lib/theme";
import { issueReason, keepMineNote, shortLabel } from "./issues";

type Load =
  { status: "loading" } | { status: "failed" } | { status: "ready"; issues: IssueSummary[] };

/** Discarding can't be undone, so it's confirmed first (DESIGN §8.15, §17.2). */
function confirmDiscard(label: string): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(
      `Discard "${label}"?`,
      "This change will not be sent. This can't be undone.",
      [
        { text: "Keep it", style: "cancel", onPress: () => resolve(false) },
        { text: "Discard", style: "destructive", onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}

/**
 * Sync issues (DESIGN §17.2): each change the server didn't accept, why, and
 * what to do (PRD FR-MOB-05). "Keep mine" sends it again, against the newer
 * version for an autosaved document; "Try again" re-sends one that failed; "Keep the server's" drops it and refreshes
 * saved data; "Discard" drops it after a confirmation.
 */
export function SyncIssues() {
  const { colors } = useTheme();
  const { issues, discard, keepMine, retryIssue } = useSyncActions();
  const { issues: count } = useSyncStatus();
  const queryClient = useQueryClient();
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [busyId, setBusyId] = useState<number | null>(null);
  const [actionFailed, setActionFailed] = useState(false);

  const read = useCallback(() => {
    issues().then(
      (list) => setLoad({ status: "ready", issues: list }),
      () => setLoad({ status: "failed" }),
    );
  }, [issues]);

  // Reads again whenever the number of issues changes (one resolved, one added).
  useEffect(read, [read, count]);

  const resolve = async (issue: IssueSummary, choice: "mine" | "server" | "again" | "discard") => {
    if (choice === "discard" && !(await confirmDiscard(shortLabel(issue.label)))) return;
    setBusyId(issue.id);
    setActionFailed(false);
    try {
      if (choice === "mine") await keepMine(issue.id);
      else if (choice === "again") await retryIssue(issue.id);
      else await discard(issue.id);
      if (choice === "server") await queryClient.invalidateQueries();
      read();
    } catch {
      setActionFailed(true);
    } finally {
      setBusyId(null);
    }
  };

  if (load.status === "loading") return null;
  if (load.status === "failed") {
    return (
      <Card>
        <Notice
          tone="danger"
          action={
            <Button
              label="Try again"
              variant="secondary"
              onPress={() => {
                setLoad({ status: "loading" });
                read();
              }}
            />
          }
        >
          Couldn&apos;t read the waiting changes on this phone. Nothing was lost.
        </Notice>
      </Card>
    );
  }
  if (load.issues.length === 0) {
    return (
      <Card>
        <EmptyState title="Nothing needs your attention." />
      </Card>
    );
  }
  return (
    <Card>
      {actionFailed ? <Notice tone="danger">Couldn&apos;t change this. Try again.</Notice> : null}
      {load.issues.map((issue, index) => {
        const name = shortLabel(issue.label);
        return (
          <View
            key={issue.id}
            style={[
              styles.issue,
              index > 0 && { borderTopWidth: size.border, borderTopColor: colors.line },
            ]}
          >
            <AppText strong numberOfLines={2}>
              {name}
            </AppText>
            <AppText variant="small" tone="inkMuted">
              {issueReason(issue.issue)}
            </AppText>
            {issue.issue.kind === "conflict" && keepMineNote(issue.label) ? (
              <AppText variant="small" tone="inkMuted">
                {keepMineNote(issue.label)}
              </AppText>
            ) : null}
            <View style={styles.actions}>
              {issue.issue.kind === "conflict" ? (
                <>
                  <Button
                    label="Keep mine"
                    accessibilityLabel={`Keep mine: ${name}`}
                    variant="secondary"
                    disabled={busyId !== null}
                    onPress={() => void resolve(issue, "mine")}
                  />
                  <Button
                    label="Keep the server's"
                    accessibilityLabel={`Keep the server's: ${name}`}
                    variant="ghost"
                    disabled={busyId !== null}
                    onPress={() => void resolve(issue, "server")}
                  />
                </>
              ) : (
                <Button
                  label="Try again"
                  accessibilityLabel={`Try again: ${name}`}
                  variant="secondary"
                  disabled={busyId !== null}
                  onPress={() => void resolve(issue, "again")}
                />
              )}
              <Button
                label="Discard"
                accessibilityLabel={`Discard: ${name}`}
                variant="destructive-ghost"
                loading={busyId === issue.id}
                disabled={busyId !== null && busyId !== issue.id}
                onPress={() => void resolve(issue, "discard")}
              />
            </View>
          </View>
        );
      })}
    </Card>
  );
}

const styles = StyleSheet.create({
  issue: { gap: space[1], paddingVertical: space[2] },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: space[2], marginTop: space[1] },
});
