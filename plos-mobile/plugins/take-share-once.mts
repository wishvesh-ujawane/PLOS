import { withMainActivity, type ConfigPlugin } from "expo/config-plugins";

/**
 * A share is taken once (ARCHITECTURE §19.6a). After Android ends the app's
 * process, it recreates the activity with the intent that first started it, also
 * when the app is opened again from Recents. expo-share-intent stores whatever
 * intent the activity has, so an old share would open Capture again. Such an
 * activity gets a plain start intent before the module sees it. A new share is a
 * new intent, with no saved state and no history flag, so it is taken as before.
 */
const MARKER = "// PLOS: a share is taken once.";

const LINES = [
  MARKER,
  "if (intent?.type != null && (savedInstanceState != null ||",
  "    (intent.flags and android.content.Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0)) {",
  "  setIntent(android.content.Intent(android.content.Intent.ACTION_MAIN))",
  "}",
];

/** Inserts the check into `MainActivity.kt`, before the activity and its listeners start. */
export function takeShareOnce(source: string): string {
  if (source.includes(MARKER)) return source;
  const calls = [...source.matchAll(/^([ \t]*)super\.onCreate\(null\)/gm)];
  const [call] = calls;
  if (
    !call ||
    calls.length !== 1 ||
    !source.includes("override fun onCreate(savedInstanceState: Bundle?)")
  ) {
    // Building without it would bring the double capture back unnoticed.
    throw new Error(
      "take-share-once: MainActivity.onCreate isn't as expected. Update plugins/take-share-once.mts.",
    );
  }
  const indent = call[1] ?? "";
  const added = LINES.map((line) => `${indent}${line}\n`).join("");
  return source.slice(0, call.index) + added + source.slice(call.index);
}

export const withShareTakenOnce: ConfigPlugin = (base) =>
  withMainActivity(base, (mod) => {
    mod.modResults.contents = takeShareOnce(mod.modResults.contents);
    return mod;
  });
