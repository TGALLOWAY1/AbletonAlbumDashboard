import { cache } from "react";
import { getServerSupabase } from "@/lib/supabase/server";
import { OWNER_ID } from "@/lib/owner";
import { isMissingTable } from "@/lib/migration-errors";
import {
  isPending,
  observationFromRow,
  readQuickTags,
  type Observation,
  type QuickTag,
} from "@/lib/observations";
import type { ListeningInput } from "@/lib/listening";

/**
 * Reads for migration 0042: what was heard, and when.
 *
 * Every one of these degrades the same way on a database without the file —
 * no observations, never listened, the built-in capture buttons — and names
 * it once. Any other failure is thrown, for the page's or the widget's
 * boundary to report: "nothing outstanding" over real observations would be
 * a wrong answer, not a missing one.
 */
let warned = false;
function warnMissing() {
  if (warned) return;
  warned = true;
  console.warn(
    "[listening] track_observations / track_listens are missing — apply " +
      "supabase/migrations/0042_listen_identify.sql to capture observations " +
      "and track daily listening.",
  );
}

/** Every observation on a track, oldest first. */
export async function getObservations(trackId: string): Promise<Observation[]> {
  const { data, error } = await getServerSupabase()
    .from("track_observations")
    .select("*")
    .eq("track_id", trackId)
    .order("created_at", { ascending: true });
  if (error) {
    if (isMissingTable(error)) {
      warnMissing();
      return [];
    }
    throw error;
  }
  return (data ?? []).map(observationFromRow);
}

export const getObservationsCached = cache(getObservations);

/** The newest listen on a track, or null when it has never been heard here. */
export async function getLastListenedAt(trackId: string): Promise<string | null> {
  const { data, error } = await getServerSupabase()
    .from("track_listens")
    .select("listened_at")
    .eq("track_id", trackId)
    .order("listened_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) {
    if (isMissingTable(error)) {
      warnMissing();
      return null;
    }
    throw error;
  }
  return data?.listened_at ?? null;
}

/** The user's capture buttons; the built-in six until they choose their own. */
export async function getQuickTags(): Promise<QuickTag[]> {
  const { data, error } = await getServerSupabase()
    .from("quick_capture_tags")
    .select("category, label, sort_order")
    .eq("owner_id", OWNER_ID)
    .order("sort_order", { ascending: true });
  if (error) {
    if (isMissingTable(error)) {
      warnMissing();
      return readQuickTags(null);
    }
    throw error;
  }
  return readQuickTags(data);
}

export type TrackListening = ListeningInput & {
  /** Observations still waiting on a decision. */
  pending: number;
};

/**
 * Listening facts for several tracks at once — the dashboard asks about the
 * whole shortlist. Three reads however many tracks: newest playable version
 * (a reference track is not the song, so it is left out), newest listen, and
 * the observations still pending.
 */
export async function getListeningForTracks(
  trackIds: readonly string[],
): Promise<Map<string, TrackListening>> {
  const result = new Map<string, TrackListening>();
  for (const id of trackIds) {
    result.set(id, { latestBounceAt: null, lastListenedAt: null, pending: 0 });
  }
  if (trackIds.length === 0) return result;

  const supabase = getServerSupabase();
  const ids = [...trackIds];
  const [versions, listens, observations] = await Promise.all([
    supabase
      .from("track_versions")
      .select("track_id, created_at")
      .in("track_id", ids)
      .neq("kind", "reference")
      .order("created_at", { ascending: false }),
    supabase
      .from("track_listens")
      .select("track_id, listened_at")
      .in("track_id", ids)
      .order("listened_at", { ascending: false }),
    supabase
      .from("track_observations")
      .select("track_id, status, action_id")
      .in("track_id", ids)
      .eq("status", "open"),
  ]);

  if (versions.error) throw versions.error;
  for (const row of versions.data ?? []) {
    const entry = result.get(row.track_id);
    // Newest first, so the first row seen for a track is its latest.
    if (entry && entry.latestBounceAt == null) entry.latestBounceAt = row.created_at;
  }

  if (isMissingTable(listens.error)) warnMissing();
  else if (listens.error) throw listens.error;
  else {
    for (const row of listens.data ?? []) {
      const entry = result.get(row.track_id);
      if (entry && entry.lastListenedAt == null) entry.lastListenedAt = row.listened_at;
    }
  }

  if (isMissingTable(observations.error)) warnMissing();
  else if (observations.error) throw observations.error;
  else {
    for (const row of observations.data ?? []) {
      const entry = result.get(row.track_id);
      if (entry && isPending({ status: "open", actionId: row.action_id })) entry.pending += 1;
    }
  }

  return result;
}

export const getListeningForTracksCached = cache(
  // Keyed on the joined ids: `cache()` compares arguments by identity, and
  // two widgets asking about the same shortlist pass two different arrays.
  async (key: string) => getListeningForTracks(key ? key.split(",") : []),
);
