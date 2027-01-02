import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { exportDownload, type ExportFile } from "./export";
import {
  checkReferences,
  dropForeignPictures,
  dropOrphanLinks,
  exportText,
  fillScheduleFrom,
  ownFileRows,
  parseExport,
} from "./restore-file";
import { EXPORT_FORMAT, EXPORT_SCHEMA_VERSION, EXPORT_TABLES } from "./tables";

/** D-10, D-11: reading export files, no database. */
const file = (over: Partial<ExportFile> = {}): ExportFile => ({
  format: EXPORT_FORMAT,
  schemaVersion: EXPORT_SCHEMA_VERSION,
  exportedAt: "2026-12-22T00:00:00.000Z",
  settings: {},
  tables: Object.fromEntries(EXPORT_TABLES.map((t) => [t.table, []])),
  ...over,
});
const bytes = (text: string) => new TextEncoder().encode(text);

describe("unpacking", () => {
  it("reads plain JSON and gzip, whatever the file is called", async () => {
    expect(await exportText(bytes('{"a":1}'))).toBe('{"a":1}');
    expect(await exportText(gzipSync('{"a":1}'))).toBe('{"a":1}');
  });

  it("stops a file that unpacks past the limit", async () => {
    const bomb = gzipSync(Buffer.alloc(2_000_000));
    expect(bomb.byteLength).toBeLessThan(5_000);
    await expect(exportText(bomb, 1_000_000)).rejects.toMatchObject({ code: "PAYLOAD_TOO_LARGE" });
  });

  it("names a damaged or binary file", async () => {
    const cut = gzipSync("x".repeat(1_000)).subarray(0, 15);
    await expect(exportText(cut)).rejects.toMatchObject({ code: "IMPORT_INVALID_FORMAT" });
    await expect(exportText(new Uint8Array([0xff, 0xfe, 0xfd]))).rejects.toMatchObject({
      code: "IMPORT_INVALID_FORMAT",
    });
  });
});

describe("the download", () => {
  it("is plain JSON while small and gzip from the limit on; both read back", async () => {
    const small = await exportDownload(file());
    expect(small.extension).toBe("json");
    const large = await exportDownload(file(), 10);
    expect(large).toMatchObject({ extension: "json.gz", contentType: "application/gzip" });
    for (const { body } of [small, large]) {
      expect(parseExport(await exportText(body))).toEqual(file());
    }
  });
});

describe("versions", () => {
  it("takes exports from the earlier compatible versions, and no others", () => {
    for (const schemaVersion of [
      "202612112100_autopilot_r2a",
      "202612172330_session_kind",
      "202612180130_push_kind",
      "202612221930_trust_fixes",
      "202612301330_inbox_source",
      "202612310100_goal_start_value",
      "202612311200_library_notes",
      "202701021830_decision_outcome",
      EXPORT_SCHEMA_VERSION,
    ]) {
      expect(parseExport(JSON.stringify(file({ schemaVersion }))).schemaVersion).toBe(
        schemaVersion,
      );
    }
    for (const schemaVersion of ["202612112000_contract", "203001010000_future"]) {
      expect(() => parseExport(JSON.stringify(file({ schemaVersion })))).toThrow(/can't read/);
    }
  });

  it("refuses a file with a table missing that its version had", () => {
    const { tasks: _tasks, ...rest } = file().tables;
    void _tasks;
    expect(() =>
      parseExport(JSON.stringify(file({ schemaVersion: "202612180130_push_kind", tables: rest }))),
    ).toThrow(/tables don't match/);
  });

  it("counts an older medicine from the day it was added, never as null", () => {
    const old = { id: "m1", createdAt: "2026-12-01T00:00:00.000Z" };
    const current = { ...old, scheduleFrom: "2026-12-20T00:00:00.000Z" };
    const rows: Array<Record<string, unknown>> = [{ ...old }, { ...current }];
    fillScheduleFrom(rows);
    expect(rows.map((r) => r.scheduleFrom)).toEqual([old.createdAt, current.scheduleFrom]);
  });
});

describe("links (FR-LNK-03)", () => {
  it("drops a link to an item the file doesn't hold, and keeps journal days", () => {
    const { tables } = file();
    tables.notes = [{ id: "n1" }];
    tables.projects = [{ id: "p1" }];
    const link = (id: string, fromType: string, fromId: string, toType: string, toId: string) => ({
      id,
      fromType,
      fromId,
      toType,
      toId,
    });
    tables.links = [
      link("ok", "note", "n1", "project", "p1"),
      link("day", "journal", "2027-01-02", "note", "n1"),
      link("gone", "note", "n1", "project", "p2"),
      link("no-day", "journal", "someday", "note", "n1"),
      link("no-kind", "habit", "h1", "note", "n1"),
    ];
    dropOrphanLinks(tables);
    expect(tables.links.map((l) => l.id)).toEqual(["ok", "day"]);
  });

  it("reads an export made before links existed", () => {
    const { links: _links, ...tables } = file().tables;
    void _links;
    const old = file({ schemaVersion: "202612311200_library_notes", tables });
    expect(parseExport(JSON.stringify(old)).tables.links).toEqual([]);
  });
});

describe("references and pictures", () => {
  it("refuses a row that points outside the file", () => {
    const { tables } = file();
    tables.tasks = [{ id: "t1", projectId: "elsewhere" }];
    expect(() => checkReferences(tables)).toThrow(/isn't in the file/);
  });

  it("leaves out pictures stored under another account and counts them", () => {
    const rows: Array<Record<string, unknown>> = [
      { id: "v1", imagePath: "me/vision/a" },
      { id: "v2", imagePath: "someone/vision/b" },
      { id: "v3", imagePath: null },
      { id: "v4", imagePath: "me/vision/../../someone/vision/b" },
    ];
    expect(dropForeignPictures(rows, "me")).toBe(2);
    expect(rows.map((r) => r.imagePath)).toEqual(["me/vision/a", null, null, null]);
  });

  it("keeps a file record only for a file in the owner's own folder", () => {
    const id = "0b9c1c1e-1f57-4d0a-9a54-3f6a8c1d2e3f";
    const rows = [
      { id: "a1", path: `me/files/${id}` },
      { id: "a2", path: `someone/files/${id}` },
      { id: "a3", path: `me/files/../../someone/files/${id}` },
      { id: "a4" },
    ];
    expect(ownFileRows(rows, "me").map((r) => r.id)).toEqual(["a1"]);
  });

  it("reads an export from before attachments as having none", () => {
    const { attachments: _attachments, ...tables } = file().tables;
    void _attachments;
    const old = file({ schemaVersion: "202612311200_library_notes", tables });
    expect(parseExport(JSON.stringify(old)).tables.attachments).toEqual([]);
  });
});
