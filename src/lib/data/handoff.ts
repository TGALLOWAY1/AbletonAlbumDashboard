import { getServerSupabase } from "@/lib/supabase/server";
import { OWNER_ID } from "@/lib/owner";
import { isMissingColumn, isMissingTable } from "@/lib/migration-errors";

/** What the hand-off card needs to prefill itself for one track. */
export type HandoffContext = {
  /** The track's open tasks, top first — the first is its next action. */
  openTasks: { id: string; description: string }[];
  /** The current hours-remaining estimate, or null when unestimated. */
  hoursRemaining: number | null;
};

/**
 * The open task list and current estimate for the track a session was on.
 *
 * Read by the session-log page once it knows which track the stopped session
 * belongs to — that lives in the browser (`FocusSessionProvider`), so the
 * server cannot preload it for the right track. Degrades the way the track
 * reads do: without 0025 the tasks come back in creation order, without 0040
 * the estimate reads as unestimated.
 */
export async function getHandoffContext(trackId: string): Promise<HandoffContext | null> {
  const supabase = getServerSupabase();
  const track = await supabase
    .from("tracks")
    .select("id")
    .eq("owner_id", OWNER_ID)
    .eq("id", trackId)
    .maybeSingle();
  if (track.error) throw track.error;
  if (!track.data) return null;

  const open = () =>
    supabase
      .from("actions")
      .select("id, description")
      .eq("track_id", trackId)
      .is("completed_at", null);
  const ordered = await open()
    .order("sort_order", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: true });
  const tasks = isMissingColumn(ordered.error)
    ? await open().order("created_at", { ascending: true })
    : ordered;
  if (tasks.error) throw tasks.error;

  const estimate = await supabase
    .from("track_estimates")
    .select("hours")
    .eq("track_id", trackId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (estimate.error && !isMissingTable(estimate.error)) throw estimate.error;

  return {
    openTasks: tasks.data ?? [],
    hoursRemaining: estimate.data ? Number(estimate.data.hours) : null,
  };
}
