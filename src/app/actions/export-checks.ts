"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getServerSupabase } from "@/lib/supabase/server";
import { logSupabaseError } from "@/lib/supabase/log-error";
import { OWNER_ID } from "@/lib/owner";
import { isMissingTable, MIGRATION_0044_MISSING_MESSAGE } from "@/lib/migration-errors";
import {
  isExportCheckKey,
  saveExportChecksSchema,
  toStoredExportChecks,
  type SaveExportChecksInput,
} from "@/lib/export-checks";
import { revalidateTrackSurfaces } from "@/lib/revalidate-track";
import { finishHref } from "@/lib/track-links";

/**
 * Writes for the export checklist (migration 0044): ticking a check on a
 * song, and rewriting the list itself.
 *
 * Every action returns `{ error }` rather than throwing, for the reason the
 * other finish actions give — React replaces the message of anything a
 * server action throws, and "run 0044" is the one thing these most need to
 * be able to say.
 */
export type ExportCheckResult = { error: string | null };

const OK: ExportCheckResult = { error: null };

function fail(context: string, error: unknown, fallback: string): ExportCheckResult {
  if (isMissingTable(error)) return { error: MIGRATION_0044_MISSING_MESSAGE };
  logSupabaseError(context, error);
  return { error: fallback };
}

/** Ticks reach their owner through the track. */
async function ownsTrack(trackId: string): Promise<boolean> {
  const { data, error } = await getServerSupabase()
    .from("tracks")
    .select("id")
    .eq("owner_id", OWNER_ID)
    .eq("id", trackId)
    .maybeSingle();
  if (error) throw error;
  return data != null;
}

/**
 * Tick or untick one check on one song. A tick is a row and unticking
 * deletes it, so doing either twice is harmless.
 */
export async function setExportCheck(
  trackId: string,
  checkKey: string,
  checked: boolean,
): Promise<ExportCheckResult> {
  const parsed = z
    .object({ trackId: z.string().uuid(), checked: z.boolean() })
    .safeParse({ trackId, checked });
  if (!parsed.success || !isExportCheckKey(checkKey)) {
    return { error: "That check could not be found." };
  }

  try {
    if (!(await ownsTrack(parsed.data.trackId))) {
      return { error: "Track not found, or the update was blocked." };
    }
    const table = getServerSupabase().from("track_export_checks");
    const { error } = parsed.data.checked
      ? await table.upsert(
          {
            track_id: parsed.data.trackId,
            check_key: checkKey,
            checked_at: new Date().toISOString(),
          },
          { onConflict: "track_id,check_key" },
        )
      : await table.delete().eq("track_id", parsed.data.trackId).eq("check_key", checkKey);
    if (error) throw error;
  } catch (e) {
    return fail("[setExportCheck]", e, "Could not save that check. Please try again.");
  }

  revalidateTrackSurfaces(parsed.data.trackId);
  revalidatePath(finishHref(parsed.data.trackId));
  return OK;
}

/** Every page that prints a song's checklist: all of them sit under /tracks, or are the dashboard. */
function revalidateList() {
  revalidatePath("/tracks", "layout");
  revalidatePath("/m", "layout");
  revalidatePath("/focus", "layout");
  revalidatePath("/");
}

/**
 * Replace the user's checklist. Delete-then-insert rather than an upsert:
 * the list is at most twenty rows and always saved whole. A check that kept
 * its key keeps its ticks on every song; one that was removed leaves its
 * ticks where they are, unread, in case it comes back.
 */
export async function saveExportChecks(items: SaveExportChecksInput): Promise<ExportCheckResult> {
  const parsed = saveExportChecksSchema.safeParse(items);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "That list could not be saved." };
  }
  const rows = toStoredExportChecks(parsed.data);
  const supabase = getServerSupabase();

  try {
    const cleared = await supabase.from("export_checks").delete().eq("owner_id", OWNER_ID);
    if (cleared.error) throw cleared.error;
    const { error } = await supabase.from("export_checks").insert(
      rows.map((row, index) => ({
        owner_id: OWNER_ID,
        key: row.key,
        label: row.label,
        sort_order: index,
      })),
    );
    if (error) throw error;
  } catch (e) {
    return fail("[saveExportChecks]", e, "Could not save the checklist. Please try again.");
  }

  revalidateList();
  return OK;
}

/** Back to the built-in list: no rows means the defaults. Ticks are kept. */
export async function resetExportChecks(): Promise<ExportCheckResult> {
  try {
    const { error } = await getServerSupabase()
      .from("export_checks")
      .delete()
      .eq("owner_id", OWNER_ID);
    if (error) throw error;
  } catch (e) {
    return fail("[resetExportChecks]", e, "Could not reset the checklist. Please try again.");
  }

  revalidateList();
  return OK;
}
