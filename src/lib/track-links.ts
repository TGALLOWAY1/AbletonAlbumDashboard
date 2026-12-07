/**
 * Hrefs for a track's own workspaces, in one place so the dashboard, the
 * track header and the widgets cannot drift apart about where each lives.
 *
 * Every one of these is a single responsive route, like `/tracks/[id]/edit`:
 * the two track surfaces link to the same page, which is what keeps them at
 * parity without a second mobile route.
 */

/**
 * Listen & Identify: where a track's latest bounce is played and what is
 * heard gets captured. `versionId` picks a bounce other than the newest and
 * `t` opens at a moment — which is how a task's timestamp links back to the
 * audio it was heard in.
 */
export function listenHref(
  trackId: string,
  at: { versionId?: string | null; t?: number | null } = {},
): string {
  const params = new URLSearchParams();
  if (at.versionId) params.set("version", at.versionId);
  if (at.t != null && Number.isFinite(at.t) && at.t >= 0) params.set("t", String(Math.floor(at.t)));
  const query = params.toString();
  return `/tracks/${trackId}/listen${query ? `?${query}` : ""}`;
}

/** The refinement workspace: what listening left to act on. */
export function refineHref(trackId: string): string {
  return `/tracks/${trackId}/refine`;
}

/** Where a track is listened to and reviewed — the Listen & Identify page. */
export function trackReviewHref(trackId: string): string {
  return listenHref(trackId);
}

/**
 * The track log, where bounces are uploaded.
 *
 * `?tab=history` as well as the fragment: on a phone `/tracks/[id]` redirects
 * to `/m/[trackId]`, which shows one pane at a time and picks it from that
 * param (`paneForLegacyTab`). The fragment alone landed on the Tasks pane,
 * where there is no `#history` to scroll to.
 */
export function trackBouncesHref(trackId: string): string {
  return `/tracks/${trackId}?tab=history#history`;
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

/** The finish line: completion mode, scope, the parking lot and the last steps. */
export function finishHref(trackId: string): string {
  return `/tracks/${trackId}/finish`;
}
