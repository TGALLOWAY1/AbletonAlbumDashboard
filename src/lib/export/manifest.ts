import type { Database } from "@/lib/database.types";

/**
 * What "export everything" means, as data.
 *
 * The export is the safety net: one JSON file holding every row the app
 * stores, so a year of sessions is not hostage to one hosted database. This
 * file is the list of what goes in it, kept apart from the code that reads it
 * so the list can be checked — `export.test.ts` reads `database.types.ts` and
 * fails when a table exists that this list does not name. A new table cannot
 * be forgotten quietly.
 *
 * The file holds rows, not media. Audio and images live in Storage and would
 * make a single download enormous; instead every column that points at a
 * stored file is named in `FILE_COLUMNS`, and the export carries a flat list
 * of where each one is.
 */

export type ExportTableName = keyof Database["public"]["Tables"];

export type ExportTable = {
  table: ExportTableName;
  /**
   * The primary key, in order. Rows are read a page at a time, and paging is
   * only stable over a total order — without one a row could be skipped or
   * read twice between pages.
   */
  key: readonly string[];
  /**
   * Whether the table has an `owner_id` to filter on. The rest hang off a
   * row that does (a track's sections, a session's activities) or, like
   * `sessions` and `actions`, have never carried a non-null owner on every
   * row; this is a one-owner database and those are read whole.
   */
  owner: boolean;
};

export const EXPORT_TABLES: readonly ExportTable[] = [
  // The library.
  { table: "albums", key: ["id"], owner: true },
  { table: "tracks", key: ["id"], owner: true },
  { table: "track_stages", key: ["track_id", "stage_key"], owner: false },
  { table: "track_estimates", key: ["id"], owner: false },
  { table: "track_sections", key: ["id"], owner: false },
  { table: "track_reference_sections", key: ["id"], owner: false },
  { table: "track_palette_items", key: ["id"], owner: false },
  { table: "track_versions", key: ["id"], owner: false },
  { table: "track_listens", key: ["id"], owner: false },
  { table: "track_observations", key: ["id"], owner: false },
  { table: "track_parked_ideas", key: ["id"], owner: false },
  { table: "track_finishing_steps", key: ["track_id", "step_key"], owner: false },
  { table: "track_step_notes", key: ["id"], owner: false },
  { table: "track_variations", key: ["id"], owner: false },
  { table: "track_variation_steps", key: ["variation_id", "step_key"], owner: false },
  { table: "track_export_checks", key: ["track_id", "check_key"], owner: false },
  { table: "export_checks", key: ["id"], owner: true },
  { table: "quick_capture_tags", key: ["id"], owner: true },
  // Tasks and sessions.
  { table: "actions", key: ["id"], owner: false },
  { table: "session_types", key: ["id"], owner: true },
  { table: "sessions", key: ["id"], owner: false },
  { table: "session_activities", key: ["id"], owner: false },
  { table: "session_todos", key: ["id"], owner: false },
  { table: "session_recurrences", key: ["id"], owner: true },
  { table: "weekly_reviews", key: ["owner_id", "week_start"], owner: true },
  // Session starters.
  { table: "session_templates", key: ["id"], owner: true },
  { table: "session_template_todos", key: ["id"], owner: false },
  { table: "session_starter_media", key: ["id"], owner: true },
  // Suno.
  { table: "suno_experiments", key: ["id"], owner: true },
  { table: "suno_candidates", key: ["id"], owner: false },
  // The sound library.
  { table: "library_presets", key: ["id"], owner: true },
  { table: "library_loop_stacks", key: ["id"], owner: true },
  { table: "library_collections", key: ["id"], owner: true },
  { table: "library_collection_items", key: ["id"], owner: false },
  // Resources.
  { table: "resources", key: ["id"], owner: true },
  { table: "resource_category_order", key: ["owner_id", "category_id"], owner: true },
  // Layouts.
  { table: "dashboard_layouts", key: ["id"], owner: true },
  { table: "pad_layouts", key: ["id"], owner: true },
];

export type FileColumn = {
  table: ExportTableName;
  column: string;
  /** What the file is, for someone reading the list. */
  kind: "audio" | "image" | "document";
  /**
   * The Storage bucket a path is in. Null for a column that holds a whole
   * URL (covers and artwork are stored as their public address).
   */
  bucket: string | null;
};

/** Every column that points at a file in Storage. */
export const FILE_COLUMNS: readonly FileColumn[] = [
  { table: "track_versions", column: "storage_path", kind: "audio", bucket: "track-audio" },
  { table: "tracks", column: "cover_image_url", kind: "image", bucket: null },
  { table: "albums", column: "cover_image_url", kind: "image", bucket: null },
  { table: "track_step_notes", column: "image_path", kind: "image", bucket: "track-images" },
  { table: "resources", column: "storage_path", kind: "document", bucket: "resource-files" },
  { table: "resources", column: "thumbnail_url", kind: "image", bucket: null },
  { table: "library_presets", column: "preview_path", kind: "audio", bucket: "library-previews" },
  { table: "library_presets", column: "artwork_url", kind: "image", bucket: null },
  { table: "library_loop_stacks", column: "preview_path", kind: "audio", bucket: "library-previews" },
  { table: "library_loop_stacks", column: "artwork_url", kind: "image", bucket: null },
  { table: "library_collections", column: "artwork_url", kind: "image", bucket: null },
  { table: "session_starter_media", column: "storage_path", kind: "image", bucket: "session-starter-visuals" },
];

export type ExportRow = Record<string, unknown>;

export type ExportFile = {
  kind: FileColumn["kind"];
  table: ExportTableName;
  column: string;
  /** The row the file belongs to, by primary key. */
  row: Record<string, unknown>;
  /** Present for a path in a bucket. */
  bucket?: string;
  path?: string;
  /** Present for a column that stores a whole address. */
  url?: string;
};

const keyByTable = new Map(EXPORT_TABLES.map((t) => [t.table, t.key]));

/**
 * The stored files the rows point at: one entry per non-empty file column.
 * Derived from the rows already read, so the list and the tables in one
 * export can never disagree.
 */
export function collectFiles(tables: Partial<Record<ExportTableName, ExportRow[]>>): ExportFile[] {
  const files: ExportFile[] = [];
  for (const spec of FILE_COLUMNS) {
    const key = keyByTable.get(spec.table) ?? ["id"];
    for (const row of tables[spec.table] ?? []) {
      const value = row[spec.column];
      if (typeof value !== "string" || value.trim() === "") continue;
      const id = Object.fromEntries(key.map((k) => [k, row[k]]));
      files.push(
        spec.bucket
          ? { kind: spec.kind, table: spec.table, column: spec.column, row: id, bucket: spec.bucket, path: value }
          : { kind: spec.kind, table: spec.table, column: spec.column, row: id, url: value },
      );
    }
  }
  return files;
}

/** Bumped when the shape of the document changes. */
export const EXPORT_FORMAT = 1;

export type ExportDocument = {
  app: "finish-five";
  format: number;
  exported_at: string;
  /** How to read the file, for whoever opens it in a year. */
  about: string;
  counts: Record<string, number>;
  /**
   * Tables this build knows about that the database does not have yet (a
   * migration not applied). Named, so an export that lacks them does not
   * look complete.
   */
  missing_tables: string[];
  tables: Partial<Record<ExportTableName, ExportRow[]>>;
  files: ExportFile[];
};

export function buildExportDocument({
  tables,
  missing,
  now,
}: {
  tables: Partial<Record<ExportTableName, ExportRow[]>>;
  missing: string[];
  now: Date;
}): ExportDocument {
  const counts: Record<string, number> = {};
  for (const { table } of EXPORT_TABLES) {
    const rows = tables[table];
    if (rows) counts[table] = rows.length;
  }
  return {
    app: "finish-five",
    format: EXPORT_FORMAT,
    exported_at: now.toISOString(),
    about:
      "Every row Finish Five stores, one array per database table under `tables`. " +
      "Audio, images and PDFs are not inside this file: `files` lists where each one is kept " +
      "(a Storage bucket and path, or a full address).",
    counts,
    missing_tables: [...missing].sort(),
    tables,
    files: collectFiles(tables),
  };
}

/** `finish-five-export-2026-12-14.json` — the UTC date, so it sorts. */
export function exportFilename(now: Date): string {
  return `finish-five-export-${now.toISOString().slice(0, 10)}.json`;
}

/** Rows per request. PostgREST caps a response; pages stay under the cap. */
export const EXPORT_PAGE_SIZE = 1000;
