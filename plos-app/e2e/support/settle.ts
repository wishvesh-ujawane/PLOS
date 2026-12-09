import type { Page } from "@playwright/test";

/**
 * Waits until entrance animations (fades, rises) have finished, so checks such
 * as axe see the settled page rather than text part-way through fading in.
 * Looping animations (spinners, the radar, live dots) never finish and are
 * ignored. DESIGN §11.2: PLOS always animates.
 */
export async function settle(page: Page): Promise<void> {
  await page.waitForFunction(
    () =>
      document
        .getAnimations()
        .every(
          (a) => a.playState !== "running" || a.effect?.getComputedTiming().iterations === Infinity,
        ),
    undefined,
    { timeout: 5_000 },
  );
}
