# The sign-in gate

Who gets in, and how the app makes sure of it. For programs rather than
people, see [machine-access.md](machine-access.md) — a separate lock on
`/api/machine/*` that this gate never opens and that never opens this one.

> Moved here from CLAUDE.md, which now holds the rules and points to this file for the reasoning.
> Read it before changing this area; when the code changes, change this with it.

One owner, one account, and a lock that is off until it is configured.

- **The gate is off until `OWNER_EMAIL` is set, and fails closed once it is.**
  Unset means the app is as public as it always was — a build that locked the
  door on merge would lock its owner out before an account existed — and
  Settings → Account says so in plain words with the steps to fix it. Set, a
  request gets in only with a verified Supabase session whose email is that
  address; a session that cannot be checked (auth unreachable, env missing) is
  not let in. It is an allowlist of one, not "any signed-in user": a Supabase
  project accepts sign-ups from anyone holding the anon key unless that is
  turned off in its dashboard.
- **`src/proxy.ts` is the gate** (Next 16's name for middleware). The rules are
  pure functions in `src/lib/auth/config.ts` — who the owner is, which paths
  are public, where `next` may point (`safeNextPath`: this site only). The
  matcher covers everything but `_next/static` and `_next/image`, and must stay
  a string literal for Next to read at build time. **Never add a page path to
  its exclusions**: a server action is a POST to the page it is used on, so an
  excluded path's actions run unchecked. A new public path goes in
  `PUBLIC_PATHS` instead, and must read no data.
- **The proxy stamps what it lets in; the data client checks the stamp.** The
  stamp (`src/lib/auth/stamp.ts`) is an HMAC keyed with the service-role key,
  sent on in a request header the proxy always overwrites — so a browser can
  neither forge it nor smuggle one through. `getAccess()` reads it back
  (`open` / `owner` / `locked`, never throws, no network), and
  `getServerSupabase()` answers every query from a `locked` request with a 401
  before it leaves the server. That second check is why a matcher mistake
  costs a broken page rather than the whole database. It *returns a Response*
  rather than throwing: postgrest-js treats a thrown fetch as a dropped
  connection and retries a read three times over seven seconds.
- **Two server clients, never mixed.** `getServerSupabase()` is the data
  client: service-role key, no cookies, used by every fetcher and action.
  `getSessionSupabase()` (`src/lib/supabase/session.ts`) holds the anon key and
  the session cookie and is used by exactly two actions, `signIn` and
  `signOut` (`src/app/actions/auth.ts`). No query runs with a visitor's
  permissions and no fetcher handles a cookie.
- **A signed-out visitor is shown no data.** The root layout renders bare
  `{children}` when `getAccess()` is `locked` — the sidebar prints the current
  track and the week's figures on every page, the login page included if it
  were drawn there — and `/login` imports no fetcher. `signIn` and `signOut`
  call `revalidatePath("/", "layout")` before redirecting, because the layout
  is shared between `/login` and the app and would otherwise keep whichever
  side of that branch it drew first.
- **Signing out does not wait for Supabase's permission.** auth-js removes the
  session cookie only after the Auth server confirms the logout, so a dropped
  connection or a 5xx would leave it in place and the proxy would let the
  "signed-out" owner straight back in. `forgetSession` deletes the session
  cookies itself (`isSessionCookieName`) whatever that call returned.
- **A refused server action is told so in words.** From a tab that outlived
  its session the proxy answers 401 with `Content-Type: text/plain` — exactly
  that, no charset — because Next shows the body of such a response as the
  action's error message and the app's toasts print it. It is not redirected:
  bouncing the tab to `/login` would discard whatever was typed into it.
- **The session cookie is not `httpOnly`**, deliberately: uploads go from the
  browser straight to Storage, and `getBrowserSupabase()` (`createBrowserClient`)
  has to present the session itself. It is `secure` in production builds
  (`SESSION_COOKIE_OPTIONS`, shared by all three clients so they agree).
- **Storage accepts the signed-in owner and nobody else** (migration 0045).
  The twenty `anon` policies of 0003, 0004, 0011 and 0020 are gone; four
  remain, `to authenticated` *and* through `private.is_studio_owner()` — the
  project's oldest account, because the database is never told `OWNER_EMAIL`
  and `authenticated` alone is anyone who can create an account. So **a
  browser upload needs the gate on and the browser signed in**: an install
  with no sign-in cannot upload, and 0045 is applied only after every device
  is signed in. The server is untouched (service-role key bypasses policies).
  A refusal reaches the person as `UPLOAD_REFUSED_MESSAGE`
  (`src/lib/upload-errors.ts`) — every browser upload reports its error
  through `uploadErrorMessage` or `audioUploadErrorMessage`, never Storage's
  raw sentence. `storage-lock.test.ts` replays every storage policy in the
  migrations and fails on one that names `anon`, on a bare `to
  authenticated`, or on a browser-upload bucket with no owner policy: **a new
  bucket the browser writes to gets its policy by extending the four, not by
  copying an old `anon` block.**
- **Public buckets are still public.** `track-images`, `resource-files` and
  `library-artwork` serve a file to anyone holding its exact address, with no
  policy consulted — that is how a cover renders. The addresses carry a
  random UUID and can no longer be listed. Making them private means signing
  every image and PDF address (and `CoverArt`'s optimizer fetching them), and
  has not been done.
- `auth-gate.test.ts` covers the rules, the stamp, the proxy's decisions
  (with Supabase Auth mocked), the matcher's coverage and the data client's
  refusal.
