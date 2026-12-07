import { z } from "zod";

/**
 * Hours remaining — the user's own estimate of what a song still needs.
 *
 * It is typed, never calculated. Nothing subtracts logged time from it and
 * nothing adds task estimates up into it: an estimate that rises after a long
 * session is the user learning the song is bigger than it looked, and a
 * formula would hide exactly that. Each change is a row in `track_estimates`
 * (migration 0040), newest last, so the current figure is simply the last
 * entry and the rest is the trend.
 *
 * A track with no rows is **unestimated**. That is never printed as zero —
 * zero hours left is a claim that the song is finished.
 */

/** The ceiling on a single estimate, in hours. Mirrors the column's check. */
export const MAX_ESTIMATE_HOURS = 999;

export type EstimatePoint = {
  hours: number;
  /** ISO timestamp the estimate was recorded. */
  at: string;
  /** The session whose hand-off produced it, when one did. */
  sessionId: string | null;
};

export const hoursSchema = z
  .number("Enter the hours as a number.")
  .min(0, "An estimate cannot be negative.")
  .max(MAX_ESTIMATE_HOURS, "That is more hours than one song should need.");

/** Estimates are kept to a quarter of an hour — nobody knows it closer. */
export function roundHours(hours: number): number {
  return Math.round(hours * 4) / 4;
}

/**
 * Read what someone typed as hours, or `null` when it is not a usable figure.
 * Accepts "3.5", "3,5", "3.5h", " 3 " — and an empty field as "no estimate",
 * which is a different thing from zero.
 */
export function parseHours(raw: string): number | null {
  const text = raw.trim().toLowerCase().replace(/h(ours?|rs?)?$/, "").trim();
  if (text === "") return null;
  const value = Number(text.replace(",", "."));
  if (!Number.isFinite(value) || value < 0 || value > MAX_ESTIMATE_HOURS) {
    return null;
  }
  return roundHours(value);
}

/** "3.5", "12", "0.25" — at most two decimals, no trailing zeros. */
export function formatHoursNumber(hours: number): string {
  return String(Math.round(hours * 100) / 100);
}

/** "~3.5 h", or "Unestimated" for a track nobody has estimated. */
export function formatHoursRemaining(hours: number | null | undefined): string {
  if (hours == null || !Number.isFinite(hours)) return "Unestimated";
  return `~${formatHoursNumber(hours)} h`;
}

/** The newest estimate, or null. `points` are oldest first. */
export function currentEstimate(points: EstimatePoint[]): EstimatePoint | null {
  return points.length > 0 ? points[points.length - 1] : null;
}

/**
 * Whether saving `next` would be a new entry in the log. Carrying an estimate
 * forward unchanged must not write a row, or the trend fills with flat
 * segments that mean "I pressed save", not "I looked again".
 */
export function isNewEstimate(
  current: number | null | undefined,
  next: number | null,
): next is number {
  if (next == null) return false;
  return current == null || roundHours(current) !== roundHours(next);
}

/**
 * Sort key for "least work left first". Unestimated tracks go last: not
 * knowing is not the same as nearly done.
 */
export function remainingSortValue(hours: number | null | undefined): number {
  return hours == null ? Number.POSITIVE_INFINITY : hours;
}
