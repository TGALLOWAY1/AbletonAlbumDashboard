import { getServerSupabase } from "@/lib/supabase/server";
import { OWNER_ID } from "@/lib/owner";
import { isMissingColumn } from "@/lib/migration-errors";
import { parseGoalNote, type SessionHandoff } from "@/lib/handoff";

type HandoffRow = {
  id: string;
  track_id: string | null;
  started_at: string | null;
  duration_seconds: number | null;
  improved: string | null;
  notes_md: string | null;
  goal?: string | null;
  goal_achieved?: boolean | null;
  handoff_next?: string | null;
  track: { name: string; owner_id: string } | null;
  session_type: { name: string; color: string } | null;
};

const BASE_COLUMNS =
  "id, track_id, started_at, duration_seconds, improved, notes_md, " +
  "track:tracks!sessions_track_id_fkey(name, owner_id), " +
  "session_type:session_types(name, color)";
const HANDOFF_COLUMNS = `${BASE_COLUMNS}, goal, goal_achieved, handoff_next`;

let warnedMissingHandoff = false;

/**
 * The most recent completed sessions as hand-offs, newest first — for one
 * track, or across all of them.
 *
 * Owner-scoped like `getRecentSessions`: a left join to the track, dropping
 * only a session whose track belongs to someone else. Without migration 0040
 * the hand-off columns do not exist, so the read retries without them and
 * each session still yields what it always had: what improved, and the goal
 * from its notes line (`parseGoalNote`). Any other failure is thrown.
 */
export async function getRecentHandoffs({
  trackId,
  limit = 5,
}: {
  trackId?: string;
  limit?: number;
} = {}): Promise<SessionHandoff[]> {
  const supabase = getServerSupabase();
  const query = (columns: string) => {
    let q = supabase
      .from("sessions")
      .select(columns)
      .eq("status", "completed")
      .not("started_at", "is", null);
    if (trackId) q = q.eq("track_id", trackId);
    return q.order("started_at", { ascending: false }).limit(limit);
  };

  let res = await query(HANDOFF_COLUMNS);
  if (isMissingColumn(res.error)) {
    if (!warnedMissingHandoff) {
      warnedMissingHandoff = true;
      console.warn(
        "[handoffs] sessions.goal is missing — apply supabase/migrations/" +
          "0040_completion_foundation.sql to record session hand-offs.",
      );
    }
    res = await query(BASE_COLUMNS);
  }
  if (res.error) throw res.error;

  return ((res.data ?? []) as unknown as HandoffRow[])
    .filter((s) => !s.track || s.track.owner_id === OWNER_ID)
    .filter((s): s is HandoffRow & { started_at: string } => Boolean(s.started_at))
    .map((s) => {
      const fromNotes = parseGoalNote(s.notes_md);
      const goal = s.goal?.trim() || fromNotes.goal;
      return {
        sessionId: s.id,
        trackId: s.track ? s.track_id : null,
        trackName: s.track?.name ?? null,
        sessionTypeName: s.session_type?.name ?? null,
        sessionTypeColor: s.session_type?.color ?? null,
        startedAt: s.started_at,
        durationSeconds: s.duration_seconds ?? 0,
        whatChanged: s.improved?.trim() || null,
        goal: goal || null,
        goalAchieved: s.goal != null ? (s.goal_achieved ?? null) : fromNotes.goalAchieved,
        next: s.handoff_next?.trim() || null,
      };
    });
}
