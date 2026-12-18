import * as LocalAuthentication from "expo-local-authentication";

/** The phone's fingerprint or face check (PRD FR-MOB-10, DESIGN §17.6). */
export async function canUseBiometrics(): Promise<boolean> {
  const [hardware, enrolled] = await Promise.all([
    LocalAuthentication.hasHardwareAsync(),
    LocalAuthentication.isEnrolledAsync(),
  ]);
  return hardware && enrolled;
}

/** Android's own prompt; true when the owner passed it. */
export async function checkBiometrics(): Promise<boolean> {
  const result = await LocalAuthentication.authenticateAsync({
    promptMessage: "Unlock PLOS",
    cancelLabel: "Cancel",
  });
  return result.success;
}
