import { getServerSupabase } from "@/lib/supabase/server";
import { OWNER_ID } from "@/lib/owner";
import { isMissingColumn, isMissingTable } from "@/lib/migration-errors";
import type { OutcomeEvent } from "@/lib/outcomes";

type Owned = { track: { owner_id: string } | null };

let warned = false;
function warnOnce() {
  if (warned) return;
  warned = true;
  console.warn(
    "[outcomes] hand-off columns or track_sections are missing — apply " +
      "supabase/migrations/0040_completion_foundation.sql to count goals " +
      "reached and sections established.",
  );
}

let warnedListens = false;
function warnListensOnce() {
  if (warnedListens) return;
  warnedListens = true;
  console.warn(
    "[outcomes] track_listens is missing — apply supabase/migrations/" +
      "0042_listen_identify.sql to count listening passes.",
  );
}

let warnedFinished = false;
function warnFinishedOnce() {
  if (warnedFinished) return;
  warnedFinished = true;
  console.warn(
    "[outcomes] tracks.finished_at is missing — apply supabase/migrations/" +
      "0043_completion_system.sql to count songs finished.",
  );
}

/**
 * Every outcome in the last `days` days: goals reached, sections established,
 * bounces exported. One read for every outcome goal on the dashboard.
 *
 * Without migration 0040 the first two have nowhere to come from: they read
 * as none (with one warning naming the file) while bounces still count. Any
 * other failure is thrown — a widget shows "could not load", never a
 * confident zero over real work.
 */
export async function fetchOutcomeEvents(days = 31): Promise<OutcomeEvent[]> {
  const supabase = getServerSupabase();
  const since = new Date(Date.now() - days * 86_400_000).toISOString();

  const [goals, sections, bounces, listens, finished] = await Promise.all([
    supabase
      .from("sessions")
      .select("started_at, track_id, track:tracks!sessions_track_id_fkey(owner_id)")
      .eq("status", "completed")
      .eq("goal_achieved", true)
      .gte("started_at", since),
    supabase
      .from("track_sections")
      .select("status_changed_at, track_id, track:tracks!inner(owner_id)")
      .eq("status", "established")
      .gte("status_changed_at", since),
    // The foreign key is named: since 0043 (`tracks.final_version_id`) there
    // are two relationships between these tables, and PostgREST refuses to
    // pick one (PGRST201) — which failed the whole read, and the widget.
    supabase
      .from("track_versions")
      .select(
        "created_at, track_id, track:tracks!track_versions_track_id_fkey!inner(owner_id)",
      )
      .eq("kind", "bounce")
      .gte("created_at", since),
    supabase
      .from("track_listens")
      .select("listened_at, track_id, track:tracks!inner(owner_id)")
      .gte("listened_at", since),
    // A song counts as finished only while it still is: reopening one clears
    // the date (`setTrackStatus`), and the status is checked as well so a row
    // changed by hand cannot leave a finished date on an active song.
    supabase
      .from("tracks")
      .select("id, finished_at")
      .eq("owner_id", OWNER_ID)
      .eq("status", "completed")
      .gte("finished_at", since),
  ]);

  const events: OutcomeEvent[] = [];
  const mine = (row: Owned) => !row.track || row.track.owner_id === OWNER_ID;

  if (isMissingColumn(goals.error)) warnOnce();
  else if (goals.error) throw goals.error;
  else {
    for (const row of (goals.data ?? []) as unknown as Array<
      Owned & { started_at: string | null; track_id: string | null }
    >) {
      if (row.started_at && mine(row)) {
        events.push({ kind: "goal", at: row.started_at, trackId: row.track_id });
      }
    }
  }

  if (isMissingTable(sections.error)) warnOnce();
  else if (sections.error) throw sections.error;
  else {
    for (const row of (sections.data ?? []) as unknown as Array<
      Owned & { status_changed_at: string | null; track_id: string }
    >) {
      if (row.status_changed_at && mine(row)) {
        events.push({ kind: "section", at: row.status_changed_at, trackId: row.track_id });
      }
    }
  }

  if (bounces.error) throw bounces.error;
  for (const row of (bounces.data ?? []) as unknown as Array<
    Owned & { created_at: string; track_id: string }
  >) {
    if (mine(row)) events.push({ kind: "bounce", at: row.created_at, trackId: row.track_id });
  }

  // Listens arrived in 0042; without it there are none to count.
  if (isMissingTable(listens.error)) warnListensOnce();
  else if (listens.error) throw listens.error;
  else {
    for (const row of (listens.data ?? []) as unknown as Array<
      Owned & { listened_at: string; track_id: string }
    >) {
      if (mine(row)) events.push({ kind: "listen", at: row.listened_at, trackId: row.track_id });
    }
  }

  // The finished date arrived in 0043. Without it nobody knows *when* a song
  // was finished, so none can be placed in a window.
  if (isMissingColumn(finished.error)) warnFinishedOnce();
  else if (finished.error) throw finished.error;
  else {
    for (const row of (finished.data ?? []) as unknown as Array<{
      id: string;
      finished_at: string | null;
    }>) {
      if (row.finished_at) events.push({ kind: "finished", at: row.finished_at, trackId: row.id });
    }
  }

  return events;
}
