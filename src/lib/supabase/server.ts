import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import { getAccess, getMachineGrant } from "@/lib/auth/access";

/**
 * The second check behind the sign-in gate.
 *
 * This client holds the service-role key, so it can read and write everything.
 * The proxy (`src/proxy.ts`) is what keeps strangers away from it, and Next's
 * own advice is not to rest on that alone: a matcher change or a moved server
 * action can leave a route outside the proxy without anything looking wrong.
 * So every request this client makes first asks whether the proxy let this
 * visitor in as the owner, and is refused if not. With no `OWNER_EMAIL` there
 * is no gate and this is a pass-through.
 *
 * The one other request it answers is a machine route's: the proxy checked a
 * token and stamped what it may do (`requireMachine` in `access.ts`). That
 * stamp is only ever issued on `/api/machine/` paths, so it opens this client
 * for those route handlers and for nothing a browser can reach.
 *
 * The refusal is an answer, not a thrown error: the client treats a thrown
 * fetch as a dropped connection and retries a read three times over seven
 * seconds. A 401 is final, and comes back as an ordinary `{ error }`.
 */
const ownerOnlyFetch: typeof fetch = async (input, init) => {
  if ((await getAccess()) === "locked" && !(await getMachineGrant())) {
    return Response.json(
      { code: "not_signed_in", message: "Not signed in." },
      { status: 401 },
    );
  }
  return fetch(input, init);
};

// Server-side client. Prefers the service_role key so table access keeps working
// once RLS is enabled on the user tables (service_role bypasses RLS). Falls back
// to the anon key when the secret isn't set — e.g. before it has been added to the
// deploy environment — so nothing breaks during the transition. Storage uploads
// do not come through here: they go from the browser straight to the buckets
// (see `browser.ts` and 0003).
//
// The env check happens lazily inside this function (not at module scope) so a
// missing env var surfaces as a request-time error that the route's error
// boundary can catch, instead of a module-load crash that takes down the app
// before any boundary exists.
export function getServerSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  // Server-only secret. Bypasses Row Level Security. Must never reach the
  // browser, so it is intentionally not prefixed with NEXT_PUBLIC_.
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !anonKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY in environment.",
    );
  }

  return createClient<Database>(url, serviceRoleKey ?? anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: ownerOnlyFetch },
  });
}
