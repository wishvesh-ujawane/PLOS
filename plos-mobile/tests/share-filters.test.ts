import { describe, expect, it } from "vitest";
import { ATTACHMENT_TYPES } from "@/lib/validations/attachment";
import config from "../app.config";

describe("share filters (PRD FR-MOB-11)", () => {
  it("offers PLOS for one file and for several, of every type it can keep", () => {
    const plugin = config.plugins?.find(
      (entry) => Array.isArray(entry) && entry[0] === "expo-share-intent",
    );
    expect(plugin).toEqual([
      "expo-share-intent",
      {
        androidIntentFilters: ["text/*", ...ATTACHMENT_TYPES],
        androidMultiIntentFilters: [...ATTACHMENT_TYPES],
        disableIOS: true,
      },
    ]);
  });
});
