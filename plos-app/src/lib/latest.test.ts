import { describe, expect, it } from "vitest";
import { latestOnly } from "./latest";

describe("latestOnly", () => {
  it("drops an answer once a newer request was made, whichever arrives first", () => {
    const request = latestOnly();
    const slow = request();
    expect(slow()).toBe(true);
    const newer = request();
    expect(newer()).toBe(true);
    expect(slow()).toBe(false);
  });

  it("keeps separate askers apart", () => {
    const [one, other] = [latestOnly(), latestOnly()];
    const first = one();
    other();
    expect(first()).toBe(true);
  });
});
