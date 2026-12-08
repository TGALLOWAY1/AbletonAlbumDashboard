import { getServerSupabase } from "@/lib/supabase/server";
import { isMissingTable } from "@/lib/migration-errors";
import { referenceSectionFromRow, type ReferenceSection } from "@/lib/reference";

let warned = false;

/**
 * A track's reference structure, in order (migration 0041). A database
 * without the table has no reference mapped — an empty list, named once —
 * and any other failure is thrown.
 */
export async function getReferenceSections(trackId: string): Promise<ReferenceSection[]> {
  const { data, error } = await getServerSupabase()
    .from("track_reference_sections")
    .select("*")
    .eq("track_id", trackId)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });
  if (error) {
    if (isMissingTable(error)) {
      if (!warned) {
        warned = true;
        console.warn(
          "[reference] track_reference_sections is missing — apply supabase/" +
            "migrations/0041_production_workflows.sql to map reference structures.",
        );
      }
      return [];
    }
    throw error;
  }
  return (data ?? []).map(referenceSectionFromRow);
}
