import { describe, expect, it } from "vitest";
import { CHANNELS, NOTIFICATION_TYPES } from "@/lib/notifications";
import { changedElsewhere, openEdits, withChange } from "~/features/shared/edits";
import { formFromPrefs, prefsFromForm } from "./prefs-form";
import type { Pref } from "./schemas";

const prefs: Pref[] = NOTIFICATION_TYPES.flatMap((type) =>
  CHANNELS.map((channel) => ({ type, channel, enabled: false, timeMin: null })),
);
const none = { edits: {}, startedFrom: {} };

describe("notification settings form", () => {
  it("keeps what the owner changed when the settings are read again", () => {
    const saved = formFromPrefs(prefs);
    const draft = withChange(none, saved, { "MORNING_BRIEF:TIME": "7:", "KEY_DATE:PUSH": true });
    // Another setting was changed on the web meanwhile.
    const fresh = formFromPrefs(
      prefs.map((p) => (p.type === "WEEKLY_REVIEW" ? { ...p, enabled: true } : p)),
    );
    const form = { ...fresh, ...openEdits(fresh, draft.edits) };
    expect(form).toMatchObject({
      "MORNING_BRIEF:TIME": "7:",
      "KEY_DATE:PUSH": true,
      "WEEKLY_REVIEW:PUSH": true,
    });
    expect(changedElsewhere(fresh, draft)).toEqual([]);
  });

  it("sends the whole list, one time for both channels, and names a time it can't read", () => {
    const form = { ...formFromPrefs(prefs), "MORNING_BRIEF:PUSH": true };
    const checked = prefsFromForm({ ...form, "MORNING_BRIEF:TIME": "7:30" }, prefs);
    if (!checked.ok) throw new Error(checked.error);
    expect(checked.prefs).toHaveLength(prefs.length);
    expect(checked.prefs.filter((p) => p.type === "MORNING_BRIEF")).toEqual([
      { type: "MORNING_BRIEF", channel: "PUSH", enabled: true, timeMin: 450 },
      { type: "MORNING_BRIEF", channel: "EMAIL", enabled: false, timeMin: 450 },
    ]);
    expect(prefsFromForm({ ...form, "MORNING_BRIEF:TIME": "7:" }, prefs)).toMatchObject({
      ok: false,
    });
  });
});
