import { requireMachine } from "@/lib/auth/access";

export const dynamic = "force-dynamic";

/**
 * `GET /api/machine/whoami` — what the presented token is allowed to do.
 *
 * The first call any program should make: it answers "is my token working,
 * and what may I ask for?" without reading a single row. It is also the
 * template for every machine route that follows — `requireMachine` first,
 * naming the scope the route needs, and nothing before it.
 */
export async function GET() {
  const machine = await requireMachine();
  if (!machine.ok) return machine.response;

  const { name, scopes, expires } = machine.grant;
  return Response.json(
    { name, scopes, expires },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
