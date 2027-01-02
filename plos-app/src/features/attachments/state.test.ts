import { describe, expect, it } from "vitest";
import { EMPTY_QUEUE, queueReducer, type Queue, type QueueAction } from "./state";

const run = (...actions: QueueAction[]): Queue => actions.reduce(queueReducer, EMPTY_QUEUE);

const chosen: QueueAction = {
  type: "chosen",
  files: [{ key: "a", name: "photo.png", type: "image/png", size: 900 }],
  problems: [],
};
const ready: QueueAction = {
  type: "ready",
  key: "a",
  name: "photo.jpg",
  contentType: "image/jpeg",
  size: 400,
};
const started: QueueAction = { type: "started", key: "a" };
const progress = (value: number): QueueAction => ({ type: "progress", key: "a", progress: value });

describe("queueReducer", () => {
  it("goes from preparing to waiting, uploading and attached, with what is uploaded", () => {
    expect(run(chosen).files[0]).toMatchObject({ status: "preparing", size: 900 });
    expect(run(chosen, ready).files[0]).toMatchObject({
      status: "waiting",
      name: "photo.jpg",
      type: "image/jpeg",
      size: 400,
    });
    expect(run(chosen, ready, started, progress(30)).files[0]).toMatchObject({
      status: "uploading",
      progress: 30,
    });
    const done = run(chosen, ready, started, { type: "attached", key: "a", attachmentId: "x" });
    expect(done.files[0]).toMatchObject({ status: "attached", attachmentId: "x" });
  });

  it("announces the start, the half and the end, not every percent", () => {
    const at = (...more: QueueAction[]) => run(chosen, ready, started, ...more).said;
    expect(at(progress(10))).toBe("Uploading photo.jpg");
    expect(at(progress(55))).toBe("photo.jpg: half uploaded");
    expect(at(progress(55), progress(80))).toBe("photo.jpg: half uploaded");
    expect(at({ type: "attached", key: "a", attachmentId: "x" })).toBe("photo.jpg attached");
  });

  it("keeps a failed file with its reason until it is tried again", () => {
    const failed: QueueAction = { type: "failed", key: "a", error: "Try again." };
    const after = run(chosen, ready, started, failed);
    expect(after.files[0]).toMatchObject({ status: "failed", error: "Try again." });
    expect(after.said).toBe("photo.jpg not uploaded. Try again.");
    expect(queueReducer(after, started).files[0]).toMatchObject({
      status: "uploading",
      error: "",
      progress: 0,
    });
  });

  it("leaves out a file that can't be prepared and says why", () => {
    const after = run(chosen, { type: "dropped", key: "a", problem: "photo.png: too large" });
    expect(after.files).toEqual([]);
    expect(after.problems).toEqual(["photo.png: too large"]);
  });

  it("ignores news of a file that was removed meanwhile", () => {
    const removed = run(chosen, { type: "removed", key: "a" });
    expect(removed.said).toBe("photo.png removed");
    expect(queueReducer(removed, ready)).toBe(removed);
  });

  it("tidies away what is attached and keeps what isn't", () => {
    const two = run(
      chosen,
      {
        type: "chosen",
        files: [{ key: "b", name: "scan.pdf", type: "application/pdf", size: 1 }],
        problems: [],
      },
      { type: "attached", key: "a", attachmentId: "x" },
      { type: "tidy" },
    );
    expect(two.files.map((f) => f.key)).toEqual(["b"]);
  });
});
