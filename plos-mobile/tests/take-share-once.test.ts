import { describe, expect, it } from "vitest";
import { takeShareOnce } from "../plugins/take-share-once.mts";

/** `onCreate` as `expo prebuild` writes it. */
const MAIN_ACTIVITY = `class MainActivity : ReactActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    setTheme(R.style.AppTheme);
    super.onCreate(null)
  }
}
`;

describe("a share is taken once (the MainActivity edit)", () => {
  it("drops the share of a restored activity before the activity starts", () => {
    const edited = takeShareOnce(MAIN_ACTIVITY);
    const check = edited.indexOf("savedInstanceState != null");
    expect(check).toBeGreaterThan(-1);
    expect(edited.indexOf("FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY")).toBeGreaterThan(check);
    expect(edited.indexOf("setIntent(")).toBeGreaterThan(check);
    expect(edited.indexOf("super.onCreate(null)")).toBeGreaterThan(edited.indexOf("setIntent("));
    // Only what expo-share-intent would take is dropped: other launches keep their link.
    expect(edited).toContain("if (intent?.type != null && (");
    expect(takeShareOnce(edited)).toBe(edited);
  });

  it.each([
    MAIN_ACTIVITY.replace("super.onCreate(null)", "super.onCreate(savedInstanceState)"),
    MAIN_ACTIVITY.replace("savedInstanceState: Bundle?", "state: Bundle?"),
    `${MAIN_ACTIVITY}    super.onCreate(null)\n`,
  ])("fails the build when MainActivity has changed", (source) => {
    expect(() => takeShareOnce(source)).toThrow("take-share-once");
  });
});
