import * as LocalAuthentication from "expo-local-authentication";

/** Whether a fingerprint or face is set up, which App lock needs to be turned on (DESIGN §17.6). */
export async function canUseBiometrics(): Promise<boolean> {
  const [hardware, enrolled] = await Promise.all([
    LocalAuthentication.hasHardwareAsync(),
    LocalAuthentication.isEnrolledAsync(),
  ]);
  return hardware && enrolled;
}

/** `noScreenLock`: the phone has no fingerprint, face, PIN or pattern left to check with. */
export type OwnerCheck = "passed" | "failed" | "noScreenLock";

/**
 * Android's own prompt (PRD FR-MOB-10): fingerprint or face, or the phone's
 * PIN, pattern or password instead.
 */
export async function checkOwner(promptMessage: string): Promise<OwnerCheck> {
  const level = await LocalAuthentication.getEnrolledLevelAsync();
  if (level === LocalAuthentication.SecurityLevel.NONE) return "noScreenLock";
  const result = await LocalAuthentication.authenticateAsync({
    promptMessage,
    cancelLabel: "Cancel",
  });
  return result.success ? "passed" : "failed";
}
