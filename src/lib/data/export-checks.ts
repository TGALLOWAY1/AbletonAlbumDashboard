import { cache } from "react";
import { getServerSupabase } from "@/lib/supabase/server";
import { OWNER_ID } from "@/lib/owner";
import { isMissingTable } from "@/lib/migration-errors";
import { readExportChecks, type ExportCheck } from "@/lib/export-checks";

/**
 * Reads for migration 0044: the export checklist and each song's ticks.
 *
 * Both degrade the same way on a database without the file — the built-in
 * list, nothing ticked — and name it once. Any other failure is thrown for
 * the page's or the widget's boundary: "nothing ticked" over real ticks
 * would be a wrong answer, not a missing one.
 */
let warned = false;
function warnMissing() {
  if (warned) return;
  warned = true;
  console.warn(
    "[export-checks] export_checks / track_export_checks are missing — the " +
      "finish line shows the built-in checklist and ticks cannot be saved. " +
      "Apply supabase/migrations/0044_export_checks.sql.",
  );
}

export type ExportCheckList = { checks: ExportCheck[]; custom: boolean };

/** The user's checklist; the built-in seven until they write their own. */
export async function getExportCheckList(): Promise<ExportCheckList> {
  const { data, error } = await getServerSupabase()
    .from("export_checks")
    .select("key, label, sort_order")
    .eq("owner_id", OWNER_ID)
    .order("sort_order", { ascending: true });
  if (error) {
    if (isMissingTable(error)) {
      warnMissing();
      return readExportChecks(null);
    }
    throw error;
  }
  return readExportChecks(data);
}

/**
 * One read per request however many fetchers ask: every track read lays the
 * same list over its own ticks (`attachDetails`).
 */
export const getExportCheckListCached = cache(getExportCheckList);

export type ExportTickRow = {
  track_id: string;
  check_key: string;
  checked_at: string | null;
};

/** The rows of a `track_export_checks` read, or none without the table. */
export function exportTickRowsOrMissing(res: {
  data: ExportTickRow[] | null;
  error: unknown;
}): ExportTickRow[] {
  if (!res.error) return res.data ?? [];
  if (isMissingTable(res.error)) {
    warnMissing();
    return [];
  }
  throw res.error;
}
