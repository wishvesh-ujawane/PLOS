import { describe, expect, it } from "vitest";
import { parseSse } from "~/lib/api/sse";
import { IDLE, messageListSchema, onStreamEvent, personaLabel, sessionListSchema } from "./schemas";

describe("a streamed chat reply (API §7.15)", () => {
  it("builds the reply from its events", () => {
    const { events } = parseSse(
      [
        'event: message\ndata: {"userMessageId":"u1","assistantMessageId":"a1"}',
        'event: tool\ndata: {"name":"get_spending"}',
        'event: token\ndata: {"text":"You spent "}',
        'event: token\ndata: {"text":"less."}',
        'event: actions\ndata: {"actions":[{"id":"x","type":"task.create","tier":1,"status":"APPLIED","title":"Task: Pay rent","link":"/tasks","undoUntil":null}]}',
        'event: done\ndata: {"finishReason":"stop"}',
        "",
      ].join("\n\n"),
    );
    const live = events.reduce(onStreamEvent, {
      ...IDLE,
      streaming: true,
      userText: "How did I do?",
    });
    expect(live).toMatchObject({
      userMessageId: "u1",
      assistantMessageId: "a1",
      text: "You spent less.",
      tool: null,
      streaming: false,
      finish: "stop",
      error: null,
    });
    expect(live.actions[0]?.title).toBe("Task: Pay rent");
  });

  it("ends with the server's error, and ignores what it can't read", () => {
    const start = { ...IDLE, streaming: true };
    expect(onStreamEvent(start, { event: "token", data: null })).toEqual(start);
    expect(
      onStreamEvent(start, {
        event: "error",
        data: { code: "AI_UNAVAILABLE", message: "AI is paused." },
      }),
    ).toMatchObject({
      streaming: false,
      error: { code: "AI_UNAVAILABLE", message: "AI is paused." },
    });
  });

  it("keeps an event split across chunks until it is complete", () => {
    expect(parseSse('event: token\ndata: {"te')).toEqual({
      events: [],
      rest: 'event: token\ndata: {"te',
    });
  });
});

describe("chat history (C-05)", () => {
  const reply = {
    id: "a1",
    role: "ASSISTANT",
    content: "Noted.",
    errorCode: null,
    createdAt: "2027-01-02T10:00:00.000Z",
    actions: [],
  };

  it("reads replies from before and after memories were recorded", () => {
    const used = { ...reply, id: "a2", memories: [{ id: "m1", content: "Likes mornings" }] };
    expect(messageListSchema.parse([reply, used]).map((m) => m.content)).toEqual([
      "Noted.",
      "Noted.",
    ]);
  });
});

describe("chat personas", () => {
  const session = {
    id: "s1",
    title: "Next move",
    persona: "mentor",
    pinned: false,
    archived: false,
    createdAt: "2026-12-22T10:00:00.000Z",
    updatedAt: "2026-12-22T10:00:00.000Z",
  };

  it("shows the persona in use, and the older field when that's all there is", () => {
    expect(personaLabel({ ...session, personaId: "career" })).toBe("Career coach");
    expect(personaLabel(session)).toBe("Mentor");
  });

  it("still reads a list with a persona newer than this app", () => {
    const [read] = sessionListSchema.parse([{ ...session, personaId: "gardener" }]);
    expect(read && personaLabel(read)).toBe("Assistant");
  });
});
