import { getServerSupabase } from "@/lib/supabase/server";
import { logSupabaseError } from "@/lib/supabase/log-error";
import { OWNER_ID } from "@/lib/owner";
import { isMissingTable } from "@/lib/migration-errors";
import { readPadLayout, type SavedPadLayout } from "@/lib/pad-layout/layout";

/**
 * How the read of saved pad layouts went — the three outcomes the dashboard's
 * `getDashboardLayouts` distinguishes, for the same reasons:
 *
 *   ok        rows read (possibly none — the page opens on an unsaved layout).
 *   missing   migration 0039 is not applied. The designer still works as a
 *             scratchpad with JSON export; saving explains which file to run.
 *   failed    the read errored for some other reason. The designer still
 *             opens, but saving is off: what is stored is unknown.
 */
export type PadLayoutsStatus = "ok" | "missing" | "failed";

let warnedMissing = false;

/** Every pad layout this owner has saved. Degrades rather than throws. */
export async function getPadLayouts(): Promise<{
  layouts: SavedPadLayout[];
  status: PadLayoutsStatus;
}> {
  let result;
  try {
    result = await getServerSupabase()
      .from("pad_layouts")
      .select("id, name, layout, updated_at")
      .eq("owner_id", OWNER_ID)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true });
  } catch (e) {
    logSupabaseError("getPadLayouts", e);
    return { layouts: [], status: "failed" };
  }

  if (result.error) {
    if (isMissingTable(result.error)) {
      if (!warnedMissing) {
        warnedMissing = true;
        console.warn(
          "[pad-layouts] pad_layouts is missing — the designer is open but " +
            "cannot save. Apply supabase/migrations/0039_pad_layouts.sql.",
        );
      }
      return { layouts: [], status: "missing" };
    }
    logSupabaseError("getPadLayouts", result.error);
    return { layouts: [], status: "failed" };
  }

  return {
    status: "ok",
    layouts: (result.data ?? []).map((row) => ({
      id: row.id,
      name: row.name,
      layout: readPadLayout(row.layout).layout,
      updatedAt: row.updated_at,
    })),
  };
}
