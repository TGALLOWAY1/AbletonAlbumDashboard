import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  headers: vi.fn(),
  claims: vi.fn(),
  cookiesToRefresh: [] as { name: string; value: string; options: object }[],
}));

vi.mock("next/headers", () => ({ headers: mocks.headers }));

// Stands in for Supabase Auth: `claims` is what the session verifies as, and
// `cookiesToRefresh` is what a token refresh would rewrite on the way.
vi.mock("@supabase/ssr", () => ({
  createServerClient: (
    _url: string,
    _key: string,
    options: {
      cookies: {
        setAll: (
          cookies: { name: string; value: string; options: object }[],
          headers: Record<string, string>,
        ) => void;
      };
    },
  ) => ({
    auth: {
      getClaims: async () => {
        if (mocks.cookiesToRefresh.length > 0) {
          options.cookies.setAll(mocks.cookiesToRefresh, {
            "Cache-Control": "private, no-cache, no-store",
          });
        }
        return mocks.claims();
      },
    },
  }),
}));

import { NextRequest } from "next/server";
import { getAccess } from "@/lib/auth/access";
import {
  ACCESS_HEADER,
  isAuthConfigured,
  isOwnerEmail,
  isPublicPath,
  loginHref,
  ownerEmail,
  safeNextPath,
} from "@/lib/auth/config";
import { isOwnerStamp, ownerStamp } from "@/lib/auth/stamp";
import { getServerSupabase } from "@/lib/supabase/server";
import { config, proxy } from "@/proxy";

const OWNER = "owner@example.test";

function setEnv(env: Record<string, string | undefined>) {
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) vi.stubEnv(key, undefined as unknown as string);
    else vi.stubEnv(key, value);
  }
}

function gateOn() {
  setEnv({
    OWNER_EMAIL: OWNER,
    NEXT_PUBLIC_SUPABASE_URL: "http://supabase.test",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key",
    SUPABASE_SERVICE_ROLE_KEY: "service-key",
  });
}

function gateOff() {
  setEnv({
    OWNER_EMAIL: undefined,
    NEXT_PUBLIC_SUPABASE_URL: "http://supabase.test",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key",
    SUPABASE_SERVICE_ROLE_KEY: "service-key",
  });
}

const signedInAs = (email: string | null, extra: object = {}) =>
  mocks.claims.mockResolvedValue({
    data: email === null ? null : { claims: { email, ...extra } },
    error: null,
  });

const request = (
  url: string,
  init: { method?: string; headers?: Record<string, string> } = {},
) => new NextRequest(`http://app.test${url}`, init);

/** The header the proxy forwards to the app, as Next encodes it on the response. */
const forwarded = (response: Response, name: string) =>
  response.headers.get(`x-middleware-request-${name}`);

beforeEach(() => {
  mocks.headers.mockReset();
  mocks.claims.mockReset();
  mocks.cookiesToRefresh.length = 0;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the gate's rules", () => {
  it("is off until OWNER_EMAIL holds an address", () => {
    expect(isAuthConfigured(undefined)).toBe(false);
    expect(isAuthConfigured("")).toBe(false);
    expect(isAuthConfigured("   ")).toBe(false);
    // A placeholder nothing could ever match would lock the owner out.
    expect(isAuthConfigured("your-email-here")).toBe(false);
    expect(isAuthConfigured(" Owner@Example.test ")).toBe(true);
    expect(ownerEmail(" Owner@Example.test ")).toBe(OWNER);
  });

  it("lets in one address, whatever its case, and no other", () => {
    expect(isOwnerEmail("OWNER@example.test", "Owner@Example.test")).toBe(true);
    expect(isOwnerEmail(" owner@example.test ", OWNER)).toBe(true);
    expect(isOwnerEmail("other@example.test", OWNER)).toBe(false);
    expect(isOwnerEmail("owner@example.test.evil", OWNER)).toBe(false);
    expect(isOwnerEmail(null, OWNER)).toBe(false);
    expect(isOwnerEmail(undefined, OWNER)).toBe(false);
    // With no gate configured nobody is "the owner" — there is nothing to match.
    expect(isOwnerEmail("owner@example.test", undefined)).toBe(false);
    expect(isOwnerEmail("", "")).toBe(false);
  });

  it("only ever returns to a path on this site", () => {
    expect(safeNextPath("/tracks?view=gallery")).toBe("/tracks?view=gallery");
    expect(safeNextPath("/tracks/abc/listen?t=84#notes")).toBe(
      "/tracks/abc/listen?t=84#notes",
    );
    for (const hostile of [
      "//evil.example",
      "//evil.example/tracks",
      "/\\evil.example",
      "/\\/evil.example",
      "/\t/evil.example",
      "https://evil.example",
      "javascript:alert(1)",
      "evil.example",
      "",
    ]) {
      expect(safeNextPath(hostile), hostile).toBe("/");
    }
    expect(safeNextPath(null)).toBe("/");
    expect(safeNextPath(undefined)).toBe("/");
    // Back to the login page would be a loop.
    expect(safeNextPath("/login")).toBe("/");
    expect(safeNextPath("/login?next=/login")).toBe("/");
    // A page that merely starts with the same letters is a page.
    expect(safeNextPath("/login-history")).toBe("/login-history");
  });

  it("builds a login link that remembers where you were going", () => {
    expect(loginHref("/")).toBe("/login");
    expect(loginHref("/tracks", "?view=gallery")).toBe(
      "/login?next=%2Ftracks%3Fview%3Dgallery",
    );
  });

  it("serves only the login page and the install assets without a session", () => {
    for (const open of [
      "/login",
      "/manifest.webmanifest",
      "/icon.png",
      "/apple-icon.png",
    ]) {
      expect(isPublicPath(open), open).toBe(true);
    }
    for (const closed of [
      "/",
      "/tracks",
      "/settings",
      "/login/anything",
      "/api/session-starters/media/x",
      "/icon.png/x",
    ]) {
      expect(isPublicPath(closed), closed).toBe(false);
    }
  });
});

describe("the owner stamp", () => {
  it("does not exist without a gate", () => {
    gateOff();
    expect(ownerStamp()).toBeNull();
    expect(isOwnerStamp("owner")).toBe(false);
    expect(isOwnerStamp(null)).toBe(false);
  });

  it("is a keyed hash, not a word a browser could send", () => {
    gateOn();
    const stamp = ownerStamp();
    expect(stamp).toMatch(/^[0-9a-f]{64}$/);
    expect(isOwnerStamp(stamp)).toBe(true);
    expect(isOwnerStamp("owner")).toBe(false);
    expect(isOwnerStamp("true")).toBe(false);
    expect(isOwnerStamp("")).toBe(false);
    expect(isOwnerStamp(null)).toBe(false);
    expect(isOwnerStamp(`${stamp}0`)).toBe(false);
  });

  it("changes with the server's secret", () => {
    gateOn();
    const first = ownerStamp();
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "another-service-key");
    expect(ownerStamp()).not.toBe(first);
    expect(isOwnerStamp(first)).toBe(false);
  });
});

describe("the proxy", () => {
  it("covers every path but the framework's static files", () => {
    // Next compiles the matcher itself; this reads the same source string the
    // way it does, so a matcher that stops covering pages fails here.
    expect(config.matcher).toHaveLength(1);
    const source = readFileSync(
      path.resolve(__dirname, "../../proxy.ts"),
      "utf8",
    );
    // The value has to be a literal for Next to read it at build time.
    expect(source).toContain(`matcher: [${JSON.stringify(config.matcher[0])}]`);

    const matches = (p: string) => new RegExp(`^${config.matcher[0]}$`).test(p);
    for (const gated of [
      "/",
      "/tracks",
      "/tracks/abc/listen",
      "/m/abc",
      "/settings",
      "/focus/log",
      "/api/session-starters/media/abc",
      "/login",
      "/icon.png",
      "/manifest.webmanifest",
      "/some-page-added-next-year",
    ]) {
      expect(matches(gated), gated).toBe(true);
    }
    for (const skipped of [
      "/_next/static/chunks/app.js",
      "/_next/image",
    ]) {
      expect(matches(skipped), skipped).toBe(false);
    }
  });

  it("does nothing at all when no gate is configured", async () => {
    gateOff();
    const response = await proxy(request("/tracks"));
    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
    expect(mocks.claims).not.toHaveBeenCalled();
  });

  it("sends a signed-out page load to the login page, remembering the page", async () => {
    gateOn();
    signedInAs(null);
    const response = await proxy(request("/tracks?view=gallery&_rsc=abc12"));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe(
      "http://app.test/login?next=%2Ftracks%3Fview%3Dgallery",
    );
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it("refuses a signed-out server action instead of redirecting it", async () => {
    gateOn();
    signedInAs(null);
    const response = await proxy(
      request("/tracks", { method: "POST", headers: { "next-action": "abc" } }),
    );
    expect(response.status).toBe(401);
  });

  it("lets the login page and install assets through, unstamped", async () => {
    gateOn();
    signedInAs(null);
    for (const open of ["/login", "/manifest.webmanifest", "/icon.png"]) {
      const response = await proxy(request(open));
      expect(response.status, open).toBe(200);
      expect(forwarded(response, ACCESS_HEADER), open).toBeNull();
    }
    // Signing in is a POST to the login page.
    const post = await proxy(request("/login", { method: "POST" }));
    expect(post.status).toBe(200);
  });

  it("stamps the owner's requests and nobody else's", async () => {
    gateOn();
    signedInAs("Owner@Example.test");
    const response = await proxy(request("/tracks"));
    expect(response.status).toBe(200);
    expect(forwarded(response, ACCESS_HEADER)).toBe(ownerStamp());

    signedInAs("other@example.test");
    const other = await proxy(request("/tracks"));
    expect(other.status).toBe(307);
    expect(other.headers.get("location")).toBe(
      "http://app.test/login?next=%2Ftracks",
    );

    // An anonymous Supabase session is not an account, whatever it claims.
    signedInAs(OWNER, { is_anonymous: true });
    expect((await proxy(request("/tracks"))).status).toBe(307);
  });

  it("never forwards a stamp the browser sent", async () => {
    gateOn();
    signedInAs(null);
    const forged = { [ACCESS_HEADER]: ownerStamp()! };

    const gated = await proxy(request("/tracks", { headers: forged }));
    expect(gated.status).toBe(307);

    // On a path that is let through, the forged header is removed on the way.
    const open = await proxy(request("/login", { headers: forged }));
    expect(open.status).toBe(200);
    expect(forwarded(open, ACCESS_HEADER)).toBeNull();
    expect(open.headers.get("x-middleware-override-headers") ?? "").not.toContain(
      ACCESS_HEADER,
    );
  });

  it("sends a signed-in owner away from the login page", async () => {
    gateOn();
    signedInAs(OWNER);
    const response = await proxy(request("/login?next=%2Fsettings"));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("http://app.test/settings");

    const hostile = await proxy(request("/login?next=%2F%2Fevil.example"));
    expect(hostile.headers.get("location")).toBe("http://app.test/");
  });

  it("fails closed when the session cannot be checked", async () => {
    gateOn();
    mocks.claims.mockRejectedValue(new Error("auth server unreachable"));
    expect((await proxy(request("/tracks"))).status).toBe(307);

    // …and when the app is misconfigured, rather than waving everyone in.
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    signedInAs(OWNER);
    expect((await proxy(request("/tracks"))).status).toBe(307);
  });

  it("passes a refreshed session on to both the page and the browser", async () => {
    gateOn();
    signedInAs(OWNER);
    mocks.cookiesToRefresh.push({
      name: "sb-test-auth-token",
      value: "fresh",
      options: { path: "/" },
    });
    const response = await proxy(request("/tracks"));
    expect(response.headers.get("set-cookie")).toContain(
      "sb-test-auth-token=fresh",
    );
    // The page rendered for this request has to see the new session too.
    expect(forwarded(response, "cookie")).toContain("sb-test-auth-token=fresh");
    expect(response.headers.get("cache-control")).toContain("no-store");
  });
});

describe("what the app reads back", () => {
  it("is open with no gate, without looking at the request", async () => {
    gateOff();
    expect(await getAccess()).toBe("open");
    expect(mocks.headers).not.toHaveBeenCalled();
  });

  it("is the owner only with the proxy's stamp", async () => {
    gateOn();
    mocks.headers.mockResolvedValue(
      new Headers({ [ACCESS_HEADER]: ownerStamp()! }),
    );
    expect(await getAccess()).toBe("owner");

    mocks.headers.mockResolvedValue(new Headers({ [ACCESS_HEADER]: "owner" }));
    expect(await getAccess()).toBe("locked");

    mocks.headers.mockResolvedValue(new Headers());
    expect(await getAccess()).toBe("locked");
  });

  it("is locked, not broken, when there is no request to read", async () => {
    gateOn();
    mocks.headers.mockRejectedValue(new Error("outside a request scope"));
    expect(await getAccess()).toBe("locked");
  });
});

describe("the data client", () => {
  const stubFetch = () => {
    const fetchMock = vi.fn(
      async () =>
        new Response("[]", {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  };

  it("will not query for a request the proxy did not let in", async () => {
    gateOn();
    const fetchMock = stubFetch();
    mocks.headers.mockResolvedValue(new Headers());

    const { data, error } = await getServerSupabase().from("tracks").select("id");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(data).toBeNull();
    expect(error?.message).toContain("Not signed in");
  });

  it("queries for the owner, and for everyone when there is no gate", async () => {
    gateOn();
    const fetchMock = stubFetch();
    mocks.headers.mockResolvedValue(
      new Headers({ [ACCESS_HEADER]: ownerStamp()! }),
    );
    expect((await getServerSupabase().from("tracks").select("id")).error).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    gateOff();
    mocks.headers.mockResolvedValue(new Headers());
    expect((await getServerSupabase().from("tracks").select("id")).error).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("pages a signed-out visitor can reach", () => {
  const read = (file: string) =>
    readFileSync(path.resolve(__dirname, "../..", file), "utf8");

  it("draw no data: the layout drops its chrome and the login page reads nothing", () => {
    const layout = read("app/layout.tsx");
    expect(layout).toContain('(await getAccess()) === "locked"');
    // The sidebar must sit on the signed-in side of that branch.
    expect(layout.indexOf("locked ? (")).toBeGreaterThan(-1);
    expect(layout.indexOf("<Sidebar />")).toBeGreaterThan(
      layout.indexOf("locked ? ("),
    );

    for (const file of [
      "app/login/page.tsx",
      "components/auth/login-form.tsx",
      "app/actions/auth.ts",
    ]) {
      const source = read(file);
      expect(source, file).not.toContain("getServerSupabase");
      expect(source, file).not.toContain("@/lib/data/");
    }
  });
});
