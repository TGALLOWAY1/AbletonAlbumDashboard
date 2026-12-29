import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  headers: vi.fn(),
  claims: vi.fn(),
}));

vi.mock("next/headers", () => ({ headers: mocks.headers }));

// Stands in for Supabase Auth. A machine route must never get as far as
// asking it anything — several tests below assert `claims` was not called.
vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({ auth: { getClaims: async () => mocks.claims() } }),
}));

import { NextRequest } from "next/server";
import { GET as exportData } from "@/app/api/export/route";
import { GET as whoami } from "@/app/api/machine/whoami/route";
import { getAccess, getMachineGrant, requireMachine } from "@/lib/auth/access";
import { ACCESS_HEADER } from "@/lib/auth/config";
import {
  MACHINE_HEADER,
  MACHINE_PATH_PREFIX,
  MACHINE_TOKEN_PREFIX,
  SCOPE_PATTERN,
  TOKEN_NAME_PATTERN,
  bearerToken,
  checkToken,
  describeMachineTokens,
  hashToken,
  isMachinePath,
  parseMachineTokens,
  type MachineGrant,
} from "@/lib/auth/machine";
import { isOwnerStamp, machineStamp, ownerStamp, readMachineStamp } from "@/lib/auth/stamp";
import { getServerSupabase } from "@/lib/supabase/server";
import { config, proxy } from "@/proxy";

const OWNER = "owner@example.test";
const TOKEN = `${MACHINE_TOKEN_PREFIX}analyzer-token-for-tests`;
const OTHER_TOKEN = `${MACHINE_TOKEN_PREFIX}some-other-token`;

const entry = (over: Record<string, unknown> = {}) => ({
  name: "analyzer",
  sha256: hashToken(TOKEN),
  scopes: ["tracks.read", "observations.write"],
  ...over,
});

function setEnv(env: Record<string, string | undefined>) {
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) vi.stubEnv(key, undefined as unknown as string);
    else vi.stubEnv(key, value);
  }
}

const BASE_ENV = {
  NEXT_PUBLIC_SUPABASE_URL: "http://supabase.test",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "service-key",
};

/** The sign-in gate on or off, with `tokens` as the configured machine tokens. */
function configure(gate: "on" | "off", tokens: unknown = [entry()]) {
  setEnv({
    ...BASE_ENV,
    OWNER_EMAIL: gate === "on" ? OWNER : undefined,
    MACHINE_TOKENS: tokens === null ? undefined : JSON.stringify(tokens),
  });
}

const signedInAs = (email: string | null) =>
  mocks.claims.mockResolvedValue({
    data: email === null ? null : { claims: { email } },
    error: null,
  });

const request = (
  url: string,
  init: { method?: string; headers?: Record<string, string> } = {},
) => new NextRequest(`http://app.test${url}`, init);

const withToken = (token: string) => ({ authorization: `Bearer ${token}` });

/** The header the proxy forwards to the app, as Next encodes it on the response. */
const forwarded = (response: Response, name: string) =>
  response.headers.get(`x-middleware-request-${name}`);

const GRANT: MachineGrant = {
  name: "analyzer",
  scopes: ["tracks.read", "observations.write"],
  expires: null,
};

/** Make the app see a request the proxy stamped with `grant`. */
const arriveStamped = (grant: MachineGrant | null, extra: Record<string, string> = {}) =>
  mocks.headers.mockResolvedValue(
    new Headers({
      ...(grant ? { [MACHINE_HEADER]: machineStamp(grant)! } : {}),
      ...extra,
    }),
  );

beforeEach(() => {
  mocks.headers.mockReset();
  mocks.claims.mockReset();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("a machine token's rules", () => {
  it("opens /api/machine and nothing that merely looks like it", () => {
    expect(isMachinePath("/api/machine")).toBe(true);
    expect(isMachinePath("/api/machine/whoami")).toBe(true);
    expect(isMachinePath("/api/machine/tracks/123/observations")).toBe(true);

    expect(isMachinePath("/api/machinery")).toBe(false);
    expect(isMachinePath("/api/export")).toBe(false);
    expect(isMachinePath("/api/Machine/whoami")).toBe(false);
    // An encoded slash is not a slash: the router would not treat it as one.
    expect(isMachinePath("/api/machine%2Fwhoami")).toBe(false);
    expect(isMachinePath("/tracks")).toBe(false);
    expect(isMachinePath("/")).toBe(false);
  });

  it("names scopes as <what>.read or <what>.write, with no wildcard", () => {
    for (const scope of ["tracks.read", "observations.write", "audio_files.read"]) {
      expect(SCOPE_PATTERN.test(scope), scope).toBe(true);
    }
    for (const scope of ["*", "tracks.*", "tracks", "tracks.delete", "Tracks.read", "tracks.read ", ".read", "a.b.read"]) {
      expect(SCOPE_PATTERN.test(scope), scope).toBe(false);
    }
  });

  it("reads the Authorization header's bearer token and nothing else", () => {
    expect(bearerToken(`Bearer ${TOKEN}`)).toBe(TOKEN);
    expect(bearerToken(`bearer   ${TOKEN}`)).toBe(TOKEN);
    expect(bearerToken(TOKEN)).toBeNull();
    expect(bearerToken(`Basic ${TOKEN}`)).toBeNull();
    expect(bearerToken("Bearer ")).toBeNull();
    expect(bearerToken("Bearer a b")).toBeNull();
    expect(bearerToken(null)).toBeNull();
  });

  it("stores a token as its SHA-256", () => {
    expect(hashToken("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});

describe("MACHINE_TOKENS", () => {
  it("is no tokens when unset or blank", () => {
    for (const raw of [undefined, null, "", "   "]) {
      expect(parseMachineTokens(raw)).toEqual({ tokens: [], problems: [] });
    }
  });

  it("reads each entry's name, hash, scopes and end date", () => {
    const { tokens, problems } = parseMachineTokens(
      JSON.stringify([
        entry({ expires: "2027-06-30" }),
        { name: "cron", sha256: hashToken(OTHER_TOKEN).toUpperCase(), scopes: [] },
      ]),
    );
    expect(problems).toEqual([]);
    expect(tokens).toEqual([
      {
        name: "analyzer",
        sha256: hashToken(TOKEN),
        scopes: ["tracks.read", "observations.write"],
        expires: "2027-06-30",
      },
      { name: "cron", sha256: hashToken(OTHER_TOKEN), scopes: [], expires: null },
    ]);
  });

  it("never throws, and lets nothing in when it cannot be read", () => {
    for (const raw of ["{", "not json", '"a string"', "{}", "42", "null"]) {
      const { tokens, problems } = parseMachineTokens(raw);
      expect(tokens, raw).toEqual([]);
      expect(problems.length, raw).toBe(1);
    }
  });

  it("drops an entry it cannot fully understand, and says which", () => {
    const { tokens, problems } = parseMachineTokens(
      JSON.stringify([
        "nope",
        entry({ name: "Has Spaces" }),
        entry({ name: "no-hash", sha256: "abc" }),
        entry({ name: "no-scopes", scopes: "tracks.read" }),
        entry({ name: "good" }),
        entry({ name: "good", sha256: hashToken(OTHER_TOKEN) }),
      ]),
    );
    expect(tokens.map((t) => t.name)).toEqual(["good"]);
    expect(tokens[0].sha256).toBe(hashToken(TOKEN));
    expect(problems).toHaveLength(5);
    expect(problems.join("\n")).toContain('"no-hash"');
  });

  it("drops a token whose end date will not parse, rather than letting it never end", () => {
    for (const expires of ["soon", "2027-13-01", "2027-02-31", "30/06/2027", 20270630, ""]) {
      const { tokens, problems } = parseMachineTokens(JSON.stringify([entry({ expires })]));
      expect(tokens, String(expires)).toEqual([]);
      expect(problems, String(expires)).toHaveLength(1);
    }
    // Absent and null both mean "no end date" — that is said on purpose.
    expect(parseMachineTokens(JSON.stringify([entry({ expires: null })])).tokens[0].expires).toBeNull();
  });

  it("drops a malformed scope without dropping the token, and grants no more for it", () => {
    const { tokens, problems } = parseMachineTokens(
      JSON.stringify([entry({ scopes: ["tracks.read", "*", "tracks.read", 7, "tracks.admin"] })]),
    );
    expect(tokens[0].scopes).toEqual(["tracks.read"]);
    expect(problems).toHaveLength(3);
  });

  it("never repeats a hash in what it reports", () => {
    const raw = JSON.stringify([entry({ expires: "never" }), entry({ name: "x y" })]);
    expect(parseMachineTokens(raw).problems.join("\n")).not.toContain(hashToken(TOKEN));
  });
});

describe("checking a presented token", () => {
  const { tokens } = parseMachineTokens(
    JSON.stringify([
      entry({ expires: "2027-06-30" }),
      { name: "cron", sha256: hashToken(OTHER_TOKEN), scopes: ["tracks.read"] },
    ]),
  );
  const at = (iso: string) => new Date(iso);

  it("lets in a stored token with exactly its own scopes", () => {
    expect(checkToken(tokens, TOKEN, at("2027-01-01T00:00:00Z"))).toEqual({
      ok: true,
      grant: {
        name: "analyzer",
        scopes: ["tracks.read", "observations.write"],
        expires: "2027-06-30",
      },
    });
    expect(checkToken(tokens, OTHER_TOKEN, at("2040-01-01T00:00:00Z"))).toMatchObject({
      ok: true,
      grant: { name: "cron", scopes: ["tracks.read"] },
    });
  });

  it("refuses no token, an unknown one, and a stored hash used as a token", () => {
    const now = at("2027-01-01T00:00:00Z");
    expect(checkToken(tokens, null, now)).toEqual({ ok: false, reason: "missing" });
    expect(checkToken(tokens, "", now)).toEqual({ ok: false, reason: "missing" });
    expect(checkToken(tokens, `${TOKEN}x`, now)).toEqual({ ok: false, reason: "unknown" });
    // What the environment holds must not itself be a working credential.
    expect(checkToken(tokens, hashToken(TOKEN), now)).toEqual({ ok: false, reason: "unknown" });
    expect(checkToken([], TOKEN, now)).toEqual({ ok: false, reason: "unknown" });
  });

  it("works through its last day (UTC) and not a moment after", () => {
    expect(checkToken(tokens, TOKEN, at("2027-06-30T23:59:59.999Z")).ok).toBe(true);
    expect(checkToken(tokens, TOKEN, at("2027-07-01T00:00:00.000Z"))).toEqual({
      ok: false,
      reason: "expired",
    });
  });
});

describe("what Settings says about the tokens", () => {
  it("lists who holds one, what it may do and whether it still works — and no hash", () => {
    const raw = JSON.stringify([
      entry({ expires: "2027-06-30" }),
      { name: "cron", sha256: hashToken(OTHER_TOKEN), scopes: [] },
      entry({ name: "old", sha256: hashToken("x"), expires: "2026-01-01" }),
      entry({ name: "typo", expires: "someday" }),
    ]);
    const described = describeMachineTokens(raw, new Date("2027-01-01T00:00:00Z"));
    expect(described.tokens).toEqual([
      { name: "analyzer", scopes: ["tracks.read", "observations.write"], expires: "2027-06-30", expired: false },
      { name: "cron", scopes: [], expires: null, expired: false },
      { name: "old", scopes: ["tracks.read", "observations.write"], expires: "2026-01-01", expired: true },
    ]);
    expect(described.problems).toHaveLength(1);
    expect(JSON.stringify(described)).not.toContain(hashToken(TOKEN));
  });
});

describe("the machine stamp", () => {
  it("carries the grant, and only the server can have written it", () => {
    configure("off");
    const stamp = machineStamp(GRANT)!;
    expect(readMachineStamp(stamp)).toEqual(GRANT);

    const [body, signature] = stamp.split(".");
    const widened = Buffer.from(
      JSON.stringify({ n: "analyzer", s: ["tracks.read", "tracks.write"], e: null }),
    ).toString("base64url");
    expect(readMachineStamp(`${widened}.${signature}`)).toBeNull();
    expect(readMachineStamp(`${body}.${"0".repeat(signature.length)}`)).toBeNull();
    expect(readMachineStamp(body)).toBeNull();
    expect(readMachineStamp("")).toBeNull();
    expect(readMachineStamp(null)).toBeNull();
  });

  it("changes with the server's secret, and does not exist without one", () => {
    configure("off");
    const stamp = machineStamp(GRANT)!;
    setEnv({ SUPABASE_SERVICE_ROLE_KEY: "another-key" });
    expect(readMachineStamp(stamp)).toBeNull();

    setEnv({ SUPABASE_SERVICE_ROLE_KEY: undefined });
    expect(machineStamp(GRANT)).toBeNull();
    expect(readMachineStamp(stamp)).toBeNull();
  });

  it("is not the owner's stamp, and the owner's is not it", () => {
    configure("on");
    expect(isOwnerStamp(machineStamp(GRANT))).toBe(false);
    expect(readMachineStamp(ownerStamp())).toBeNull();
  });
});

describe("the proxy, on a machine route", () => {
  const WHOAMI = `${MACHINE_PATH_PREFIX}/whoami`;

  it("is covered by the matcher", () => {
    const pattern = new RegExp(`^${config.matcher[0]}$`);
    expect(pattern.test(WHOAMI)).toBe(true);
    expect(pattern.test(MACHINE_PATH_PREFIX)).toBe(true);
  });

  it.each(["on", "off"] as const)(
    "refuses a request with no token, with the sign-in gate %s",
    async (gate) => {
      configure(gate);
      for (const method of ["GET", "POST"]) {
        const response = await proxy(request(WHOAMI, { method }));
        expect(response.status).toBe(401);
        expect(response.headers.get("www-authenticate")).toBe("Bearer");
        expect(response.headers.get("cache-control")).toContain("no-store");
        expect((await response.json()).error).toBe("invalid_token");
      }
    },
  );

  it.each(["on", "off"] as const)(
    "lets a valid token through, stamped with its own scopes, with the gate %s",
    async (gate) => {
      configure(gate);
      const response = await proxy(request(WHOAMI, { headers: withToken(TOKEN) }));
      expect(response.status).toBe(200);
      expect(readMachineStamp(forwarded(response, MACHINE_HEADER))).toEqual(GRANT);
      // Not the owner, and the token itself goes no further than the proxy.
      expect(forwarded(response, ACCESS_HEADER)).toBeNull();
      expect(forwarded(response, "authorization")).toBeNull();
      expect(response.headers.get("x-middleware-override-headers") ?? "").not.toContain(
        "authorization",
      );
      expect(response.headers.get("cache-control")).toContain("no-store");
    },
  );

  it("gives every way of not having a token the same answer", async () => {
    configure("on", [entry({ expires: "2020-01-01" })]);
    const expired = await proxy(request(WHOAMI, { headers: withToken(TOKEN) }));
    const unknown = await proxy(request(WHOAMI, { headers: withToken(OTHER_TOKEN) }));
    const none = await proxy(request(WHOAMI));
    configure("on", null);
    const unconfigured = await proxy(request(WHOAMI, { headers: withToken(TOKEN) }));
    configure("on", "this is not a list");
    const unreadable = await proxy(request(WHOAMI, { headers: withToken(TOKEN) }));

    const bodies = await Promise.all(
      [expired, unknown, none, unconfigured, unreadable].map(async (r) => {
        expect(r.status).toBe(401);
        return r.text();
      }),
    );
    expect(new Set(bodies).size).toBe(1);
  });

  it("is never opened by a session — not even the owner's", async () => {
    configure("on");
    signedInAs(OWNER);
    const response = await proxy(request(WHOAMI));
    expect(response.status).toBe(401);
    // It did not so much as look at the cookie.
    expect(mocks.claims).not.toHaveBeenCalled();

    // And a token does not make the request the owner's.
    const withBoth = await proxy(request(WHOAMI, { headers: withToken(TOKEN) }));
    expect(withBoth.status).toBe(200);
    expect(forwarded(withBoth, ACCESS_HEADER)).toBeNull();
    expect(mocks.claims).not.toHaveBeenCalled();
  });

  it("never forwards a stamp the client sent", async () => {
    configure("on");
    const forged = {
      [MACHINE_HEADER]: machineStamp({ ...GRANT, scopes: ["everything.write"] })!,
      [ACCESS_HEADER]: ownerStamp()!,
    };

    // On a machine route a forged stamp is not a token…
    expect((await proxy(request(WHOAMI, { headers: forged }))).status).toBe(401);

    // …and beside a real token, the proxy's own stamp replaces it.
    const real = await proxy(request(WHOAMI, { headers: { ...forged, ...withToken(TOKEN) } }));
    expect(readMachineStamp(forwarded(real, MACHINE_HEADER))).toEqual(GRANT);
    expect(forwarded(real, ACCESS_HEADER)).toBeNull();
  });

  it("will not let in a token when the server has no key to sign with", async () => {
    configure("off");
    setEnv({ SUPABASE_SERVICE_ROLE_KEY: undefined });
    const response = await proxy(request(WHOAMI, { headers: withToken(TOKEN) }));
    expect(response.status).toBe(401);
  });

  it("keeps the token out of the log, and records whose it was", async () => {
    configure("off");
    await proxy(request(WHOAMI, { headers: withToken(TOKEN) }));
    await proxy(request(WHOAMI, { headers: withToken(OTHER_TOKEN) }));
    const logged = [console.info, console.warn]
      .flatMap((fn) => vi.mocked(fn).mock.calls)
      .map((call) => call.join(" "))
      .join("\n");
    expect(logged).toContain(`analyzer GET ${WHOAMI}`);
    expect(logged).toContain("refused");
    expect(logged).not.toContain(TOKEN);
    expect(logged).not.toContain(OTHER_TOKEN);
    expect(logged).not.toContain(hashToken(TOKEN));
  });
});

describe("the proxy, everywhere else", () => {
  it("gives a token nothing outside /api/machine", async () => {
    configure("on");
    signedInAs(null);

    const page = await proxy(request("/tracks", { headers: withToken(TOKEN) }));
    expect(page.status).toBe(307);
    expect(page.headers.get("location")).toBe("http://app.test/login?next=%2Ftracks");

    const exportAll = await proxy(request("/api/export", { headers: withToken(TOKEN) }));
    expect(exportAll.status).toBe(307);

    const action = await proxy(
      request("/tracks", { method: "POST", headers: withToken(TOKEN) }),
    );
    expect(action.status).toBe(401);
  });

  it("removes a machine stamp sent to an ordinary path, gate on or off", async () => {
    const forged = { [MACHINE_HEADER]: "" };

    configure("on");
    forged[MACHINE_HEADER] = machineStamp(GRANT)!;
    signedInAs(OWNER);
    const asOwner = await proxy(request("/tracks", { headers: forged }));
    expect(asOwner.status).toBe(200);
    expect(forwarded(asOwner, MACHINE_HEADER)).toBeNull();
    expect(asOwner.headers.get("x-middleware-override-headers") ?? "").not.toContain(
      MACHINE_HEADER,
    );

    configure("off");
    const open = await proxy(request("/tracks", { headers: forged }));
    expect(open.status).toBe(200);
    expect(forwarded(open, MACHINE_HEADER)).toBeNull();
    expect(open.headers.get("x-middleware-override-headers") ?? "").not.toContain(
      MACHINE_HEADER,
    );
  });

  it("still does nothing at all to an ordinary request when no gate is configured", async () => {
    configure("off");
    const response = await proxy(request("/tracks"));
    expect(response.status).toBe(200);
    expect(response.headers.get("x-middleware-override-headers")).toBeNull();
    expect(mocks.claims).not.toHaveBeenCalled();
  });
});

describe("what a machine route reads back", () => {
  it("is the grant the proxy stamped, or nothing", async () => {
    configure("on");
    arriveStamped(GRANT);
    expect(await getMachineGrant()).toEqual(GRANT);

    mocks.headers.mockResolvedValue(new Headers({ [MACHINE_HEADER]: "made-up" }));
    expect(await getMachineGrant()).toBeNull();

    mocks.headers.mockResolvedValue(new Headers());
    expect(await getMachineGrant()).toBeNull();

    mocks.headers.mockRejectedValue(new Error("no request"));
    expect(await getMachineGrant()).toBeNull();
  });

  it("is never the owner", async () => {
    configure("on");
    arriveStamped(GRANT);
    expect(await getAccess()).toBe("locked");
  });

  it("asks for a token even when the app has no sign-in gate", async () => {
    configure("off");
    arriveStamped(null);
    expect(await getAccess()).toBe("open");
    const refused = await requireMachine();
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.response.status).toBe(401);
  });

  it("checks the scope the route names, and says which one is missing", async () => {
    configure("on");
    arriveStamped(GRANT);

    expect(await requireMachine()).toEqual({ ok: true, grant: GRANT });
    expect(await requireMachine("tracks.read")).toEqual({ ok: true, grant: GRANT });

    const refused = await requireMachine("tracks.write");
    expect(refused.ok).toBe(false);
    if (!refused.ok) {
      expect(refused.response.status).toBe(403);
      expect(refused.response.headers.get("www-authenticate")).toContain(
        'scope="tracks.write"',
      );
      expect(await refused.response.json()).toMatchObject({
        error: "insufficient_scope",
        scope: "tracks.write",
      });
    }
  });
});

describe("the data client, for a machine route", () => {
  const stubFetch = () => {
    const fetchMock = vi.fn(
      async () =>
        new Response("[]", { status: 200, headers: { "content-type": "application/json" } }),
    );
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  };

  it("queries for a request the proxy stamped, and for no other", async () => {
    configure("on");
    const fetchMock = stubFetch();

    arriveStamped(GRANT);
    expect((await getServerSupabase().from("tracks").select("id")).error).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    mocks.headers.mockResolvedValue(new Headers({ [MACHINE_HEADER]: "made-up" }));
    const { error } = await getServerSupabase().from("tracks").select("id");
    expect(error?.message).toContain("Not signed in");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("GET /api/machine/whoami", () => {
  it("tells a token what it may do, and reads no data to say so", async () => {
    configure("on");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    arriveStamped({ ...GRANT, expires: "2027-06-30" });

    const response = await whoami();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.json()).toEqual({
      name: "analyzer",
      scopes: ["tracks.read", "observations.write"],
      expires: "2027-06-30",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses without a stamp, gate on or off", async () => {
    for (const gate of ["on", "off"] as const) {
      configure(gate);
      arriveStamped(null);
      expect((await whoami()).status).toBe(401);
    }
  });
});

describe("the whole-database export", () => {
  it("is not something a machine token can ask for", async () => {
    configure("on");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    arriveStamped({ ...GRANT, scopes: ["export.read"] });

    const response = await exportData();
    expect(response.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("the minting script", () => {
  const SCRIPT = path.join(process.cwd(), "scripts/mint-machine-token.mjs");
  const source = readFileSync(SCRIPT, "utf8");
  const mint = (...args: string[]) =>
    execFileSync(process.execPath, [SCRIPT, ...args], {
      encoding: "utf8",
      env: { ...process.env, MACHINE_TOKENS: "" },
      // Its refusals are written to stderr; keep them out of the test output.
      stdio: ["ignore", "pipe", "pipe"],
    });

  it("uses the app's own patterns and prefix", () => {
    // It is plain JavaScript and cannot import the TypeScript rules, so it
    // carries a copy. This is what stops the copy drifting.
    expect(source).toContain(`const TOKEN_NAME_PATTERN = ${TOKEN_NAME_PATTERN};`);
    expect(source).toContain(`const SCOPE_PATTERN = ${SCOPE_PATTERN};`);
    expect(source).toContain(`const MACHINE_TOKEN_PREFIX = "${MACHINE_TOKEN_PREFIX}";`);
  });

  it("prints a token and an entry the app accepts for exactly that token", () => {
    const out = mint("mix-analyzer", "tracks.read", "observations.write", "--expires", "2099-12-31");
    const token = new RegExp(`${MACHINE_TOKEN_PREFIX}[A-Za-z0-9_-]{43}`).exec(out)?.[0];
    const list = out
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.startsWith("[{"))
      .at(-1);
    expect(token).toBeTruthy();
    expect(list).toBeTruthy();
    // The entry never contains the token it is for.
    expect(list).not.toContain(token);

    const { tokens, problems } = parseMachineTokens(list);
    expect(problems).toEqual([]);
    expect(checkToken(tokens, token, new Date("2027-01-01T00:00:00Z"))).toEqual({
      ok: true,
      grant: {
        name: "mix-analyzer",
        scopes: ["tracks.read", "observations.write"],
        expires: "2099-12-31",
      },
    });
  });

  it("refuses a name, scope or date the app would not accept", () => {
    for (const args of [
      [],
      ["Mix Analyzer", "tracks.read"],
      ["ok"],
      ["ok", "everything"],
      ["ok", "tracks.read", "--expires", "2099-02-31"],
      ["ok", "tracks.read", "--expires", "2001-01-01"],
    ]) {
      expect(() => mint(...args), args.join(" ")).toThrow();
    }
  });
});
