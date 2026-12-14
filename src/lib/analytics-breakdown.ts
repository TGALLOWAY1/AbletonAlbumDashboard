import type { AnalyticsSession, AnalyticsTrack } from "@/lib/analytics";
import { SESSION_KIND_INFO, SESSION_KINDS, type SessionKind } from "@/lib/session-kinds";

/**
 * Where the time went: a window's sessions split by song and by session
 * kind.
 *
 * Both are read off the same list the heatmap is — `RangeStats.sessions`,
 * already cut to the range — so the rows of either breakdown add up to the
 * "Time" figure printed above them, and the one range control governs all
 * three. Nothing here is stored: a session has always recorded its track and
 * its length, and since migration 0041 its kind.
 *
 * Pure, like the rest of the analytics model.
 */

export type BreakdownRow = {
  /** Stable per bucket: a track id, a kind, or one of the fixed keys below. */
  key: string;
  label: string;
  seconds: number;
  sessions: number;
  /** Share of the window's total time, 0–1. */
  share: number;
  /** Bar length relative to the longest row, 0–1. */
  bar: number;
  /** Where the row leads, when it leads anywhere. */
  href?: string;
};

export const NO_TRACK_KEY = "no-track";
export const NO_KIND_KEY = "no-kind";
export const OTHER_KEY = "other";

/** Rows drawn before the rest fold into one "n more" row. */
export const BREAKDOWN_LIMIT = 8;

type Bucket = { key: string; label: string; seconds: number; sessions: number; href?: string };

/**
 * Sort, fold the tail, and measure each row against the total and the
 * longest.
 *
 * Longest first, except the "nothing recorded" bucket (`lastKey`), which
 * always closes the list: it is what the named rows leave over, not a rival
 * to them. Past `limit` rows the smallest named ones become a single "n
 * more" row, so the list has a known height and still adds up.
 */
function finish(buckets: Bucket[], lastKey: string, limit: number): BreakdownRow[] {
  const live = buckets.filter((b) => b.seconds > 0);
  const named = live.filter((b) => b.key !== lastKey).sort((a, b) => b.seconds - a.seconds);
  const rest = live.filter((b) => b.key === lastKey);

  const room = Math.max(1, limit - rest.length);
  let rows: Bucket[] = named;
  if (named.length > room) {
    const kept = named.slice(0, room - 1);
    const folded = named.slice(room - 1);
    rows = [
      ...kept,
      {
        key: OTHER_KEY,
        label: `${folded.length} more`,
        seconds: folded.reduce((sum, b) => sum + b.seconds, 0),
        sessions: folded.reduce((sum, b) => sum + b.sessions, 0),
      },
    ];
  }
  rows = [...rows, ...rest];

  const total = rows.reduce((sum, b) => sum + b.seconds, 0);
  const longest = rows.reduce((max, b) => Math.max(max, b.seconds), 0);
  return rows.map((b) => ({
    ...b,
    share: total > 0 ? b.seconds / total : 0,
    bar: longest > 0 ? b.seconds / longest : 0,
  }));
}

/**
 * Time per song. A session with no track — a studio or open-ended session —
 * is counted under "No track" rather than dropped, so the rows sum to the
 * window's total. A track the list does not know (deleted since) keeps its
 * time under "Deleted track".
 */
export function timeBySong(
  sessions: readonly AnalyticsSession[],
  tracks: readonly AnalyticsTrack[],
  limit: number = BREAKDOWN_LIMIT,
): BreakdownRow[] {
  const names = new Map(tracks.map((t) => [t.id, t.name?.trim() || "Untitled track"]));
  const buckets = new Map<string, Bucket>();
  for (const s of sessions) {
    const known = s.trackId != null && names.has(s.trackId);
    const key = s.trackId == null ? NO_TRACK_KEY : known ? s.trackId : "deleted-track";
    const bucket =
      buckets.get(key) ??
      ({
        key,
        label: s.trackId == null ? "No track" : known ? names.get(s.trackId)! : "Deleted track",
        seconds: 0,
        sessions: 0,
        ...(known ? { href: `/tracks/${s.trackId}` } : {}),
      } satisfies Bucket);
    bucket.seconds += Math.max(0, s.durationSeconds);
    bucket.sessions += 1;
    buckets.set(key, bucket);
  }
  return finish([...buckets.values()], NO_TRACK_KEY, limit);
}

/**
 * Time per session kind. A session started with no plan, or logged before
 * kinds existed, has none: it is counted under "No plan", never guessed
 * from its session type.
 */
export function timeByKind(sessions: readonly AnalyticsSession[]): BreakdownRow[] {
  const buckets = new Map<string, Bucket>();
  for (const s of sessions) {
    const kind: SessionKind | null = s.kind ?? null;
    const key = kind ?? NO_KIND_KEY;
    const bucket =
      buckets.get(key) ??
      ({
        key,
        label: kind ? SESSION_KIND_INFO[kind].label : "No plan",
        seconds: 0,
        sessions: 0,
      } satisfies Bucket);
    bucket.seconds += Math.max(0, s.durationSeconds);
    bucket.sessions += 1;
    buckets.set(key, bucket);
  }
  // Nine kinds and one remainder at most: never folded.
  return finish([...buckets.values()], NO_KIND_KEY, SESSION_KINDS.length + 1);
}

/** "38%", and "<1%" rather than a "0%" beside a bar that is plainly there. */
export function formatShare(share: number): string {
  if (share <= 0) return "0%";
  const percent = Math.round(share * 100);
  return percent < 1 ? "<1%" : `${percent}%`;
}
