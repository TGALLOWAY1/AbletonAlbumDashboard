import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  ACCESS_HEADER,
  LOGIN_PATH,
  SESSION_COOKIE_OPTIONS,
  isAuthConfigured,
  isOwnerEmail,
  isPublicPath,
  loginHref,
  safeNextPath,
} from "@/lib/auth/config";
import {
  MACHINE_HEADER,
  bearerToken,
  checkToken,
  isMachinePath,
  machineUnauthorized,
  parseMachineTokens,
} from "@/lib/auth/machine";
import { machineStamp, ownerStamp } from "@/lib/auth/stamp";

const SIGNED_OUT_MESSAGE =
  "You've been signed out. Sign in again in a new tab, then retry — this page still has what you typed.";

/**
 * The sign-in gate. Next 16 calls this file "proxy" (it was "middleware"): it
 * runs before every page, server action and route handler the matcher below
 * covers, and decides whether the request goes any further.
 *
 * With no `OWNER_EMAIL` there is no gate and the app is as open as it always
 * was. With one, a request gets through only if it carries a Supabase session
 * that verifies and belongs to that address. Everything else is sent to
 * `/login` (a page load) or refused (a server action, which has no page to
 * land on).
 *
 * `/api/machine/*` is the exception to both halves of that: those routes are
 * for programs, are opened by a machine token and never by a session, and
 * stay locked when there is no gate (`machineGate`, below).
 *
 * The rules themselves are in `src/lib/auth/config.ts`; this file is the part
 * that needs cookies and a response.
 */
export async function proxy(request: NextRequest) {
  // Machine routes have their own lock and are decided before anything else:
  // they need a token whether or not a sign-in is configured, and a browser
  // session never opens them.
  if (isMachinePath(request.nextUrl.pathname)) return machineGate(request);

  if (!isAuthConfigured(process.env.OWNER_EMAIL)) {
    // No gate: nothing to decide. The one thing still worth doing is not
    // passing on a machine stamp somebody sent, since only `machineGate`
    // issues those.
    if (!request.headers.has(MACHINE_HEADER)) return NextResponse.next();
    const unstamped = new Headers(request.headers);
    unstamped.delete(MACHINE_HEADER);
    return NextResponse.next({ request: { headers: unstamped } });
  }

  // Refreshing a session rewrites its cookies. They are collected here and
  // written onto whichever response this request ends up with.
  const refreshed: {
    name: string;
    value: string;
    options: Parameters<NextResponse["cookies"]["set"]>[2];
  }[] = [];
  const noCache: Record<string, string> = {};

  let isOwner = false;
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !anonKey) throw new Error("Supabase URL or anon key is not set.");

    const supabase = createServerClient(url, anonKey, {
      cookieOptions: SESSION_COOKIE_OPTIONS,
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (toSet, headers) => {
          for (const { name, value, options } of toSet) {
            // On the request too, so the page rendered for *this* request
            // reads the new session and not the one that just expired.
            request.cookies.set(name, value);
            refreshed.push({ name, value, options });
          }
          Object.assign(noCache, headers);
        },
      },
    });

    // getClaims verifies the token's signature (or asks the Auth server,
    // for a project on the older shared-secret keys) and refreshes it first
    // if it has expired. getSession would only read the cookie back, and a
    // cookie is whatever the browser chose to send.
    const { data } = await supabase.auth.getClaims();
    const claims = data?.claims;
    isOwner =
      !!claims &&
      claims.is_anonymous !== true &&
      isOwnerEmail(
        typeof claims.email === "string" ? claims.email : null,
        process.env.OWNER_EMAIL,
      );
  } catch (error) {
    // The gate is on and the session could not be checked: closed, not open.
    console.error("[auth] could not verify the session", error);
    isOwner = false;
  }

  // Never forward a stamp the browser sent; only this function issues one.
  const headers = new Headers(request.headers);
  headers.delete(ACCESS_HEADER);
  headers.delete(MACHINE_HEADER);

  const { pathname, searchParams } = request.nextUrl;
  const isRead = request.method === "GET" || request.method === "HEAD";

  let response: NextResponse;
  if (isOwner) {
    if (pathname === LOGIN_PATH && isRead) {
      // Already signed in: the login page has nothing to offer.
      const next = safeNextPath(searchParams.get("next"));
      response = NextResponse.redirect(new URL(next, request.url));
    } else {
      const stamp = ownerStamp();
      if (stamp) headers.set(ACCESS_HEADER, stamp);
      response = NextResponse.next({ request: { headers } });
    }
  } else if (isPublicPath(pathname)) {
    response = NextResponse.next({ request: { headers } });
  } else if (isRead) {
    // `_rsc` is the router's own cache-buster on an in-app navigation; it
    // means nothing in the address the visitor returns to.
    const params = new URLSearchParams(searchParams);
    params.delete("_rsc");
    const search = params.size > 0 ? `?${params}` : "";
    response = NextResponse.redirect(
      new URL(loginHref(pathname, search), request.url),
    );
  } else {
    // A server action from a tab that outlived its session. There is no page
    // to send it to, and bouncing the tab to the login screen would throw
    // away whatever was typed into it — so it is refused in words. Next shows
    // the body of a `text/plain` error (that exact type, no charset) as the
    // action's error message, which is what the app's toasts print.
    response = new NextResponse(SIGNED_OUT_MESSAGE, {
      status: 401,
      headers: { "Content-Type": "text/plain" },
    });
  }

  if (!isOwner) response.headers.set("Cache-Control", "private, no-store");
  for (const { name, value, options } of refreshed) {
    response.cookies.set(name, value, options);
  }
  for (const [name, value] of Object.entries(noCache)) {
    response.headers.set(name, value);
  }
  return response;
}

/**
 * The lock on `/api/machine/*`: a valid machine token, and nothing else.
 *
 * It does not look at cookies. A signed-in owner's browser gets the same 401
 * as a stranger here, which is what makes these routes safe to write for
 * programs — a request cannot be made on the owner's behalf by a page they
 * happen to have open. And it does not depend on `OWNER_EMAIL`: with the
 * sign-in gate off the pages are open, and these routes still are not.
 *
 * What it lets through carries a signed note of whose token it was and what
 * it may do (`machineStamp`), which the route reads with `requireMachine`.
 * The token itself goes no further than this function.
 */
function machineGate(request: NextRequest): NextResponse {
  const { pathname } = request.nextUrl;
  const { tokens, problems } = parseMachineTokens(process.env.MACHINE_TOKENS);
  for (const problem of problems) console.warn(`[machine] ${problem}`);

  const check = checkToken(
    tokens,
    bearerToken(request.headers.get("authorization")),
    new Date(),
  );
  const stamp = check.ok ? machineStamp(check.grant) : null;
  if (!check.ok || !stamp) {
    const why = check.ok ? "the server has no key to sign with" : check.reason;
    console.warn(`[machine] refused ${request.method} ${pathname}: ${why}`);
    const refusal = machineUnauthorized();
    return new NextResponse(refusal.body, {
      status: refusal.status,
      headers: refusal.headers,
    });
  }

  // The owner's record of what was done with a token: which one, and where.
  console.info(`[machine] ${check.grant.name} ${request.method} ${pathname}`);

  const headers = new Headers(request.headers);
  headers.delete(ACCESS_HEADER);
  headers.delete("authorization");
  headers.set(MACHINE_HEADER, stamp);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = {
  // Everything except the framework's own static files. Server actions are
  // POSTs to the page they are used on, so a path left out here is a path
  // whose actions run unchecked — keep this list to files that hold no data.
  // (`/login`, the manifest and the icons are matched and let through above,
  // so they still get a refreshed session.) `auth-gate.test.ts` reads this
  // string and fails if a page path stops matching.
  matcher: ["/((?!_next/static|_next/image).*)"],
};
