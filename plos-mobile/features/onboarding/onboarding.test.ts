import { describe, expect, it } from "vitest";
import { countsText, withoutPhotos } from "./lifeboard";
import { initialTimes, routineFields, toRoutineInput, type RoutineTimes } from "./routine";

const times = (patch: Partial<RoutineTimes> = {}): RoutineTimes => ({
  ...initialTimes(null, { start: 1320, end: 390 }),
  ...patch,
});

describe("the Routine step (FR-ONB-01 (4))", () => {
  it("starts from the defaults and the saved quiet hours, or the profile's times", () => {
    expect(times()).toMatchObject({ wake: "6:30", workStart: "9:30", workEnd: "18:00" });
    expect(times()).toMatchObject({ quietStart: "22:00", quietEnd: "6:30", weekdayStart: "" });
    const fromProfile = initialTimes(
      { wakeMin: 360, sideProjectWeekday: { startMin: 1200, endMin: 1260 } },
      { start: 1320, end: 390 },
    );
    expect(fromProfile).toMatchObject({ wake: "6:00", weekdayStart: "20:00", weekdayEnd: "21:00" });
  });

  it("turns the typed times into the routine, with no side project when both are empty", () => {
    expect(toRoutineInput(times({ weekendStart: "10:00", weekendEnd: "0:00" }))).toEqual({
      input: {
        wakeMin: 390,
        workStartMin: 570,
        workEndMin: 1080,
        quietStartMin: 1320,
        quietEndMin: 390,
        sideProjectWeekday: null,
        sideProjectWeekend: { startMin: 600, endMin: 1440 },
      },
      fields: {},
    });
  });

  it("says which field is wrong: a missing time, or half a side project", () => {
    const result = toRoutineInput(times({ wake: "", workEnd: "6pm", weekdayStart: "20:00" }));
    expect(result.input).toBeNull();
    expect(result.fields).toEqual({
      wake: "Enter a time, like 7:30.",
      workEnd: "Enter a time, like 7:30.",
      weekdayEnd: "Enter both times, or neither.",
    });
  });

  it("puts the server's field errors on this form's fields", () => {
    expect(
      routineFields({ "sideProjectWeekend.endMin": "End after it starts.", other: "Too long." }),
    ).toEqual({ weekendEnd: "End after it starts.", workEnd: "Too long." });
  });
});

describe("the Life-Board backup step (FR-ONB-02)", () => {
  it("replaces vision photos with a marker and keeps everything else", () => {
    const backup = JSON.stringify({
      areas: [{ name: "Made-up area" }],
      visions: [
        { title: "A", img: "data:image/png;base64,AAAA" },
        { title: "B", img: "https://example.test/b.png" },
        { title: "C" },
      ],
    });
    expect(JSON.parse(withoutPhotos(backup))).toEqual({
      areas: [{ name: "Made-up area" }],
      visions: [{ title: "A", img: "data:image/" }, { title: "B", img: "" }, { title: "C" }],
    });
  });

  it("sends text that isn't a backup as it is, for the server to explain", () => {
    expect(withoutPhotos("not json")).toBe("not json");
    expect(withoutPhotos('{"visions":"none"}')).toBe('{"visions":"none"}');
  });

  it("names only what's in the backup", () => {
    const counts = {
      pillars: 8,
      focus: 0,
      journalDays: 1,
      visions: 0,
      projects: 2,
      inbox: 0,
      reviews: 0,
    };
    expect(countsText(counts)).toBe("8 pillars, 1 journal day, 2 projects");
    expect(countsText({ ...counts, pillars: 0, journalDays: 0, projects: 0 })).toBe("");
  });
});
