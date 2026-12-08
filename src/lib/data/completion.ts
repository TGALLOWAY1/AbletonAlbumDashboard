import { cache } from "react";
import { getServerSupabase } from "@/lib/supabase/server";
import { isMissingTable } from "@/lib/migration-errors";
import { parkedIdeaFromRow, type ParkedIdea } from "@/lib/completion";

let warned = false;

/**
 * A track's parking lot, newest first.
 *
 * Without migration 0043 there is no table and so no parked ideas: that
 * reads as an empty lot (with one warning naming the file), because nothing
 * can have been parked. Any other failure throws for the page's boundary.
 */
export async function getParkedIdeas(trackId: string): Promise<ParkedIdea[]> {
  const { data, error } = await getServerSupabase()
    .from("track_parked_ideas")
    .select("*")
    .eq("track_id", trackId)
    .order("created_at", { ascending: false });
  if (error) {
    if (isMissingTable(error)) {
      if (!warned) {
        warned = true;
        console.warn(
          "[completion] track_parked_ideas is missing — the parking lot is empty and " +
            "cannot be saved to. Apply supabase/migrations/0043_completion_system.sql.",
        );
      }
      return [];
    }
    throw error;
  }
  return (data ?? []).map(parkedIdeaFromRow);
}

export const getParkedIdeasCached = cache(getParkedIdeas);
