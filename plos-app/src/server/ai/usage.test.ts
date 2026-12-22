import { describe, expect, it } from "vitest";
import { totalUsage, type UsageRow } from "./usage";

const row = (over: Partial<UsageRow>): UsageRow => ({
  feature: "chat",
  calls: 1,
  tokensIn: 10,
  tokensOut: 5,
  costEstimate: "0",
  costMeasured: false,
  ...over,
});

describe("totalUsage (D-20)", () => {
  it("says the cost isn't measured when no call reported one", () => {
    expect(totalUsage([row({}), row({ feature: "morning_brief" })])).toMatchObject({
      calls: 2,
      costEstimate: "0.0000",
      costMeasured: false,
    });
    expect(totalUsage([]).costMeasured).toBe(false);
  });

  it("adds up the costs that were reported", () => {
    const total = totalUsage([row({}), row({ costEstimate: "0.0123", costMeasured: true })]);
    expect(total).toMatchObject({ costEstimate: "0.0123", costMeasured: true });
  });
});
