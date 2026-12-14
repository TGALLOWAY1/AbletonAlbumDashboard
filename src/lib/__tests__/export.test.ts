import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildExportDocument,
  collectFiles,
  EXPORT_PAGE_SIZE,
  EXPORT_TABLES,
  exportFilename,
  FILE_COLUMNS,
} from "@/lib/export/manifest";

// The export is the safety net, so the thing to hold is that it is whole:
// every table is in it, a failed read fails it rather than thinning it, and
// it is behind the same door as everything else.

const REPO_ROOT = path.resolve(__dirname, "../../..");

function source(file: string) {
  return readFileSync(path.join(REPO_ROOT, file), "utf8");
}

/** The code alone — comments explain the rules and so name them. */
function code(file: string) {
  return source(file)
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
}

/** Every table the typed client knows, with its columns, read off the types file. */
function typedTables(): Map<string, string[]> {
  const types = source("src/lib/database.types.ts");
  const block = types.slice(types.indexOf("Tables: {"), types.indexOf("Views: {"));
  const tables = new Map<string, string[]>();
  for (const m of block.matchAll(/\n {6}(\w+): \{\n {8}Row: \{\n([\s\S]*?)\n {8}\};/g)) {
    tables.set(
      m[1],
      m[2].split("\n").map((line) => line.trim().split(":")[0].replace("?", "")),
    );
  }
  return tables;
}

// ---------------------------------------------------------------------------
// A stand-in for the data client: tables of rows, queried the way readExport
// queries them, recording what was asked.
// ---------------------------------------------------------------------------
type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({
  tables: new Map<string, Record<string, unknown>[]>(),
  errors: new Map<string, { code?: string; message: string }>(),
  calls: [] as { table: string; eq: [string, string][]; order: string[]; range: [number, number] }[],
}));

vi.mock("@/lib/supabase/server", () => ({
  getServerSupabase: () => ({
    from: (table: string) => ({
      select: () => {
        const call = { table, eq: [] as [string, string][], order: [] as string[], range: [0, 0] as [number, number] };
        const query = {
          eq(column: string, value: string) {
            call.eq.push([column, value]);
            return query;
          },
          order(column: string) {
            call.order.push(column);
            return query;
          },
          range(from: number, to: number) {
            call.range = [from, to];
            db.calls.push(call);
            const error = db.errors.get(table);
            if (error) return Promise.resolve({ data: null, error });
            let rows = db.tables.get(table) ?? [];
            for (const [column, value] of call.eq) rows = rows.filter((r) => r[column] === value);
            return Promise.resolve({ data: rows.slice(from, to + 1), error: null });
          },
        };
        return query;
      },
    }),
  }),
}));
vi.mock("@/lib/owner", () => ({ OWNER_ID: "owner-1" }));

import { ExportReadError, readExport } from "@/lib/data/export";

beforeEach(() => {
  db.tables.clear();
  db.errors.clear();
  db.calls.length = 0;
});

describe("the export names every table", () => {
  const typed = typedTables();

  it("reads the types file at all", () => {
    expect(typed.size).toBeGreaterThan(30);
    expect(typed.has("tracks")).toBe(true);
  });

  it("covers every table the app has, once", () => {
    const listed = EXPORT_TABLES.map((t) => t.table as string);
    expect(new Set(listed).size).toBe(listed.length);
    expect([...listed].sort()).toEqual([...typed.keys()].sort());
  });

  it("orders each by columns it really has", () => {
    for (const spec of EXPORT_TABLES) {
      expect(spec.key.length, spec.table).toBeGreaterThan(0);
      for (const column of spec.key) {
        expect(typed.get(spec.table), `${spec.table}.${column}`).toContain(column);
      }
    }
  });

  it("filters by owner exactly where there is an owner to filter by", () => {
    for (const spec of EXPORT_TABLES) {
      const hasOwner = typed.get(spec.table)?.includes("owner_id") ?? false;
      // `actions.owner_id` is null on a track's tasks: filtering would drop them.
      if (spec.table === "actions") expect(spec.owner).toBe(false);
      else expect(spec.owner, spec.table).toBe(hasOwner);
    }
  });

  it("names file columns that exist, on tables it exports", () => {
    for (const file of FILE_COLUMNS) {
      expect(typed.get(file.table), `${file.table}.${file.column}`).toContain(file.column);
      // A path needs its bucket; a URL column carries its own address.
      expect(file.column.endsWith("_url") ? file.bucket === null : file.bucket !== null).toBe(true);
    }
  });
});

describe("the list of stored files", () => {
  it("is one entry per non-empty file column, with the row it belongs to", () => {
    const files = collectFiles({
      track_versions: [
        { id: "v1", storage_path: "t1/bounce.wav" },
        { id: "v2", storage_path: null },
        { id: "v3", storage_path: "  " },
      ],
      tracks: [{ id: "t1", cover_image_url: "https://x.test/cover.png" }, { id: "t2", cover_image_url: "" }],
    });
    expect(files).toEqual([
      { kind: "audio", table: "track_versions", column: "storage_path", row: { id: "v1" }, bucket: "track-audio", path: "t1/bounce.wav" },
      { kind: "image", table: "tracks", column: "cover_image_url", row: { id: "t1" }, url: "https://x.test/cover.png" },
    ]);
  });

  it("is empty for an empty library", () => {
    expect(collectFiles({})).toEqual([]);
  });
});

describe("the export document", () => {
  const now = new Date("2026-12-14T09:10:43.104Z");

  it("counts what it holds and names what it could not", () => {
    const doc = buildExportDocument({
      tables: { tracks: [{ id: "t1" }, { id: "t2" }], albums: [] },
      missing: ["track_export_checks", "export_checks"],
      now,
    });
    expect(doc.app).toBe("finish-five");
    expect(doc.exported_at).toBe("2026-12-14T09:10:43.104Z");
    expect(doc.counts).toEqual({ albums: 0, tracks: 2 });
    expect(doc.missing_tables).toEqual(["export_checks", "track_export_checks"]);
    expect(doc.about).toMatch(/not inside this file/);
  });

  it("is named by date", () => {
    expect(exportFilename(now)).toBe("finish-five-export-2026-12-14.json");
  });
});

describe("reading the export", () => {
  it("reads every table, a page at a time, over a total order", async () => {
    const many: Row[] = Array.from({ length: EXPORT_PAGE_SIZE * 2 + 5 }, (_, i) => ({ id: `s${i}` }));
    db.tables.set("sessions", many);
    db.tables.set("tracks", [
      { id: "t1", owner_id: "owner-1" },
      { id: "t2", owner_id: "someone-else" },
    ]);

    const doc = await readExport(new Date("2026-12-14T00:00:00Z"));

    expect(Object.keys(doc.tables).sort()).toEqual(EXPORT_TABLES.map((t) => t.table).sort());
    // Three pages, none skipped and none repeated.
    expect(doc.tables.sessions).toHaveLength(many.length);
    expect(new Set(doc.tables.sessions?.map((r) => r.id)).size).toBe(many.length);
    const pages = db.calls.filter((c) => c.table === "sessions").map((c) => c.range);
    expect(pages).toEqual([
      [0, EXPORT_PAGE_SIZE - 1],
      [EXPORT_PAGE_SIZE, EXPORT_PAGE_SIZE * 2 - 1],
      [EXPORT_PAGE_SIZE * 2, EXPORT_PAGE_SIZE * 3 - 1],
    ]);
    // Only the owner's rows where there is an owner column.
    expect(doc.tables.tracks).toEqual([{ id: "t1", owner_id: "owner-1" }]);
    for (const call of db.calls) {
      const spec = EXPORT_TABLES.find((t) => t.table === call.table)!;
      expect(call.order, call.table).toEqual([...spec.key]);
      expect(call.eq, call.table).toEqual(spec.owner ? [["owner_id", "owner-1"]] : []);
    }
    expect(doc.missing_tables).toEqual([]);
  });

  it("lists a table the database does not have yet instead of failing", async () => {
    db.errors.set("track_export_checks", { code: "PGRST205", message: "not found" });
    db.errors.set("export_checks", { code: "42P01", message: "does not exist" });
    const doc = await readExport();
    expect(doc.missing_tables).toEqual(["export_checks", "track_export_checks"]);
    expect(doc.tables.export_checks).toBeUndefined();
    expect(doc.counts.export_checks).toBeUndefined();
    expect(doc.tables.tracks).toEqual([]);
  });

  it("fails whole on any other error — never a thinner file", async () => {
    db.errors.set("sessions", { code: "57014", message: "statement timeout" });
    await expect(readExport()).rejects.toBeInstanceOf(ExportReadError);
    await expect(readExport()).rejects.toMatchObject({ table: "sessions" });
  });
});

describe("the download", () => {
  const route = code("src/app/api/export/route.ts");

  it("refuses a locked request before reading anything", () => {
    expect(route).toMatch(/if \(\(await getAccess\(\)\) === "locked"\) \{\s*return new Response\([^;]*status: 401/);
    expect(route.indexOf('=== "locked"')).toBeLessThan(route.indexOf("readExport("));
  });

  it("is never cached and never a partial file", () => {
    expect(route.match(/"Cache-Control": "no-store"/g)?.length).toBe(3);
    expect(route).toContain("status: 500");
    expect(route).toContain('export const dynamic = "force-dynamic"');
  });

  it("is not a public path", () => {
    const config = code("src/lib/auth/config.ts");
    const publicPaths = config.slice(config.indexOf("const PUBLIC_PATHS"), config.indexOf("]);", config.indexOf("const PUBLIC_PATHS")));
    expect(publicPaths).not.toContain("/api");
  });

  it("is fetched and then saved, so an error is not saved as a backup", () => {
    const button = code("src/components/settings/export-data-button.tsx");
    expect(button).toContain('fetch("/api/export"');
    expect(button.indexOf("if (!res.ok)")).toBeLessThan(button.indexOf("createObjectURL"));
    // A redirect to the sign-in page is a 200 too, and is not a backup either.
    expect(button).toMatch(/if \(res\.redirected \|\| !\(res\.headers\.get\("Content-Type"\) \?\? ""\)\.includes\("application\/json"\)\)/);
    expect(button.indexOf("res.redirected")).toBeLessThan(button.indexOf("createObjectURL"));
    expect(button).toContain("toast(");
    expect(code("src/app/settings/page.tsx")).toContain("<ExportDataButton />");
  });
});
