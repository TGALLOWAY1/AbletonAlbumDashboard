/**
 * Hrefs for a track's own workspaces, in one place so the dashboard, the
 * track header and the widgets cannot drift apart about where each lives.
 *
 * Every one of these is a single responsive route, like `/tracks/[id]/edit`:
 * the two track surfaces link to the same page, which is what keeps them at
 * parity without a second mobile route.
 */

/** Where a track is listened to and reviewed. */
export function trackReviewHref(trackId: string): string {
  return `/tracks/${trackId}#history`;
}

/**
 * Where a track's arrangement is edited. Here, not beside `ArrangementStrip`:
 * that file is a client module, and a function exported from one cannot be
 * called while rendering on the server — which is where the Current Track
 * card builds this link.
 */
export function arrangementHref(trackId: string): string {
  return `/tracks/${trackId}/arrangement`;
}

/** Where a track's sound palette is kept. */
export function paletteHref(trackId: string): string {
  return `/tracks/${trackId}/palette`;
}

/** The reference blueprint, inside the arrangement workspace. */
export function referenceHref(trackId: string): string {
  return `/tracks/${trackId}/arrangement#reference`;
}
