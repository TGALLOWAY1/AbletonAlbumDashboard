/**
 * The dashboard's selected track — which song the contextual widgets are
 * about.
 *
 * It lives in the URL (`/?track=<id>`), like the layout and every other view
 * preference in this app: the page stays a server component, each widget
 * still reads its own data, and a selection is a link. The default — the top
 * of the pinned shortlist, the song the user has said matters most — is a
 * bare `/`.
 *
 * Only a pinned track can be selected. The selection is a way of moving
 * around the five songs in progress, not a second, hidden shortlist; an id
 * that is not pinned (an old bookmark, a track unpinned since) falls back to
 * the top of the list instead of pointing every widget at nothing.
 *
 * This is the dashboard's *view*. It is deliberately separate from the
 * running focus session, which stays attached to the track it was started on
 * (`FocusSessionProvider`) however the selection moves.
 */
export const SELECTED_TRACK_PARAM = "track";

/** Read `?track=` off the page's search params. */
export function readSelectedTrackParam(
  value: string | string[] | undefined,
): string | null {
  const raw = Array.isArray(value) ? value[0] : value;
  return typeof raw === "string" && raw.length > 0 && raw.length <= 64 ? raw : null;
}

/**
 * Which pinned track is selected: the one asked for when it is pinned,
 * otherwise the first. `null` only when nothing is pinned.
 */
export function resolveSelectedTrack<T extends { id: string }>(
  pinned: T[],
  requestedId: string | null | undefined,
): { track: T; index: number } | null {
  if (pinned.length === 0) return null;
  const index = requestedId ? pinned.findIndex((t) => t.id === requestedId) : -1;
  return index >= 0 ? { track: pinned[index], index } : { track: pinned[0], index: 0 };
}

/**
 * The dashboard href that selects `trackId`, keeping every other param (the
 * layout). Selecting the first pinned track drops the param, so the default
 * view has one URL.
 */
export function selectedTrackHref(
  currentQuery: string,
  trackId: string,
  isFirst: boolean,
): string {
  const params = new URLSearchParams(currentQuery);
  if (isFirst) params.delete(SELECTED_TRACK_PARAM);
  else params.set(SELECTED_TRACK_PARAM, trackId);
  const qs = params.toString();
  return qs ? `/?${qs}` : "/";
}

/** The neighbours a carousel steps to — wrapping, so five songs form a ring. */
export function carouselNeighbours<T>(
  items: T[],
  index: number,
): { previous: T; next: T } | null {
  if (items.length < 2) return null;
  return {
    previous: items[(index - 1 + items.length) % items.length],
    next: items[(index + 1) % items.length],
  };
}
