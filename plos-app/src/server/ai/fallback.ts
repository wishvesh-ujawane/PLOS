import "server-only";
import { AiError } from "./types";

/**
 * AI endpoints never fail the request when only the AI part fails (API §5):
 * an `AiError` returns the feature's rule-based result with
 * `aiStatus: "FALLBACK"`. Any other error is a real bug and is re-thrown.
 */
export type AiStatus = "OK" | "FALLBACK";

export async function withFallback<T>(
  run: () => Promise<T>,
  fallback: () => T | Promise<T>,
): Promise<{ value: T; aiStatus: AiStatus }> {
  try {
    return { value: await run(), aiStatus: "OK" };
  } catch (error) {
    if (!(error instanceof AiError)) throw error;
    return { value: await fallback(), aiStatus: "FALLBACK" };
  }
}
