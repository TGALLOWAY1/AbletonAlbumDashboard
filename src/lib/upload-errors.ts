/**
 * What to say when Storage refuses an upload.
 *
 * Files go from the browser straight to Supabase Storage, so its refusals
 * arrive in the words of an API ("new row violates row-level security
 * policy"). Since migration 0045 the buckets accept writes from the signed-in
 * owner only — so that sentence now means something specific and fixable:
 * this browser is not signed in as the owner. It gets said that way.
 *
 * Ways to end up here: a session that expired in a tab left open, an install
 * with no sign-in configured (uploads need it on from 0045), or a second
 * account — Storage accepts the project's oldest account and no other.
 */

type StorageErrorShape = {
  message?: string;
  error?: string;
  status?: number | string;
  statusCode?: number | string;
};

export const UPLOAD_REFUSED_MESSAGE =
  "Storage refused that upload: this browser isn't signed in as the studio's " +
  "owner. Sign out and back in from Settings → Account, then try again. " +
  "(Uploads need sign-in switched on — see “Sign-in” in the README.)";

/** Whether a Storage error is a refusal of *who is asking*, not of the file. */
export function isStorageAccessRejection(error: unknown): boolean {
  const e = (error ?? {}) as StorageErrorShape;
  const text = `${e.error ?? ""} ${e.message ?? ""}`.toLowerCase();
  if (text.includes("row-level security")) return true;
  if (text.includes("unauthorized") || text.includes("jwt")) return true;
  // storage-js reports the HTTP status in `status` and Storage's own code in
  // `statusCode`; a policy refusal is a 403 in the second, whatever the first.
  const codes = [String(e.status ?? ""), String(e.statusCode ?? "")];
  return codes.includes("401") || codes.includes("403");
}

/**
 * The sentence to show for a failed upload: the refusal above in plain words,
 * otherwise Storage's own message, otherwise `fallback`.
 */
export function uploadErrorMessage(
  error: unknown,
  fallback = "Couldn't upload that file.",
): string {
  if (isStorageAccessRejection(error)) return UPLOAD_REFUSED_MESSAGE;
  const message = (error as StorageErrorShape | null)?.message;
  return typeof message === "string" && message.trim() ? message : fallback;
}
