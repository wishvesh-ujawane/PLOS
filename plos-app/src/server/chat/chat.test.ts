import { describe, expect, it } from "vitest";
import {
  DEFAULT_PERSONA,
  PERSONA_IDS,
  PERSONA_OPTIONS,
  TOOL_LABELS,
  legacyPersona,
} from "@/lib/chat";
import { registeredTypes } from "@/server/ai/actions/registry";
import { toolSpecs } from "@/server/ai/tools";
import { getPersona } from "./personas";
import { actionLink } from "./service";

describe("personas (FR-CHT-01)", () => {
  it("offers every persona except the developer's, the default first", () => {
    expect(PERSONA_OPTIONS.map((p) => p.id).sort()).toEqual(
      PERSONA_IDS.filter((id) => id !== "builder").sort(),
    );
    expect(PERSONA_OPTIONS[0]?.id).toBe(DEFAULT_PERSONA);
    expect(getPersona("made-up").id).toBe("manager");
  });

  it("gives the career and family personas their pillars", () => {
    expect(getPersona("career").pillars).toEqual(["CAREER", "LEARNING"]);
    expect(getPersona("family").pillars).toEqual(["RELATIONSHIPS", "HOME"]);
    expect(getPersona("family").voice).toContain("never contact anyone");
  });

  it("names a persona the first Android release knows", () => {
    const released = [
      "coach",
      "mentor",
      "tactician",
      "manager",
      "business",
      "fitness",
      "finance",
      "builder",
    ];
    for (const id of PERSONA_IDS) expect(released).toContain(legacyPersona(id));
  });
});

describe("actionLink", () => {
  const action = (type: string, over: object = {}) => ({
    type,
    status: "APPROVED" as const,
    payload: {},
    targetType: null,
    targetId: null,
    ...over,
  });

  it("opens the page of what was made for every kind of action", () => {
    for (const type of registeredTypes()) {
      expect(actionLink(action(type)), type).not.toBe("/approvals");
      expect(actionLink(action(type, { status: "PENDING" }))).toBe("/approvals");
    }
    expect(actionLink(action("business.step", { payload: { businessId: "b1" } }))).toBe(
      "/businesses/b1",
    );
    expect(actionLink(action("person.create", { targetType: "person", targetId: "p1" }))).toBe(
      "/relations/p1",
    );
    expect(actionLink(action("note.create", { targetType: "note", targetId: "n1" }))).toBe(
      "/library?item=n1",
    );
  });
});

describe("chat tools", () => {
  it("has a label in the chat for every tool", () => {
    const names = toolSpecs({ health: true }).map((t) => t.name);
    expect(names).toEqual(
      expect.arrayContaining(["get_projects", "get_people", "search_journal", "search_library"]),
    );
    for (const name of names) expect(TOOL_LABELS, name).toHaveProperty(name);
  });
});
