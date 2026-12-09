"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Compass } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Stepper } from "@/components/ui/flow";
import { Notice } from "@/components/ui/notice";
import { ApiError } from "@/lib/query";
import type { RoutineSuggestion } from "@/lib/validations/onboarding";
import { LifeBoardStep } from "./LifeBoardStep";
import { FinanceStep, PillarsStep } from "./SimpleSteps";
import { ProfileStep } from "./ProfileStep";
import { RoutineStep } from "./RoutineStep";
import { useCompleteOnboarding } from "./use-onboarding";

const STEPS = ["Pillars", "Life-Board backup", "Profile", "Routine", "Finance"];
const LAST = STEPS.length - 1;

/**
 * First-run wizard (PRD FR-ONB-01, DESIGN §14.14): a full-screen stepper
 * without the app navigation, one task per step. Every import step can be
 * left for later; it ends on the Board.
 */
export function OnboardingFlow() {
  const router = useRouter();
  const complete = useCompleteOnboarding();
  const [step, setStep] = React.useState(0);
  const [done, setDone] = React.useState<Set<number>>(new Set());
  const [routine, setRoutine] = React.useState<RoutineSuggestion | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const markDone = (index: number) => setDone((prev) => new Set(prev).add(index));

  async function finish(href = "/board") {
    setError(null);
    try {
      await complete.mutateAsync();
      router.push(href);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't finish. Try again.");
    }
  }

  const continueLabel =
    step === LAST
      ? "Finish and open the Board"
      : done.has(step) || step === 0
        ? "Continue"
        : "Do this later";

  return (
    <main className="min-h-dvh bg-bg">
      <div className="mx-auto max-w-[720px] space-y-4 px-4 py-6">
        <header className="flex items-center justify-between gap-3">
          <h1 className="flex animate-rise items-center gap-2 text-page font-semibold desktop:text-hero">
            <Compass aria-hidden="true" className="size-6 text-accent" />
            Set up PLOS
          </h1>
          <Button variant="ghost" onClick={() => void finish()} loading={complete.isPending}>
            Skip setup
          </Button>
        </header>
        <Card>
          <CardContent className="p-4">
            <Stepper
              steps={STEPS}
              current={step}
              onBack={() => setStep(Math.max(0, step - 1))}
              onContinue={() => (step === LAST ? void finish() : setStep(step + 1))}
              continueLabel={continueLabel}
              continueLoading={complete.isPending}
            >
              {error ? (
                <div className="mb-4">
                  <Notice tone="danger">{error}</Notice>
                </div>
              ) : null}
              {step === 0 ? <PillarsStep /> : null}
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
              {step === 4 ? <FinanceStep onOpen={(href) => void finish(href)} /> : null}
            </Stepper>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
