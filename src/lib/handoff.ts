/**
 * A session hand-off as the dashboard prints it: what one session left for
 * the next. Pure shapes and the one rule for reading old rows.
 */
export type SessionHandoff = {
  sessionId: string;
  trackId: string | null;
  trackName: string | null;
  sessionTypeName: string | null;
  sessionTypeColor: string | null;
  startedAt: string;
  durationSeconds: number;
  /** What changed in the session (`sessions.improved`). */
  whatChanged: string | null;
  goal: string | null;
  /** Null when the session had no goal, or nobody said either way. */
  goalAchieved: boolean | null;
  /** What the session said to do next — a snapshot, not the live task list. */
  next: string | null;
};

const GOAL_LINE = /^\*\*Goal:\*\*\s*(.+?)(?:\s+—\s+(reached|not reached))?\s*$/;

/**
 * Before migration 0040 the goal had no column and was written as the first
 * line of the session notes: `**Goal:** <text> — reached`. Sessions logged
 * then still carry it there, so a hand-off reads it back out rather than
 * showing those sessions as having had no goal. Only the first line is ever
 * treated this way — a note that merely mentions a goal later on is a note.
 */
export function parseGoalNote(notes: string | null | undefined): {
  goal: string | null;
  goalAchieved: boolean | null;
  rest: string;
} {
  const text = notes ?? "";
  const [first, ...others] = text.split("\n");
  const match = GOAL_LINE.exec(first.trim());
  if (!match) return { goal: null, goalAchieved: null, rest: text.trim() };
  return {
    goal: match[1].trim(),
    goalAchieved: match[2] == null ? null : match[2] === "reached",
    rest: others.join("\n").trim(),
  };
}

/** Does this session say anything a later one could use? */
export function hasHandoffContent(
  handoff: Pick<SessionHandoff, "whatChanged" | "goal" | "next">,
): boolean {
  return Boolean(handoff.whatChanged || handoff.goal || handoff.next);
}

/** `sessions.improved`, as `completeSession` accepts it. */
export const MAX_WHAT_CHANGED_LENGTH = 2000;

/**
 * Where the notes typed while the timer ran start out on the wrap-up.
 *
 * They are carried over rather than asked for again. A session on a song has
 * a hand-off, and "what changed" is what those notes nearly always are, so
 * they start there — and the second, general note starts empty, or the same
 * text would be saved twice. A session with no song has no hand-off, so they
 * stay the session's note. Notes too long for "what changed" stay a note
 * too, rather than being cut or failing the save.
 *
 * These are only the starting values: each field stops following this the
 * moment it is edited.
 */
export function carrySessionNotes(input: {
  notes: string | null | undefined;
  hasTrack: boolean;
}): { whatChanged: string; note: string } {
  const notes = input.notes ?? "";
  if (input.hasTrack && notes.length <= MAX_WHAT_CHANGED_LENGTH) {
    return { whatChanged: notes, note: "" };
  }
  return { whatChanged: "", note: notes };
}
