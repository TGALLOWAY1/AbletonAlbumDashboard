# Machine access

How a program — an analysis script, a scheduled job, an agent built on any
model — gets into the app without being handed the keys to all of it.

## The problem it solves

The app has two credentials, and neither is something to give a program:

- **The service-role key.** The server's own key. It reads and writes every
  table and bypasses every policy. Whoever holds it holds the database.
- **The owner's session.** A password, in effect, and it opens every page.

A program that only needs to read a song's bounces and write back a few
observations would, with either, also be able to delete the album. A machine
token is the third thing: a **valet key**. It starts the car and will not open
the boot.

## What a token is

A random string beginning `ff5_`, sent on each request as

    Authorization: Bearer ff5_…

That is all a client has to be able to do, which is every HTTP library in
every language. Nothing about it is tied to a vendor or a model.

Each token has:

| | |
|---|---|
| **a name** | who or what holds it — printed in the server log beside every request it makes |
| **scopes** | what it may do, each written `<what>.read` or `<what>.write` — `tracks.read`, `observations.write` |
| **an end date** (optional) | the last day it works, UTC |

Scopes have no wildcard. A token does exactly what its list says, and a route
asks for exactly one scope by name.

## What it opens

**Only paths under `/api/machine/`.** Presented anywhere else — a page, a
server action, `/api/export` — a token is ignored and the request is treated
as any signed-out visitor's.

And the reverse: **a browser session never opens a machine route**, not even
the owner's. Those routes do not look at cookies at all, so no page the owner
has open can make a request to one on their behalf.

Machine routes stay locked when the app has no sign-in configured
(`OWNER_EMAIL` unset). An open app does not make its programs' routes open.

Today there is one route:

    GET /api/machine/whoami   →   { "name": "…", "scopes": ["…"], "expires": null }

It reads no data. It is the "is my key working, and what am I allowed?" call,
and the template for the routes the analysis work will add.

## Giving a program a token

    pnpm machine-token mix-analyzer tracks.read observations.write --expires 2027-06-30

prints two things:

1. **The token**, once. It is stored nowhere — not by the script, not by the
   app. Give it to the program as a secret (an environment variable in
   wherever it runs), never in a file in a repository.
2. **The entry** for the `MACHINE_TOKENS` environment variable, which holds
   only the token's SHA-256 (a one-way fingerprint — the token cannot be
   recovered from it):

       [{"name":"mix-analyzer","sha256":"…","scopes":["tracks.read","observations.write"],"expires":"2027-06-30"}]

Set `MACHINE_TOKENS` where the app is hosted (Vercel → Settings → Environment
Variables) and redeploy. To add a second token, run the script with the
current value in your shell (`MACHINE_TOKENS='[…]' pnpm machine-token …`) and
it prints the merged list, so adding one cannot drop another.

Then check it:

    curl -H "Authorization: Bearer ff5_…" https://<your app>/api/machine/whoami

Settings shows a **Programs with access** card once the variable is set: each
token's name, scopes and end date, and any entry that could not be read.

## Taking one away

Remove its entry from `MACHINE_TOKENS` and redeploy. Nothing else changes: the
other tokens, the owner's sign-in and the service-role key are untouched.

The redeploy is the cost of keeping the list in an environment variable
rather than a table — there is no "revoke" button that takes effect this
second. For one owner and a handful of programs that is the right trade:
no migration, no screen to protect, and the list of who has a key lives in
one place beside the other secrets. If a token leaks, removing it and
redeploying takes about a minute.

## Writing a machine route

    // src/app/api/machine/tracks/route.ts
    import { requireMachine } from "@/lib/auth/access";

    export const dynamic = "force-dynamic";

    export async function GET() {
      const machine = await requireMachine("tracks.read");
      if (!machine.ok) return machine.response;
      // … read with the ordinary fetchers in src/lib/data/ …
    }

Rules:

- **`requireMachine` is the first line**, naming the scope the route needs.
  A valid token without it gets a 403 that says which scope is missing.
- **The file lives under `src/app/api/machine/`.** That prefix is what the
  proxy locks; a machine route anywhere else is behind the sign-in gate
  instead and no token will reach it.
- **Return the least that answers the question.** The data client behind
  `getServerSupabase()` can read everything once a request is let in, so the
  scope is enforced by what the route chooses to select and return — the
  route is the valet key's cut, not the database.
- **A write validates its input with Zod** like every server action, and
  calls `revalidateTrackSurfaces` if it changes a track.
- **`/api/export` is not, and must not become, a machine route.** A token
  that can download the whole database is the service-role key by another
  name.

## How it is put together

Three small pieces, each in the file its neighbour for the sign-in gate
already lives in:

| File | What it does |
|---|---|
| `src/lib/auth/machine.ts` | The rules, as pure functions: which paths, what a token entry looks like, how one is checked. |
| `src/proxy.ts` (`machineGate`) | Applies them to a request before anything else runs. Refuses with a 401, or lets the request through with a signed note of whose token it was and its scopes. The token itself goes no further. |
| `src/lib/auth/stamp.ts` / `access.ts` | The signed note (`machineStamp`) and the route's reading of it (`requireMachine`). |

The signed note is the same idea as the owner's stamp: the proxy is the lock
on the door, and the route checks the hand-stamp. A request that reached a
machine route without passing the proxy would carry no stamp and get nothing.

Details that are deliberate:

- **Every way of not having a token gets the same answer** — none sent,
  unknown, expired, none configured. The difference is in the server log
  (`[machine] refused GET /api/machine/whoami: expired`), where the owner
  can read it and a stranger cannot.
- **An entry that cannot be fully understood is dropped, not half-honoured.**
  A typo in an end date removes the token; it does not turn into a token
  with no end date.
- **The hash is plain SHA-256**, not a slow password hash. Slow hashes exist
  to make guessing a human-chosen password expensive; a token is 32 random
  bytes and cannot be guessed.
- **A program is never "the owner".** `getAccess()` answers a machine request
  exactly as it would a stranger's, so nothing written for the pages — the
  sidebar, Settings, the export — can mistake one for the other.

`src/lib/__tests__/machine-access.test.ts` covers the rules, the stamp, the
proxy's decisions and the route; `e2e/gate.spec.ts` checks the same against
the built app with sign-in on and off.
