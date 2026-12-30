import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Machine access: a way to let a program in without giving it everything.
 *
 * The app's own server holds one key that can read and write the whole
 * database, and the sign-in gate lets in one person. Neither is something to
 * hand to an analysis script, a scheduled job or somebody else's model: the
 * key is everything, and the session is a password. A machine token is the
 * third thing — a valet key. It opens the routes under `/api/machine/` and
 * nothing else, carries a list of what it may do there (its *scopes*), can be
 * given an end date, and can be taken away without touching any other key.
 *
 * It is deliberately not tied to any vendor: a token is a random string sent
 * as `Authorization: Bearer …`, which every HTTP client, language and agent
 * framework can do.
 *
 * This file is the rules, as pure functions — what a token is, which paths it
 * opens, how one is checked. `src/proxy.ts` applies them to a request,
 * `stamp.ts` carries the answer to the route, and `access.ts` reads it back.
 * See docs/machine-access.md.
 */

/** The only paths a machine token opens. */
export const MACHINE_PATH_PREFIX = "/api/machine";

/**
 * Request header the proxy puts on a machine request it has let in. Like the
 * owner's stamp it is a signed value, not a word a client could send.
 */
export const MACHINE_HEADER = "x-finish-five-machine";

/** Tokens start with this, so one is recognisable in a log or a secret scan. */
export const MACHINE_TOKEN_PREFIX = "ff5_";

export function isMachinePath(pathname: string): boolean {
  return (
    pathname === MACHINE_PATH_PREFIX ||
    pathname.startsWith(`${MACHINE_PATH_PREFIX}/`)
  );
}

/** A token as it is stored: who it is for and what it may do — never the token. */
export type MachineToken = {
  name: string;
  /** SHA-256 of the token, in hex. */
  sha256: string;
  scopes: string[];
  /** Last day it works (UTC), `YYYY-MM-DD`; null for no end date. */
  expires: string | null;
};

/** What a request was let in as. */
export type MachineGrant = Pick<MachineToken, "name" | "scopes" | "expires">;

/**
 * A scope is `<what>.<read|write>` — `tracks.read`, `observations.write`.
 *
 * There is no list of valid scopes here on purpose: a route names the scope
 * it needs (`requireMachine("tracks.read")`), and a token either carries that
 * exact string or it does not. No wildcards — "everything" is not something a
 * valet key should be able to say.
 */
export const SCOPE_PATTERN = /^[a-z][a-z0-9_]*\.(read|write)$/;

/** Lowercase letters, digits, `-` and `_`; it is printed in logs. */
export const TOKEN_NAME_PATTERN = /^[a-z0-9][a-z0-9_-]{0,39}$/;

const SHA256_HEX = /^[0-9a-f]{64}$/;
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** The instant a `YYYY-MM-DD` expiry stops working: the end of that day, UTC. */
function expiryInstant(day: string): number | null {
  const match = DAY.exec(day);
  if (!match) return null;
  const [year, month, date] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const start = Date.UTC(year, month - 1, date);
  // Date.UTC rolls 2027-02-31 over into March; a date that does not exist is
  // a typo, and a typo must not quietly become some other date.
  const back = new Date(start);
  if (
    back.getUTCFullYear() !== year ||
    back.getUTCMonth() !== month - 1 ||
    back.getUTCDate() !== date
  ) {
    return null;
  }
  return start + 24 * 60 * 60 * 1000;
}

/**
 * Read `MACHINE_TOKENS`: a JSON array of `{ name, sha256, scopes, expires? }`.
 *
 * It never throws — the proxy calls it on a request — and it fails *closed*:
 * an entry it cannot fully understand is dropped, not half-honoured. In
 * particular an expiry that will not parse drops the token, because the other
 * reading ("no date I can read, so no end date") turns a typo into a key that
 * never expires. `problems` says what was dropped, without repeating a hash.
 */
export function parseMachineTokens(raw: string | null | undefined): {
  tokens: MachineToken[];
  problems: string[];
} {
  const tokens: MachineToken[] = [];
  const problems: string[] = [];
  if (typeof raw !== "string" || raw.trim() === "") return { tokens, problems };

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { tokens, problems: ["MACHINE_TOKENS is not valid JSON, so no token works."] };
  }
  if (!Array.isArray(parsed)) {
    return { tokens, problems: ["MACHINE_TOKENS must be a JSON array, so no token works."] };
  }

  const seen = new Set<string>();
  parsed.forEach((entry, index) => {
    const where = `MACHINE_TOKENS[${index}]`;
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) {
      problems.push(`${where} is not an object; ignored.`);
      return;
    }
    const { name, sha256, scopes, expires } = entry as Record<string, unknown>;
    if (typeof name !== "string" || !TOKEN_NAME_PATTERN.test(name)) {
      problems.push(`${where} has no usable name; ignored.`);
      return;
    }
    const label = `${where} ("${name}")`;
    if (seen.has(name)) {
      problems.push(`${label} repeats an earlier name; ignored.`);
      return;
    }
    if (typeof sha256 !== "string" || !SHA256_HEX.test(sha256.toLowerCase())) {
      problems.push(`${label} has no sha256 of a token; ignored.`);
      return;
    }
    if (!Array.isArray(scopes)) {
      problems.push(`${label} has no scopes list; ignored.`);
      return;
    }
    const kept: string[] = [];
    for (const scope of scopes) {
      if (typeof scope === "string" && SCOPE_PATTERN.test(scope)) {
        if (!kept.includes(scope)) kept.push(scope);
      } else {
        problems.push(`${label} lists a scope that is not "<what>.read" or "<what>.write"; that scope is ignored.`);
      }
    }
    let until: string | null = null;
    if (expires !== undefined && expires !== null) {
      if (typeof expires !== "string" || expiryInstant(expires) === null) {
        problems.push(`${label} has an expiry that is not a YYYY-MM-DD date; ignored.`);
        return;
      }
      until = expires;
    }
    seen.add(name);
    tokens.push({ name, sha256: sha256.toLowerCase(), scopes: kept, expires: until });
  });

  return { tokens, problems };
}

/**
 * The stored form of a token.
 *
 * A plain SHA-256, not a slow password hash: those exist to make guessing a
 * *human-chosen* secret expensive, and a token is 32 random bytes — there is
 * nothing to guess. What the hash buys is that the environment (and anyone
 * who can read it) holds no working credential.
 */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** The token out of an `Authorization: Bearer <token>` header, or null. */
export function bearerToken(header: string | null | undefined): string | null {
  if (typeof header !== "string") return null;
  const match = /^Bearer[ \t]+(\S+)[ \t]*$/i.exec(header);
  return match ? match[1] : null;
}

export type MachineCheck =
  | { ok: true; grant: MachineGrant }
  | { ok: false; reason: "missing" | "unknown" | "expired" };

/**
 * Whether a presented token is one of the stored ones, and still in date.
 *
 * Every stored hash is compared, in constant time, whether or not an earlier
 * one matched — how long the check takes says nothing about which entry (if
 * any) it was.
 */
export function checkToken(
  tokens: readonly MachineToken[],
  presented: string | null | undefined,
  now: Date,
): MachineCheck {
  if (typeof presented !== "string" || presented === "") {
    return { ok: false, reason: "missing" };
  }
  const digest = Buffer.from(hashToken(presented), "hex");
  let match: MachineToken | null = null;
  for (const token of tokens) {
    const stored = Buffer.from(token.sha256, "hex");
    if (stored.length === digest.length && timingSafeEqual(stored, digest)) {
      match ??= token;
    }
  }
  if (!match) return { ok: false, reason: "unknown" };
  if (match.expires !== null) {
    const until = expiryInstant(match.expires);
    if (until === null || now.getTime() >= until) {
      return { ok: false, reason: "expired" };
    }
  }
  return {
    ok: true,
    grant: { name: match.name, scopes: [...match.scopes], expires: match.expires },
  };
}

/**
 * The configured tokens as Settings lists them: who holds one, what it may
 * do, and whether it still works. Nothing here is secret — no hash, no token.
 */
export function describeMachineTokens(
  raw: string | null | undefined,
  now: Date,
): {
  tokens: (MachineGrant & { expired: boolean })[];
  problems: string[];
} {
  const { tokens, problems } = parseMachineTokens(raw);
  return {
    tokens: tokens.map(({ name, scopes, expires }) => {
      const until = expires === null ? null : expiryInstant(expires);
      return { name, scopes, expires, expired: until !== null && now.getTime() >= until };
    }),
    problems,
  };
}

export function hasScope(grant: MachineGrant, scope: string): boolean {
  return grant.scopes.includes(scope);
}

const NO_STORE = { "Cache-Control": "private, no-store" } as const;

/**
 * The answer to a machine request with no valid token.
 *
 * One answer for every way of not having one — none sent, not recognised,
 * past its date, nothing configured. The caller of an API has no use for the
 * difference that a stranger could not also use; the reason goes to the
 * server's log, where the owner can read it.
 */
export function machineUnauthorized(): Response {
  return Response.json(
    {
      error: "invalid_token",
      message:
        "This route needs a machine token: send `Authorization: Bearer <token>`. The token may be missing, mistyped, expired or revoked.",
    },
    { status: 401, headers: { ...NO_STORE, "WWW-Authenticate": "Bearer" } },
  );
}

/** The answer to a valid token asking for something its scopes do not cover. */
export function machineForbidden(scope: string): Response {
  return Response.json(
    {
      error: "insufficient_scope",
      message: `This token is valid but does not carry the "${scope}" scope.`,
      scope,
    },
    {
      status: 403,
      headers: {
        ...NO_STORE,
        "WWW-Authenticate": `Bearer error="insufficient_scope", scope="${scope}"`,
      },
    },
  );
}
