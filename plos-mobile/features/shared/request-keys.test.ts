import { describe, expect, it } from "vitest";
import { createRequestKeys } from "./request-keys";

function setup() {
  let n = 0;
  const keys = createRequestKeys(() => `key-${++n}`);
  const used: string[] = [];
  const ok = async (key: string) => void used.push(key);
  const lost = async (key: string) => {
    used.push(key);
    throw new Error("No answer");
  };
  return { keys, used, ok, lost };
}

describe("idempotency keys for online creates (API §3.6)", () => {
  it("re-sends the same key when the same form is tried again", async () => {
    const { keys, used, ok, lost } = setup();
    await expect(keys.send("/api/goals", { title: "A" }, lost)).rejects.toThrow();
    await keys.send("/api/goals", { title: "A" }, ok);
    expect(used).toEqual(["key-1", "key-1"]);
  });

  it("uses a new key after a success, and when the details changed", async () => {
    const { keys, used, ok, lost } = setup();
    await keys.send("/api/goals", { title: "A" }, ok);
    await keys.send("/api/goals", { title: "A" }, lost).catch(() => undefined);
    await keys.send("/api/goals", { title: "B" }, ok);
    expect(used).toEqual(["key-1", "key-2", "key-3"]);
  });

  it("keeps paths apart", async () => {
    const { keys, used, ok, lost } = setup();
    await keys.send("/api/goals", {}, lost).catch(() => undefined);
    await keys.send("/api/people", {}, ok);
    expect(used).toEqual(["key-1", "key-2"]);
  });
});
