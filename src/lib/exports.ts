import { bounceLabelFromFileName } from "@/lib/audio-upload";

/**
 * Two small automations around exported audio (roadmap 4.5), both pure.
 *
 * A browser cannot watch the folder Ableton exports into, so the app cannot
 * *notice* a new bounce. What it can do is take the administration out of
 * handing one over: drop several files at once and each is filed under the
 * song its filename names, and a bounce that arrives during or just after a
 * session is shown as that session's output without anyone linking the two.
 */

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export type ExportMatch = {
  /** The song the file is taken to be, or null when it names none — or two. */
  trackId: string | null;
  /** The bounce's label: the filename without its audio extension. */
  label: string;
};

/**
 * Which song an exported file belongs to, read off its name.
 *
 * A song matches when its whole name appears in the filename as whole words
 * ("Glass Harbor v3 master.wav" → Glass Harbor). When several match, the
 * longest name wins — "Night Bus Home" over "Night Bus" — and a tie between
 * two different songs is no match at all: a guess that files a bounce under
 * the wrong song is worse than asking.
 */
export function matchExportToTrack(
  fileName: string,
  tracks: readonly { id: string; name: string }[],
): ExportMatch {
  const label = bounceLabelFromFileName(fileName);
  const haystack = ` ${normalize(label)} `;
  let best: { id: string; length: number } | null = null;
  let tied = false;
  for (const track of tracks) {
    const needle = normalize(track.name);
    if (needle.length < 2 || !haystack.includes(` ${needle} `)) continue;
    if (!best || needle.length > best.length) {
      best = { id: track.id, length: needle.length };
      tied = false;
    } else if (needle.length === best.length && track.id !== best.id) {
      tied = true;
    }
  }
  return { trackId: best && !tied ? best.id : null, label };
}

/** How long after a session ends a bounce still counts as that session's. */
export const EXPORT_AFTER_SESSION_MINUTES = 45;

/**
 * The session a bounce came out of: the one that was running when it was
 * uploaded, or that ended within `EXPORT_AFTER_SESSION_MINUTES` before. The
 * most recent wins. Derived from the two timestamps each time — nothing is
 * stored, so editing a session's times or deleting it cannot leave a stale
 * link behind.
 */
export function sessionForExport<S extends { id: string; started_at: string | null; ended_at: string | null }>(
  uploadedAt: string,
  sessions: readonly S[],
): S | null {
  const at = new Date(uploadedAt).getTime();
  if (!Number.isFinite(at)) return null;
  let found: S | null = null;
  let foundStart = -Infinity;
  for (const session of sessions) {
    // A session with no start time cannot be placed against anything.
    if (!session.started_at) continue;
    const start = new Date(session.started_at).getTime();
    if (!Number.isFinite(start) || at < start) continue;
    const end = session.ended_at ? new Date(session.ended_at).getTime() : null;
    // A session with no end is still running: anything since its start counts.
    const until = end == null ? Infinity : end + EXPORT_AFTER_SESSION_MINUTES * 60_000;
    if (at <= until && start > foundStart) {
      found = session;
      foundStart = start;
    }
  }
  return found;
}
