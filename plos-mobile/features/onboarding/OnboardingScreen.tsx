import type { RoutineSuggestion } from "@/lib/validations/onboarding";
import { router, type Href } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { AppText } from "~/components/ui/AppText";
import { Button } from "~/components/ui/Button";
import { Card } from "~/components/ui/Card";
import { Notice } from "~/components/ui/Notice";
import { NamesCard } from "~/features/settings/PillarsSettings";
import { usePillars, useOnline } from "~/features/settings/hooks";
import { QueryRegion } from "~/features/shell/QueryRegion";
import { ApiError } from "~/lib/api/client";
import { space } from "~/lib/theme";
import { useOnboardingChanges } from "./hooks";
import { FinanceStep, LifeBoardStep, ProfileStep, RoutineStep } from "./OnboardingSteps";

const STEPS = ["Pillars", "Life-Board backup", "Profile", "Routine", "Finance"] as const;
const LAST = STEPS.length - 1;

/**
 * Setup (PRD FR-ONB-01, DESIGN §14.14), as on the web: one task per step,
 * every import step can be left for later, and it ends on the Board. Needs a
 * connection throughout.
 */
export function OnboardingScreen() {
  const { online, hint } = useOnline();
  const { complete } = useOnboardingChanges();
  const pillars = usePillars();
  const [step, setStep] = useState(0);
  const [done, setDone] = useState<ReadonlySet<number>>(new Set());
  const [routine, setRoutine] = useState<RoutineSuggestion | null>(null);
  const [error, setError] = useState<string | null>(null);
  const markDone = (index: number) => setDone((prev) => new Set(prev).add(index));

  function finish(href: Href = "/board") {
    setError(null);
    complete.mutate(undefined, {
      onSuccess: () => router.replace(href),
      onError: (e) => setError(e instanceof ApiError ? e.message : "Couldn't finish. Try again."),
    });
  }

  const continueLabel =
    step === LAST
      ? "Finish and open the Board"
      : done.has(step) || step === 0
        ? "Continue"
        : "Do this later";
  return (
    <>
      <Button
        label="Skip setup"
        variant="ghost"
        disabled={!online}
        accessibilityHint={hint}
        loading={complete.isPending}
        onPress={() => finish()}
      />
      <Card>
        <AppText variant="small" tone="inkMuted">{`Step ${step + 1} of ${STEPS.length}`}</AppText>
        <AppText variant="heading" strong accessibilityRole="header">
          {STEPS[step]}
        </AppText>
        {error ? <Notice tone="danger">{error}</Notice> : null}
        {step === 0 ? (
          <>
            <AppText tone="inkMuted">
              PLOS groups your life into eight pillars. Rename any of them to fit you, or keep them
              as they are.
            </AppText>
            <QueryRegion
              query={pillars}
              what="your pillars"
              isEmpty={(l) => l.length === 0}
              empty={null}
            >
              {(list) => <NamesCard list={list} />}
            </QueryRegion>
          </>
        ) : null}
        {step === 1 ? <LifeBoardStep onDone={() => markDone(1)} /> : null}
        {step === 2 ? (
          <ProfileStep
            onDone={(suggestion) => {
              markDone(2);
              if (suggestion) setRoutine(suggestion);
            }}
          />
        ) : null}
        {step === 3 ? <RoutineStep suggestion={routine} onDone={() => markDone(3)} /> : null}
        {step === 4 ? <FinanceStep onOpen={(href) => finish(href as Href)} /> : null}
        <View style={styles.nav}>
          {step > 0 ? (
            <Button label="Back" variant="ghost" onPress={() => setStep((s) => s - 1)} />
          ) : null}
          <Button
            label={continueLabel}
            disabled={step === LAST && !online}
            accessibilityHint={step === LAST ? hint : undefined}
            loading={step === LAST && complete.isPending}
            onPress={() => (step === LAST ? finish() : setStep((s) => s + 1))}
          />
        </View>
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  nav: { flexDirection: "row", justifyContent: "flex-end", gap: space[2] },
});
