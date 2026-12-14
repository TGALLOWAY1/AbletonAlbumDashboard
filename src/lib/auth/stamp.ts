import { createHmac, timingSafeEqual } from "node:crypto";
import { ownerEmail } from "@/lib/auth/config";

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
