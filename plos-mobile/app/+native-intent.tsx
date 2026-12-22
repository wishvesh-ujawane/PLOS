/**
 * Links Android opens the app with (Expo Router's native-intent hook). A share
 * from another app arrives as `plos://dataUrl=…` for expo-share-intent, which
 * isn't a screen: it opens the start screen, and ShareHandler takes the share
 * from there (DESIGN §17.7).
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  return path.includes("dataUrl=") ? "/" : path;
}
