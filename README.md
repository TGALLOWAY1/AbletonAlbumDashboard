# Finish Five

> Five tracks. One focus. Finish them.
<img width="1715" height="1099" alt="image" src="https://github.com/user-attachments/assets/544d2a20-c8d3-4665-bd1d-d2759565f6be" />

A focused songwriting/production tracker built around a single constraint:
**only five tracks can be active at a time.** Everything else lives in the
backlog. The dashboard tells you what's stuck, what's next, and which one to
open first.

## Features (V1)

- **Pad Layout Designer** (`/pad-layouts`) — design reusable Push 64 Pads
  performance layouts on an interactive 8×8 grid and read off where each
  instrument goes in Live's 128-cell Drum Rack. Saved layouts, undo/redo, and
  JSON, PNG and CSV export. Needs migration `0039_pad_layouts.sql` to save.
- **Session Starters** — a searchable, filterable gallery of editable creative
  workflows with custom visuals, TikTok inspiration, filming guidance, tracked
  sessions and lightweight wrap-ups. See [setup and architecture](docs/session-starters.md).

- **Dashboard** — active-five card grid with per-track progress, current
  bottleneck, next action, and last-worked timestamp.
- **Recommendation engine** — deterministic scoring (progress + momentum −
  bottleneck − staleness) picks one track and one action to start with.
- **Track Detail** — five-stage production checklist (Idea, Sound Design,
  Arrangement, Mixing, Mastering), bottleneck editor, primary-action editor,
  markdown notes, and audio versions with wavesurfer.js playback.
- **Focus Mode** — minimal-chrome timer with start/pause/resume/stop. Stop
  flows into a full-screen production-logging page (`/focus/log`).
- **Session logging** — break the tracked time down across nine production
  activities (sound design, arrangement, mixing, organization, melody/harmony,
  automation, reference/listening, FX design, other) with +/− 5-min steppers,
  manual entry, and per-activity notes; rate Progress/Impact and Enjoyment 1–5;
  add a general note; and (track sessions) optionally update the bottleneck.
  Live total/untracked/completion summary. Saving persists the session,
  per-activity allocations (`session_activities`), ratings, updates the active
  bottleneck, and bumps `last_worked_at`.
- **All Tracks** — library view with status + tag filters, 5-active-cap
  enforced server-side on activation.
- **Analytics** — avg time/track, completion rate, sessions/week, top
  bottleneck category, plus a category bar chart.

## Stack

- **Next.js 16** (App Router, Turbopack, TS, Server Actions)
- **Tailwind v4** + handwritten Radix-backed shadcn-style components
- **Supabase Postgres** for data, **Supabase Storage** for audio versions
- **wavesurfer.js**, **react-markdown**, **date-fns**, **zod**

## Setup

```bash
pnpm install
cp .env.example .env.local
# Fill in the Supabase URL + anon key from your project's API settings
pnpm dev
```

Required environment variables (see `.env.example`):

| Var | Notes |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Project anon/publishable key |
| `NEXT_PUBLIC_OWNER_ID` | Any UUID — single-user V1 marker |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only secret; the server reads and writes with it |
| `OWNER_EMAIL` | Optional. Turns the sign-in gate on — see below |
| `MACHINE_TOKENS` | Optional. Keys for programs, limited to `/api/machine/*` and the scopes listed — see [docs/machine-access.md](docs/machine-access.md) |
| `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` | Optional, server-only secret. Lets a tab that was open during an update keep saving — see "Deploy" below |

## Sign-in

The app is one person's studio, and out of the box **it has no lock**: anyone
with the address can read and edit everything. Sign-in is built in and turns
on the moment `OWNER_EMAIL` is set. It is off until then on purpose — a build
that locked the door on deploy would lock you out too, before you had an
account.

To turn it on:

1. **Create your account.** Supabase Dashboard → Authentication → Users → Add
   user. Give it your email and a password (tick "Auto Confirm User").
2. **Close sign-ups.** Authentication → Sign In / Providers → turn off "Allow
   new users to sign up". The app only ever lets one address in, but there is
   no reason to let strangers create accounts in your project.
3. **Set `OWNER_EMAIL`** to that email in your host's environment variables
   (Vercel → Project Settings → Environment Variables, Production *and*
   Preview) and redeploy. Locally, add it to `.env.local`.

The next visit asks for the password. Settings → Account shows who is signed
in and has Sign out; until the variable is set, the same card says the app is
open and lists these steps.

How it works, in one paragraph: `src/proxy.ts` (Next 16's name for middleware
— code that runs before every page and action) checks each request for a
Supabase session belonging to `OWNER_EMAIL`, sends anyone else to `/login`,
and stamps what it lets through. The server's database client refuses to run a
query for a request without that stamp, so a route that somehow slipped past
the proxy would get nothing rather than everything. The data layer itself is
unchanged: the server still reads and writes with the service-role key under
`NEXT_PUBLIC_OWNER_ID`.

Forgot the password? Reset it from the same Users screen in Supabase. To turn
the gate off again, remove `OWNER_EMAIL` and redeploy.

**Uploaded files.** Covers, bounces and PDFs live in Supabase Storage, and
the browser sends them there directly. `0045_storage_owner_only.sql` closes
those buckets to everyone but your signed-in account — before it, anyone
holding the project's public key could list, download, replace and delete
them. Three things follow:

- **Apply 0045 only after sign-in is on and you are signed in on every
  device.** A browser that is not signed in cannot upload once it is applied.
  The app then says so ("Storage refused that upload…") rather than failing
  silently; signing out and in again fixes it.
- **Without sign-in there are no uploads.** If you remove `OWNER_EMAIL`, the
  app opens to everyone again and its upload buttons stop working, because
  Storage no longer accepts the anonymous public.
- **Storage listens to the project's oldest account.** That is yours: setup
  creates exactly one. To move the studio to a different login, delete the
  old user in Supabase rather than adding a second one.

One thing is not closed: covers, artwork and PDFs sit in *public* buckets, so
each is still readable by anyone who has its exact web address. Those
addresses are long and random and can no longer be listed, but treat a PDF
you would not want read as not private here. Audio is in private buckets and
is only ever served through short-lived signed links.

## Database

Schema lives in `supabase/migrations/`, numbered `NNNN_name.sql` and applied
in order. Filenames are contiguous and a number is used once — see
"Adding a migration" below.

### Applying them

Use tooling, not the dashboard SQL editor:

```bash
supabase link --project-ref <your-project-ref>   # once
supabase db push                                 # applies everything outstanding
```

Pasting migrations into the dashboard by hand is no longer the convention. It
was how this project ran for its first two dozen migrations, and it cost us:
every applied file had to be remembered rather than recorded, so the project's
migration history drifted out of step with the repo (see "Known drift" below).
`db push` records what it applies, which is the whole point.

In practice you rarely run that yourself, because two things happen without a
person:

- **CI builds the database from this directory alone** on every pull request
  (`supabase start` on an empty Postgres), then compares the result with
  `src/lib/database.types.ts` and runs the browser tests against it. This is
  what exercises a migration against real Postgres before it is merged. (The
  Supabase GitHub integration can also provision a preview database per PR;
  on #102 its check was skipped and none was made, so do not count on it.)
- **Merging to `main` applies outstanding migrations to production.** The
  Supabase GitHub integration does it, about half a minute after the merge
  and before the new build is live. So merging a migration *is* applying it
  — one marked `DATA LOSS` included; the review is the only gate.

Both are described in [docs/testing.md](docs/testing.md), along with the
local stack (`supabase start`) the browser tests run on. After merging a
migration, `supabase db push --dry-run` should have nothing to apply.

### Adding a migration

Take the next unused number. Check `supabase/migrations/` at the moment you
create the file **and** re-check before merging: if another PR lands a
migration first, renumber yours. Two files sharing a number leaves the apply
order undefined and lets one of them silently never run.

A merge changes the database and deploys the app as two separate steps, so
a build can briefly meet a database that is ahead of it — or, when a
migration fails to apply, one without its column. Reads must degrade rather
than throw — see the header of `src/lib/migration-errors.ts`.

### Migration history (drift repaired 2026-09-04)

Production's recorded history now matches this directory one-for-one: one row
per file, versioned by the file's `NNNN` prefix (`0001` … `0033`), which is
what `supabase db push` compares against. The next `db push` should report
nothing to apply and nothing unknown on the remote.

That was not true before. Until 2026-09-04 the recorded versions were
timestamps with no overlap with the filenames, so `db push` refused to run
(`Remote migration versions not found in local migrations directory`) and every
migration was pasted in by hand — which is how the record and the schema drifted
apart. The repair was done in one sitting and found three things worth knowing:

- **Four merged migrations had never reached production** (0029–0032), even
  though the app that needed them had already deployed. 0030 and 0031 in
  particular meant the seven-step finishing checklist and per-variation runs
  could not have worked. Applied.
- **0005 (`analytics_fields`) had been skipped entirely** — no `tracks.genre`,
  `started_at`, `completed_at`, none of its triggers. Nothing in `src/` read
  them, so nothing was visibly broken. Applied, so the schema matches the repo
  rather than the repo being edited to match the accident.
- **Production had a column the repo never defined**: `tracks.sort_order` with
  an index, from a migration applied directly to the project on 2026-08-25 for
  a "manual priority order" that never shipped. Removed by
  `0033_drop_stray_track_sort_order.sql` (a no-op on databases provisioned from
  the repo), so the repo is once again the only source of schema.

After confirming every file's effects were present, the
`supabase_migrations.schema_migrations` rows were replaced with the 33
filename-versioned entries — metadata only, the same thing
`supabase migration repair --status applied` writes.

Migrations landed since the repair are ordinary: `db push` applies them and
records the filename version, nothing else to do. The one exception so far is
0034 (`track_step_notes`), applied on 2026-09-12 through the Supabase MCP
tools, which record a timestamp version; its row was repaired to `0034`
straight afterwards, per the rule below, so the record still reads
`0001` … `0034` and `db push` has nothing to apply.

Keep it that way: apply with `supabase db push` (or, if a migration must be run
from the Supabase MCP tools, name it exactly after the file, e.g.
`0034_whatever`, and then repair the version to `0034` so the record still
lines up). Never apply a migration to production that is not in this
directory.

Tables: `tracks`, `track_stages`, `track_finishing_steps`, `track_variations`
(+ `_steps`), `track_step_notes` (markdown or image notes on one checklist
row), `actions` (tasks, track-level or studio-level), `sessions`,
`session_activities` (per-activity time + notes), `session_types`,
`track_versions`, `suno_experiments` / `suno_candidates`, `albums`,
`resources`, and the `library_*` tables. A trigger bumps
`tracks.last_worked_at` on session insert. (`track_stages` is retired: 0046
copied what it implied into `tracks.milestone` and stopped seeding it; the
table itself goes in a later migration — see "Removing something the previous
build still reads" in docs/testing.md.) The `bottlenecks`
table and `actions.is_primary` were dropped in 0024: the next thing to do on a
track is the top of its task list, not a stored flag.

RLS is **enabled** on every table (0016) but there are no policies: this is a
single-user app, the server reads with the service-role key, and nothing goes
through the anon key at all: Storage's policies admit only the signed-in
owner (`0045_storage_owner_only.sql`). Adding a second user would mean real auth plus
`using (owner_id = auth.uid())` policies.

## Scripts

```
pnpm dev            # next dev (Turbopack)
pnpm build          # production build
pnpm start          # production server
pnpm lint           # eslint
pnpm typecheck      # tsc --noEmit
pnpm test           # unit tests (vitest)
pnpm test:e2e       # browser tests against the local Supabase stack
pnpm deadcode       # unused files and dependencies (knip)
pnpm machine-token  # mint a key for a program
```

`pnpm typecheck && pnpm lint && pnpm test` before committing; CI runs all of
them, and the browser tests, on every pull request. See
[docs/testing.md](docs/testing.md).

## Deploy (Vercel)

1. Push this repo to GitHub.
2. Import into Vercel.
3. Add the env vars above in Project Settings → Environment Variables.
4. Deploy.
5. Turn sign-in on (see "Sign-in" above) before sharing the address with
   anyone — or putting anything in it you would mind a stranger reading.

### A tab left open across an update

A page calls the server's functions by ids the build worked out from a key it
made up. The build keeps that key for 14 days. Deploy after a longer gap and
every id changes at once: a tab that was opened before the update asks for
functions the server no longer has by those names, and can save nothing until
it is reloaded. The app says so when it happens and offers the reload, and
nothing entered is lost by it — but it is one failed save per open tab.

To stop it happening, give the build a key that does not change:

```bash
openssl rand -base64 32
```

Set the output as `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` in Project Settings →
Environment Variables, for Production and Preview, and redeploy. It is a
secret (it also encrypts values a server function closes over), so it goes
in the host's settings and nowhere else. The one update that introduces it
changes the ids one last time. Renaming a file under `src/app/actions/` or a
function in it still changes that function's id, key or no key.

## Project structure

```
src/
  app/
    page.tsx                 Dashboard
    layout.tsx               SiteNav + main shell
    tracks/
      page.tsx               Library
      new/page.tsx           Add Track
      [id]/page.tsx          Detail (Overview / Notes / Versions)
      [id]/edit/page.tsx     Edit metadata
    focus/[trackId]/page.tsx Focus Mode (timer)
    focus/log/page.tsx       Production-logging page (post-session)
    analytics/page.tsx       V1 metrics
    actions/                 Server Actions (one file per resource)
  components/
    ui/                      Radix-backed primitives
    ...                      Feature components
  lib/
    supabase/{server,browser}.ts
    data/{tracks,versions}.ts
    types.ts                 Domain types + helpers
    database.types.ts        Supabase schema types (hand-maintained)
supabase/
  migrations/                SQL migrations
  config.jsonc               The local stack the browser tests run on
e2e/                         Browser tests (Playwright)
docs/                        Why things are the way they are, by area
.github/workflows/           CI, and applying migrations after a deploy
```

## Out of scope (intentional)

The PRD's §9 "Future Features" list is deferred: AI suggestions, Ableton
project integration, collaboration, smart pattern detection. Sign-in is for
one owner; accounts for more than one person would mean replacing `OWNER_ID`
with the signed-in user's id throughout and writing real row-level policies.
