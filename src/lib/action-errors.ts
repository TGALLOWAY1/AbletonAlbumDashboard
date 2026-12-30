import { unstable_isUnrecognizedActionError } from "next/navigation";

/**
 * What to tell someone when a save did not happen.
 *
 * Two failures arrive as an `Error` whose message was written by the
 * framework, for a developer, and must never be shown as it is:
 *
 * **The page is out of date.** A page calls the server by the names its own
 * build gave the server's functions. Those names can change with a deploy, so
 * a tab left open across one asks for a function the server no longer has by
 * that name, and the server turns the request away before running anything.
 * Nothing was saved, and nothing can be saved from that page until it is
 * reloaded. See docs/conventions.md, "A page from before the last update".
 *
 * **The server refused, and production will not say why.** A message thrown
 * inside a server action reaches the browser only in development; a
 * production build replaces it with a reference (`digest`) and a line about
 * minified errors. Until the actions that throw return their refusals
 * instead, the honest thing to show is that it did not save.
 */
export const STALE_PAGE_MESSAGE =
  "Finish Five was updated after you opened this page, so it can't save. Reload, then save again.";

export const UNEXPLAINED_FAILURE_MESSAGE = "That did not save. Please try again.";

/** Did this call fail because the page is from a build the server no longer matches? */
export function isStalePageError(error: unknown): boolean {
  return unstable_isUnrecognizedActionError(error);
}

/**
 * A production build's stand-in for a message thrown on the server. Every
 * such error carries a `digest`, and none of them carries the words that
 * were thrown.
 */
function isRedactedServerError(error: Error): boolean {
  return (
    process.env.NODE_ENV === "production" &&
    typeof (error as { digest?: unknown }).digest === "string"
  );
}

/** The sentence to show for a failed server action. Never the framework's own. */
export function actionErrorMessage(
  error: unknown,
  fallback: string = UNEXPLAINED_FAILURE_MESSAGE,
): string {
  if (isStalePageError(error)) return STALE_PAGE_MESSAGE;
  if (!(error instanceof Error) || isRedactedServerError(error)) return fallback;
  return error.message.trim() || fallback;
}
