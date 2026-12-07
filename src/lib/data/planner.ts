import { cache } from "react";
import { getServerSupabase } from "@/lib/supabase/server";
import { getListeningForTracksCached, getObservationsCached } from "@/lib/data/listening";
import { getOpenActionsForTrack } from "@/lib/data/tracks";
import { pendingObservations } from "@/lib/observations";
import { toPlannerTrack, type PlannerTrack } from "@/lib/session-planner";
import type { ActionRow, TrackWithDetails } from "@/lib/types";

/**
 * What the session planner and the stage workspace need beyond a track's
 * details: its whole open task list (details carry only the first row),
 * whether it has a bounce to listen to, when it was last heard, and how many
 * listening observations are still undecided.
 *
 * Wrapped in `cache()` so the dashboard's planner and workspace widgets,
 * which both follow the selected track, share one pair of reads per request.
 * A failed read throws, for the widget's or the page's boundary to report.
 */
export const getOpenTasksCached = cache(
  (trackId: string): Promise<ActionRow[]> => getOpenActionsForTrack(trackId),
);

const hasBounceCached = cache(async (trackId: string): Promise<boolean> => {
  const { count, error } = await getServerSupabase()
    .from("track_versions")
    .select("id", { count: "exact", head: true })
    .eq("track_id", trackId);
  if (error) throw error;
  return (count ?? 0) > 0;
});

export async function getPlannerTrack(track: TrackWithDetails): Promise<PlannerTrack> {
  const [tasks, hasBounce, observations, listening] = await Promise.all([
    getOpenTasksCached(track.id),
    hasBounceCached(track.id),
    getObservationsCached(track.id),
    getListeningForTracksCached(track.id),
  ]);
  const heard = listening.get(track.id);
  return toPlannerTrack(track, tasks, hasBounce, pendingObservations(observations).length, {
    latestBounceAt: heard?.latestBounceAt ?? null,
    lastListenedAt: heard?.lastListenedAt ?? null,
  });
}
