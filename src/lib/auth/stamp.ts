import { createHmac, timingSafeEqual } from "node:crypto";
import { ownerEmail } from "@/lib/auth/config";
import { SCOPE_PATTERN, TOKEN_NAME_PATTERN, type MachineGrant } from "@/lib/auth/machine";

/**
 * The mark the proxy puts on a request it has let in as the owner.
 *
 * The proxy verifies the session; pages and server actions run afterwards and
 * need to know the answer. Passing it in a request header is the sanctioned
 * way to do that, but a bare "owner" would be a value anyone could send. So
 * the value is a keyed hash (an HMAC — a fingerprint that can only be produced
 * by someone holding the key) of a fixed message, keyed with a secret that
 * exists only on the server. A browser cannot forge it, so a request carrying
 * it has been through the proxy and was judged to be the owner's.
 *
 * Which is what lets `getServerSupabase()` refuse to query for anything else:
 * the proxy is the lock on the front door, and this is the stockroom checking
 * the hand-stamp. If a future matcher change ever left a route outside the
 * proxy, that route would get no data rather than all of it.
 */
function stampKey(): string | null {
  const owner = ownerEmail(process.env.OWNER_EMAIL);
  if (!owner) return null;
  // The service-role key is the one secret every deployment of this app
  // already has. Without it the stamp is keyed with the owner's address and
  // the public key instead — forgeable by someone who knows that address, and
  // still no weaker than the proxy alone, which is what there was before.
  const secret =
    process.env.SUPABASE_SERVICE_ROLE_KEY ??
    `${owner}:${process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? ""}`;
  return secret;
}

/** The header value for an owner's request, or null when there is no gate. */
export function ownerStamp(): string | null {
  const key = stampKey();
  if (!key) return null;
  return createHmac("sha256", key).update("finish-five:owner").digest("hex");
}

/** Whether a header value is the stamp. Constant-time, so it cannot be guessed a character at a time. */
export function isOwnerStamp(value: string | null | undefined): boolean {
  const expected = ownerStamp();
  if (!expected || typeof value !== "string") return false;
  const a = Buffer.from(value);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * The mark the proxy puts on a *machine* request it has let in: who the token
 * belongs to and what it may do, signed so that only the proxy can have
 * written it.
 *
 * Same idea as the owner's stamp, with one difference: it says something, so
 * it is `<what it says>.<signature over that>` rather than a bare signature.
 * The key is the service-role key and nothing else — unlike the owner's stamp
 * it has to exist when no sign-in is configured, and there is no weaker
 * fallback: with no server secret there is no machine access at all.
 */
function machineKey(): string | null {
  return process.env.SUPABASE_SERVICE_ROLE_KEY || null;
}

function signMachine(body: string, key: string): string {
  // A different message from the owner's, so neither stamp can pass as the other.
  return createHmac("sha256", key).update(`finish-five:machine:${body}`).digest("hex");
}

/** The header value for a machine request, or null when the server has no key to sign with. */
export function machineStamp(grant: MachineGrant): string | null {
  const key = machineKey();
  if (!key) return null;
  const body = Buffer.from(
    JSON.stringify({ n: grant.name, s: grant.scopes, e: grant.expires }),
  ).toString("base64url");
  return `${body}.${signMachine(body, key)}`;
}

/** The grant a header value carries, or null unless the proxy signed it. */
export function readMachineStamp(value: string | null | undefined): MachineGrant | null {
  const key = machineKey();
  if (!key || typeof value !== "string") return null;
  const dot = value.lastIndexOf(".");
  if (dot <= 0) return null;
  const body = value.slice(0, dot);
  const given = Buffer.from(value.slice(dot + 1));
  const expected = Buffer.from(signMachine(body, key));
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const { n, s, e } = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as {
      n?: unknown;
      s?: unknown;
      e?: unknown;
    };
    if (typeof n !== "string" || !TOKEN_NAME_PATTERN.test(n)) return null;
    if (!Array.isArray(s) || !s.every((x) => typeof x === "string" && SCOPE_PATTERN.test(x))) {
      return null;
    }
    if (e !== null && typeof e !== "string") return null;
    return { name: n, scopes: s as string[], expires: e };
  } catch {
    return null;
  }
}
