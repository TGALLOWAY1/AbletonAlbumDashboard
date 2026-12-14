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
import { ownerStamp } from "@/lib/auth/stamp";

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
 * The rules themselves are in `src/lib/auth/config.ts`; this file is the part
 * that needs cookies and a response.
 */
export async function proxy(request: NextRequest) {
  if (!isAuthConfigured(process.env.OWNER_EMAIL)) return NextResponse.next();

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

export const config = {
  // Everything except the framework's own static files. Server actions are
  // POSTs to the page they are used on, so a path left out here is a path
  // whose actions run unchecked — keep this list to files that hold no data.
  // (`/login`, the manifest and the icons are matched and let through above,
  // so they still get a refreshed session.) `auth-gate.test.ts` reads this
  // string and fails if a page path stops matching.
  matcher: ["/((?!_next/static|_next/image).*)"],
};
