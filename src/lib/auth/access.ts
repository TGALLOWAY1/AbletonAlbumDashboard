import { headers } from "next/headers";
import {
  ACCESS_HEADER,
  isAuthConfigured,
  ownerEmail,
  type Access,
} from "@/lib/auth/config";
import { isOwnerStamp } from "@/lib/auth/stamp";

/**
 * What this request may see.
 *
 * `src/proxy.ts` decides who gets in, before any page or server action runs,
 * and stamps the requests it lets through as the owner (see `stamp.ts`). This
 * reads that stamp back. It does not ask Supabase again: the proxy has just
 * done so, and a second round trip on every page would buy the same answer.
 *
 * Three callers: the root layout (no sidebar for a visitor who is not signed
 * in), the Account card in Settings, and `getServerSupabase()`, which will not
 * run a query for a locked request.
 *
 * It cannot throw — the root layout calls it on every page — and when the gate
 * is on, anything it cannot confirm is `locked`.
 */
export async function getAccess(): Promise<Access> {
  if (!isAuthConfigured(process.env.OWNER_EMAIL)) return "open";
  try {
    const stamped = (await headers()).get(ACCESS_HEADER);
    return isOwnerStamp(stamped) ? "owner" : "locked";
  } catch {
    return "locked";
  }
}

/** The address the gate is keyed to — only ever shown to the signed-in owner. */
export function configuredOwnerEmail(): string | null {
  return ownerEmail(process.env.OWNER_EMAIL);
}
