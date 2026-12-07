import type { QuickActionKey } from "@/lib/dashboard/widgets";
import { focusHref, type SessionKind } from "@/lib/session-kinds";
import { listenHref, paletteHref, referenceHref } from "@/lib/track-links";

/**
 * What pressing a quick action does, for the track the dashboard is pointed
 * at. Pure, so the "every production action arrives with context" rule can be
 * tested without rendering a tile.
 *
 * A production action never opens a blank form: a session kind goes to the
 * focus runner with that kind already chosen (the runner plans it from the
 * track), and a workspace goes to that track's page. With no track selected
 * the session actions still carry their kind — the runner asks for the song —
 * and the two workspace actions fall back to the track list, where one is
 * picked.
 */
export type QuickActionTarget =
  | { type: "link"; href: string }
  | { type: "dialog"; dialog: "log-session" | "add-task" | "capture-idea" | "add-bounces" };

const SESSION_ACTIONS: Partial<Record<QuickActionKey, SessionKind>> = {
  "sound-design": "sound_design",
  arrangement: "arrangement",
  listen: "listen",
  refinement: "refinement",
  "mixing-pass": "mixing",
  "completion-sprint": "completion",
};

export function quickActionTarget(
  key: QuickActionKey,
  trackId: string | null,
): QuickActionTarget {
  // Listening is a page, not a timer: with a song selected the shortcut goes
  // straight to its bounce. Without one it falls through to the runner,
  // which asks for the song.
  if (key === "listen" && trackId) return { type: "link", href: listenHref(trackId) };
  const kind = SESSION_ACTIONS[key];
  if (kind) return { type: "link", href: focusHref(trackId, { kind }) };
  switch (key) {
    case "map-reference":
      return { type: "link", href: trackId ? referenceHref(trackId) : "/tracks" };
    case "prepare-palette":
      return { type: "link", href: trackId ? paletteHref(trackId) : "/tracks" };
    case "session-starter":
      return { type: "link", href: "/session-starters" };
    case "start-session":
      return { type: "link", href: focusHref(trackId) };
    case "add-track":
      return { type: "link", href: "/tracks/new" };
    case "log-session":
    case "add-task":
    case "capture-idea":
    // Not tied to the selected track: the files say which songs they are.
    case "add-bounces":
      return { type: "dialog", dialog: key };
    default:
      return { type: "link", href: "/" };
  }
}
