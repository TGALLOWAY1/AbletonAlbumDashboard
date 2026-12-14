/**
 * In-app navigation stack backed by sessionStorage.
 *
 * `NavigationTracker` (mounted once in the root layout) pushes every pathname
 * the user visits; `BackLink` consults the stack to decide between a real
 * `router.back()` (preserves where the user actually came from — e.g.
 * album → track → back lands on the album) and a hardcoded fallback push
 * (deep links, fresh tabs).
 *
 * Everything here is pure except `readNavStack`/`writeNavStack`, which wrap
 * sessionStorage access in try/catch so private-browsing modes and SSR
 * degrade to "no history" (BackLink then uses its fallback).
 */

export const NAV_STACK_KEY = "ff-nav-stack";

/** Oldest entries are dropped beyond this size. */
export const NAV_STACK_MAX = 20;

/**
 * Returns a new stack with `path` appended. Consecutive duplicates are
 * skipped (re-renders, refreshes) and the stack is capped at
 * `NAV_STACK_MAX` by dropping the oldest entries.
 */
export function pushPath(stack: string[], path: string): string[] {
  const top = stack[stack.length - 1];
  if (top === path) return stack;
  // The same page under its other address (`/tracks/<id>` → `/m/<id>` on a
  // phone) is one history entry, not two: the redirect replaced it.
  if (top !== undefined && samePage(top, path)) return [...stack.slice(0, -1), path];
  const next = [...stack, path];
  return next.length > NAV_STACK_MAX ? next.slice(next.length - NAV_STACK_MAX) : next;
}

/**
 * One spelling per page: query and fragment dropped, and a track's mobile
 * address folded into its desktop one. `/tracks/<id>` redirects to
 * `/m/<id>` on a phone and back again on a desktop, so code that names a
 * track's page has to be able to say "that one" without knowing which.
 */
export function canonicalPath(path: string): string {
  const bare = path.split(/[?#]/, 1)[0] || "/";
  const mobileTrack = /^\/m\/([^/]+)$/.exec(bare);
  return mobileTrack ? `/tracks/${mobileTrack[1]}` : bare;
}

/** True when two paths are the same page (see `canonicalPath`). */
export function samePage(a: string, b: string): boolean {
  return canonicalPath(a) === canonicalPath(b);
}

/**
 * The stack after a browser back or forward (a `popstate`) landed on `path`.
 *
 * The tracker sees only that the pathname changed, and treating every change
 * as a push is what used to break the in-app Back arrow: after the phone's
 * own back gesture took A → B → C back to B, the stack read [A, B, C, B], so
 * the next tap on Back aimed at C while the browser went to A. A pop onto the
 * entry under the top is a step back, so the top comes off; anything else
 * (forward, or a jump the stack cannot place) is recorded as a visit.
 */
export function settlePop(stack: string[], path: string): string[] {
  const top = stack[stack.length - 1];
  if (top !== undefined && samePage(top, path)) return pushPath(stack, path);
  const below = stack[stack.length - 2];
  if (below !== undefined && samePage(below, path)) {
    return pushPath(stack.slice(0, -1), path);
  }
  return pushPath(stack, path);
}

/**
 * How many history entries to go back to finish a flow at `destination`, or
 * null when the stack does not show a way there.
 *
 * A focus session is a short detour: track → timer → log. Saving it used to
 * *push* the track again, so the track's Back arrow led into the finished log
 * page and the timer behind it. Unwinding goes back down through the pages
 * that belong to the detour — `/focus/*`, and pages inside the destination
 * (a starter under `/session-starters`, a track's own sub-pages) — and stops
 * at the destination. Anything else in the way means the user went
 * somewhere of their own, and rewinding past it would be a surprise.
 */
export function unwindTo(
  stack: string[],
  currentPath: string,
  destination: string,
): number | null {
  const top = stack.length - 1;
  if (top < 1 || !samePage(stack[top], currentPath)) return null;
  const home = canonicalPath(destination);
  for (let i = top - 1; i >= 0; i--) {
    const entry = canonicalPath(stack[i]);
    if (entry === home) return top - i;
    const inFlow = entry === "/focus" || entry.startsWith("/focus/");
    const inside = home !== "/" && entry.startsWith(`${home}/`);
    if (!inFlow && !inside) return null;
  }
  return null;
}

/**
 * Returns the stack with `to` swapped in for the current top entry — the
 * `router.replace()` counterpart to `pushPath`.
 *
 * A replace navigation adds no browser-history entry, so letting the tracker
 * append one would leave the stack claiming in-app history the browser does
 * not have: `BackLink` would then call `router.back()` into nothing on a deep
 * link, or out of the app entirely. Call this *before* `router.replace()` —
 * the tracker's own push then dedupes against the top it finds.
 *
 * Falls back to a plain push when the top isn't `from`, and dedupes when the
 * replacement is the entry underneath (replacing B in [A, B] with A → [A]).
 */
export function replaceTop(stack: string[], from: string, to: string): string[] {
  if (stack.length > 0 && stack[stack.length - 1] === from) {
    return pushPath(stack.slice(0, -1), to);
  }
  return pushPath(stack, to);
}

/** True when there is somewhere in-app to go back to. */
export function hasInAppHistory(stack: string[]): boolean {
  return stack.length > 1;
}

/**
 * The path a back navigation from `currentPath` would land on, or null.
 *
 * The tracker pushes the *current* page onto the stack too, so when the top
 * of the stack equals `currentPath` the previous entry is one below the top.
 * If the top differs (tracker effect hasn't run yet), the top itself is the
 * previous page.
 */
export function previousPath(stack: string[], currentPath: string): string | null {
  if (stack.length === 0) return null;
  const top = stack[stack.length - 1];
  if (top !== currentPath) return top;
  return stack.length > 1 ? stack[stack.length - 2] : null;
}

/**
 * Returns the stack with the trailing `currentPath` removed, ready to be
 * persisted before calling `router.back()` (otherwise the tracker would
 * re-push the destination on top of a stale copy of the current page).
 * No-op when the top isn't `currentPath`.
 */
export function popCurrent(stack: string[], currentPath: string): string[] {
  if (stack.length > 0 && stack[stack.length - 1] === currentPath) {
    return stack.slice(0, -1);
  }
  return stack;
}

/** Safe JSON parse: anything malformed or non-string-array → []. */
export function parseStack(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((entry): entry is string => typeof entry === "string");
  } catch {
    return [];
  }
}

export function serializeStack(stack: string[]): string {
  return JSON.stringify(stack);
}

/** Read the stack from sessionStorage; [] when unavailable (SSR, private browsing). */
export function readNavStack(): string[] {
  try {
    return parseStack(window.sessionStorage.getItem(NAV_STACK_KEY));
  } catch {
    return [];
  }
}

/** Persist the stack; silently a no-op when sessionStorage is unavailable. */
export function writeNavStack(stack: string[]): void {
  try {
    window.sessionStorage.setItem(NAV_STACK_KEY, serializeStack(stack));
  } catch {
    // Private browsing / quota / SSR — BackLink degrades to its fallback.
  }
}

type NavRouter = { replace(href: string): void; refresh(): void };

/**
 * `router.replace` that keeps the stack in step: for a page the user should
 * not be able to come back to (a timer that has stopped) or a sideways step
 * that is not a level deeper (the next starter).
 */
export function replaceRoute(router: NavRouter, currentPath: string, to: string): void {
  writeNavStack(replaceTop(readNavStack(), currentPath, to));
  router.replace(to);
}

/**
 * Leave a finished page (a logged or discarded session) for `destination`
 * without leaving the finished page behind in history: back down to the
 * destination when it is where the detour started (`unwindTo`), otherwise in
 * its place.
 *
 * Going back restores a page from the router's cache, so that branch asks
 * for the saved data once it has landed. Replacing does not need to, and
 * must not: a `router.refresh()` issued straight after `router.replace()`
 * raced it, and about one time in six the refresh won — the navigation never
 * happened and Discard left a blank wrap-up page on screen. The destination
 * is fetched fresh anyway (a save's own revalidation has already dropped the
 * cached copy, and a discard changed nothing).
 */
export function leaveFor(router: NavRouter, currentPath: string, destination: string): void {
  const stack = readNavStack();
  const steps = unwindTo(stack, currentPath, destination);
  if (steps !== null) {
    writeNavStack(stack.slice(0, stack.length - steps));
    // The router restores a page from its cache on back/forward; ask for the
    // saved data once it has landed.
    window.addEventListener("popstate", () => router.refresh(), { once: true });
    window.history.go(-steps);
    return;
  }
  replaceRoute(router, currentPath, destination);
}
