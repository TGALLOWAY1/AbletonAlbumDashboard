/**
 * The sign-in gate's rules, as pure functions.
 *
 * The app has one user. The server reads and writes every row with the
 * service-role key under `OWNER_ID`, so nothing in the data layer knows who is
 * asking — which means the only thing between the public internet and the
 * whole studio is whether a request is let through at all. That decision is
 * made in one place (`src/proxy.ts`) from the functions here, and nothing in
 * this file touches the network, cookies or Next, so it can be unit-tested and
 * imported by the proxy without dragging a page's dependencies along.
 *
 * The gate is **off until `OWNER_EMAIL` is set**. A build that locked the door
 * on merge would lock its owner out too — there is no account yet. So an unset
 * variable means "open, exactly as before", Settings says so in plain words,
 * and setting it is the moment the lock goes on. Once it is set the gate
 * fails closed: a session that cannot be verified is not let in.
 */

/**
 * Request header the proxy stamps on a request it lets in as the owner. The
 * value is a keyed hash, not a word a browser could send — see `stamp.ts`.
 */
export const ACCESS_HEADER = "x-finish-five-access";

export const LOGIN_PATH = "/login";

/**
 * How the session cookie is written — by the proxy, the sign-in action and
 * the browser's upload client alike, which is why it lives here.
 *
 * `secure` keeps the cookie off plain HTTP. It is only asked for in a
 * production build, since `next dev` is served over HTTP. The cookie is
 * deliberately *not* `httpOnly`: uploads go from the browser straight to
 * Supabase Storage and have to present the session themselves.
 */
export const SESSION_COOKIE_OPTIONS = {
  secure: process.env.NODE_ENV === "production",
} as const;

/**
 * Whether a cookie holds (part of) the Supabase session.
 *
 * The library names it `sb-<project>-auth-token` and splits a long one into
 * `.0`, `.1`… chunks. Signing out has to be able to delete these itself: the
 * library only removes them once the Auth server has confirmed the logout, so
 * when that call fails the device would otherwise stay signed in.
 */
export function isSessionCookieName(name: string): boolean {
  return /^sb-.+-auth-token(\.\d+)?$/.test(name);
}

/**
 * What a request is allowed to see.
 * - `open`: no `OWNER_EMAIL`, so there is no gate — the app is public.
 * - `owner`: the gate is on and this request carries the owner's session.
 * - `locked`: the gate is on and it does not.
 */
export type Access = "open" | "owner" | "locked";

/** The address to compare with, or null when the gate is not configured. */
export function ownerEmail(raw: string | null | undefined): string | null {
  const value = raw?.trim().toLowerCase() ?? "";
  // Anything without an "@" is a typo or a placeholder, not an address — and
  // an address nothing can match would lock the owner out with no way in.
  return value.includes("@") ? value : null;
}

export function isAuthConfigured(raw: string | null | undefined): boolean {
  return ownerEmail(raw) !== null;
}

/**
 * Whether a verified session belongs to the owner.
 *
 * An allowlist of one, rather than "any signed-in user": a Supabase project
 * accepts sign-ups from anyone holding its public anon key unless that is
 * switched off in the dashboard, so "has an account" proves nothing here.
 */
export function isOwnerEmail(
  email: string | null | undefined,
  rawOwner: string | null | undefined,
): boolean {
  const owner = ownerEmail(rawOwner);
  if (!owner || typeof email !== "string") return false;
  return email.trim().toLowerCase() === owner;
}

/**
 * Paths served without a session while the gate is on.
 *
 * The login page has to be, and so do the manifest and icons: a phone fetches
 * those without cookies when the app is added to the home screen, and a
 * redirect to an HTML page in their place breaks the install. They carry the
 * app's name and logo and nothing of the user's.
 */
const PUBLIC_PATHS = new Set([
  LOGIN_PATH,
  "/manifest.webmanifest",
  "/icon.png",
  "/apple-icon.png",
  "/favicon.ico",
]);

export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.has(pathname);
}

/**
 * Where to go after signing in.
 *
 * `next` arrives in the URL, so it is whatever a link's author wanted it to
 * be. Only a path on this site is honoured: one leading slash, then anything
 * but a second slash or a backslash (`//evil.example` and `/\evil.example`
 * are both read by browsers as another host). Anything else is the dashboard.
 */
export function safeNextPath(raw: string | null | undefined): string {
  if (typeof raw !== "string") return "/";
  if (!raw.startsWith("/") || raw.startsWith("//")) return "/";
  if (raw.includes("\\")) return "/";
  // Control characters have no business in a path, and some browsers strip
  // them — which would turn "/\t/evil.example" into the "//" refused above.
  if (/[\u0000-\u001f\u007f]/.test(raw)) return "/";
  const pathname = raw.split(/[?#]/, 1)[0];
  if (pathname === LOGIN_PATH) return "/";
  return raw;
}

/** The login URL that returns to `pathname` + `search` afterwards. */
export function loginHref(pathname: string, search = ""): string {
  const next = safeNextPath(`${pathname}${search}`);
  return next === "/"
    ? LOGIN_PATH
    : `${LOGIN_PATH}?next=${encodeURIComponent(next)}`;
}
