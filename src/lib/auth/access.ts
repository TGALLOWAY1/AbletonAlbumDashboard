import { headers } from "next/headers";
import {
  ACCESS_HEADER,
  isAuthConfigured,
  ownerEmail,
  type Access,
} from "@/lib/auth/config";
import {
  MACHINE_HEADER,
  hasScope,
  machineForbidden,
  machineUnauthorized,
  type MachineGrant,
} from "@/lib/auth/machine";
import { isOwnerStamp, readMachineStamp } from "@/lib/auth/stamp";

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
 * A program holding a machine token is not the owner and reads here as
 * whatever a stranger would — see `getMachineGrant()` below.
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

/**
 * The machine token this request was let in with, if any.
 *
 * Separate from `getAccess()` on purpose. That function answers "is this the
 * owner?" for the pages, and a program holding a token is never the owner: it
 * gets no sidebar, no Settings and no export. Keeping the two apart means
 * nothing written against `getAccess()` — past or future — can mistake one
 * for the other. Only the proxy issues the stamp this reads, and only on
 * `/api/machine/` paths. Like `getAccess()` it cannot throw.
 */
export async function getMachineGrant(): Promise<MachineGrant | null> {
  try {
    return readMachineStamp((await headers()).get(MACHINE_HEADER));
  } catch {
    return null;
  }
}

/**
 * The first line of every machine route:
 *
 *     const machine = await requireMachine("tracks.read");
 *     if (!machine.ok) return machine.response;
 *
 * The proxy has already refused a request with no valid token, so this is the
 * second lock — and the only one that knows which scope *this* route needs.
 * It holds whether or not the sign-in gate is configured: an open app does
 * not make its machine routes open. Called with no scope it asks only for a
 * valid token.
 */
export async function requireMachine(
  scope?: string,
): Promise<{ ok: true; grant: MachineGrant } | { ok: false; response: Response }> {
  const grant = await getMachineGrant();
  if (!grant) return { ok: false, response: machineUnauthorized() };
  if (scope !== undefined && !hasScope(grant, scope)) {
    return { ok: false, response: machineForbidden(scope) };
  }
  return { ok: true, grant };
}
