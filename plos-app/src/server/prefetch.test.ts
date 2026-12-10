import { describe, expect, it } from "vitest";
import { Prefetched } from "./prefetch";

type Dehydrated = { queries: Array<{ queryKey: unknown[]; state: { data: unknown } }> };

describe("Prefetched (server-filled query cache)", () => {
  it("stores what the API would send, and leaves failed queries for the client", async () => {
    const element = await Prefetched({
      queries: [
        {
          key: ["board", "2026-12-10"],
          load: async () => ({ at: new Date("2026-12-10T04:00:00Z") }),
        },
        { key: ["focus"], load: async () => null },
        {
          key: ["visions"],
          load: async () => {
            throw new Error("storage down");
          },
        },
      ],
      children: null,
    });
    const { queries } = (element.props as { state: Dehydrated }).state;
    expect(queries.map((q) => q.queryKey)).toEqual([["board", "2026-12-10"], ["focus"]]);
    expect(queries[0]!.state.data).toEqual({ at: "2026-12-10T04:00:00.000Z" });
    expect(queries[1]!.state.data).toBeNull();
  });
});
