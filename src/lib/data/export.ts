import { getServerSupabase } from "@/lib/supabase/server";
import { OWNER_ID } from "@/lib/owner";
import { isMissingTable } from "@/lib/migration-errors";
import {
  buildExportDocument,
  EXPORT_PAGE_SIZE,
  EXPORT_TABLES,
  type ExportDocument,
  type ExportRow,
  type ExportTable,
  type ExportTableName,
} from "@/lib/export/manifest";

/** The table that could not be read, for the route's error message. */
export class ExportReadError extends Error {
  constructor(
    public readonly table: string,
    cause: unknown,
  ) {
    super(`Could not read ${table}.`);
    this.cause = cause;
  }
}

type PageResult = { data: ExportRow[] | null; error: { code?: string; message: string } | null };

/**
 * The manifest names tables as data, which the typed client cannot follow
 * through its per-table overloads — so this one function talks to it
 * untyped. Every name still comes from `keyof Tables`.
 */
type LooseQuery = PromiseLike<PageResult> & {
  eq(column: string, value: string): LooseQuery;
  order(column: string, options: { ascending: boolean }): LooseQuery;
  range(from: number, to: number): LooseQuery;
};
type LooseClient = { from(table: string): { select(columns: string): LooseQuery } };

async function readTable(spec: ExportTable): Promise<ExportRow[] | "missing"> {
  const supabase = getServerSupabase() as unknown as LooseClient;
  const rows: ExportRow[] = [];
  for (let from = 0; ; from += EXPORT_PAGE_SIZE) {
    let query = supabase.from(spec.table).select("*");
    if (spec.owner) query = query.eq("owner_id", OWNER_ID);
    for (const column of spec.key) query = query.order(column, { ascending: true });
    const { data, error } = await query.range(from, from + EXPORT_PAGE_SIZE - 1);
    if (error) {
      if (isMissingTable(error)) return "missing";
      throw new ExportReadError(spec.table, error);
    }
    const page = data ?? [];
    rows.push(...page);
    if (page.length < EXPORT_PAGE_SIZE) return rows;
  }
}

/**
 * Read every table in the manifest into one document.
 *
 * **A failed read fails the export.** The one thing a backup must not do is
 * look complete when it is not, so a table that errors throws
 * (`ExportReadError`) rather than being left out. The single exception is a
 * table the database does not have yet — a migration not applied — which
 * cannot hold data and is listed under `missing_tables` instead.
 *
 * Tables are read a few at a time: the whole set at once is forty requests
 * in one burst, and one after another makes a large library wait.
 */
export async function readExport(now: Date = new Date()): Promise<ExportDocument> {
  const tables: Partial<Record<ExportTableName, ExportRow[]>> = {};
  const missing: string[] = [];
  const BATCH = 6;
  for (let i = 0; i < EXPORT_TABLES.length; i += BATCH) {
    const batch = EXPORT_TABLES.slice(i, i + BATCH);
    const results = await Promise.all(batch.map(readTable));
    batch.forEach((spec, index) => {
      const result = results[index];
      if (result === "missing") missing.push(spec.table);
      else tables[spec.table] = result;
    });
  }
  return buildExportDocument({ tables, missing, now });
}
