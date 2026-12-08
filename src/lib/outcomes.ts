/**
 * Outcomes — things that exist now and did not before. Pure shapes.
 *
 * A session count says the studio door was opened; an outcome says something
 * came of it: a session that reached the goal it set, a section of a song
 * that went from sketch to settled, a bounce exported to listen to, a
 * listening pass (hearing the song counts as work on it, even when nothing
 * is changed in the project — migration 0042, `track_listens`), and the one
 * all the others exist for: a song marked finished after its export was
 * confirmed (`tracks.finished_at`, migration 0043). Each is a
 * timestamp read off a record that already exists — nothing is tallied, so an
 * outcome that is undone (the section goes back to "needs work") stops
 * counting by itself, the same rule the goals follow.
 */
export const OUTCOME_KINDS = ["goal", "section", "bounce", "listen", "finished"] as const;
export type OutcomeKind = (typeof OUTCOME_KINDS)[number];

export type OutcomeEvent = {
  kind: OutcomeKind;
  /** ISO timestamp it happened. */
  at: string;
  trackId: string | null;
};

/** Events of one kind inside `[start, end]`. */
export function countOutcomes(
  events: readonly OutcomeEvent[],
  kind: OutcomeKind,
  start: Date,
  end: Date,
): number {
  const from = start.getTime();
  const to = end.getTime();
  return events.filter((e) => {
    if (e.kind !== kind) return false;
    const t = new Date(e.at).getTime();
    return !Number.isNaN(t) && t >= from && t <= to;
  }).length;
}
