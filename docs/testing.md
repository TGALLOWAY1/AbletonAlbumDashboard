# Testing, CI and migrations

What checks this app, where each check runs, and how a migration gets from a
file in this repository to the production database.

## The layers

Think of it as a building inspection: one inspector reads the drawings, one
tests each part on a bench, and one walks through the finished building
turning on the taps. Each finds what the others cannot.

| Layer | Command | What it is | What it catches |
|---|---|---|---|
| Types | `pnpm typecheck` | `tsc --noEmit` | A call that does not fit the thing it calls. |
| Lint | `pnpm lint` | ESLint, Next's rules | Hooks misuse, unused code, known foot-guns. |
| Unit | `pnpm test` | vitest, `src/**/__tests__/` | The rules: every pure module, plus a set of tests that *read the source* to hold an invariant (storage policies, ambiguous embeds, the export manifest, the migration rules). |
| Dead code | `pnpm deadcode` | knip | A file nothing imports, a dependency nothing uses. |
| Browser | `pnpm test:e2e` | Playwright, `e2e/` | The seams: a real browser, the built app, server actions, PostgREST, Auth and a Postgres built from the migrations. Nothing is mocked. |

Before committing: `pnpm typecheck && pnpm lint && pnpm test`. CI runs all
five on every pull request.

## The browser tests

They run the **production build** against the **local Supabase stack** — the
same Postgres, PostgREST, Auth and Storage images Supabase runs, in Docker on
your machine, with every file in `supabase/migrations/` applied to an empty
database.

    supabase start        # once; needs Docker and Supabase CLI 3.8+
    pnpm test:e2e         # builds the app, starts it twice, runs the specs
    supabase stop

`supabase/config.jsonc` is the stack's configuration: only the services the
app uses, and nothing in it is a secret (the local stack's keys are the same
well-known demo keys on every machine).

The app is started twice from one build, because the sign-in gate is decided
by an environment variable read at request time:

- **open** (port 3210) — no `OWNER_EMAIL`, the way a fresh install runs.
- **gated** (port 3211) — `OWNER_EMAIL` set, with an owner account and a
  second, non-owner account created in the local Auth.

| Spec | What it walks through |
|---|---|
| `core-loop.spec.ts` | An empty studio → add a song → add a task → start a session → stop → hand off → find it in the log → tick a task → move the milestone. Each step also checks what reached the database. |
| `phone.spec.ts` | The same track on a phone (`/m/[trackId]`): the redirect, the three tabs, adding and ticking a task, Back, and that no page is wider than the screen. |
| `gate.spec.ts` | Signed out: every page redirects and the login page holds no data; `/api/export`, server actions and router requests are refused. A real non-owner account is turned away. The owner signs in and out. Machine tokens open `/api/machine/*` and nothing else, with the gate on and off. |
| `schema.spec.ts` | No browser: the tables and columns the migrations produced, compared with `src/lib/database.types.ts`. |

Working on one spec:

    E2E_SKIP_BUILD=1 pnpm test:e2e e2e/core-loop.spec.ts --project=desktop

`E2E_SKIP_BUILD` reuses the last build. That build must have been made with
the stack's settings — the `NEXT_PUBLIC_*` values are fixed into the bundle
when it is built — so run without it once first.

The specs share one database and the first is about an empty one, so they
run one at a time, in file order, and `global-setup.ts` empties the studio
before each run. `e2e/support/stack.ts` refuses to connect to anything but a
local address.

### Writing one

- Find things the way a person does: by role and name
  (`getByRole("button", { name: "Save session" })`), not by class.
- After a navigation, `await settled(page)` (or use `visit`). These pages
  arrive in pieces, and for a moment a late piece exists twice.
- Check the database as well as the screen when the point of the step is
  that something was stored.
- A spec that needs a song but is not about creating one uses
  `ensureTrack(name)`.

### What the browser tests found

The first run of the core loop found a real fault, which is the argument for
having them. On Next 16.2 a change that saved correctly sometimes stayed on
screen as "saving" — a new task that could not be ticked or dragged, a ticked
task that stayed in the open list and out of the log — until the next
navigation. About four times in ten on a local production build. The write
always reached the database, and no unit test could have seen it: it was a
race in how the framework applied a server action's streamed response. It
does not occur from Next 16.3; the app is on 16.5.3.

`settled()` deliberately does not wait for the network to go quiet, so the
specs keep acting inside the window where that happened.

The second came from production: a tab left open across an update could not
save a session (docs/conventions.md, "A page from before the last update").
Reproducing it in a browser found two more on the way out of it. Reloading
the wrap-up — the cure — kept the session and emptied every answer, and then
saved the session as zero seconds long. And a refusal a server action
*throws* is shown in a production build as "Minified React error #441",
never as the sentence that was written; every unit test and `pnpm dev` show
the sentence. All three are things only a built app in a browser does, and
none of the specs had ever made a save fail. `e2e/stale-tab.spec.ts` does.

## CI

`.github/workflows/ci.yml`, on every pull request and every push to `main`:

1. **Typecheck, lint, unit tests, dead code.**
2. **Migrations from zero, browser tests.** `supabase start` on an empty
   database is itself a check: a migration that only works on top of
   hand-applied state fails there. Then the browser specs. A failed run
   uploads the Playwright report (screenshots and traces) as an artifact.

Vercel builds and deploys independently of this; CI does not block a deploy
unless you make its jobs *required checks* on `main` (GitHub → Settings →
Branches). That is recommended: it is what turns "the checks exist" into
"nothing merges without them".

## Migrations

### Writing one

- SQL lives in `supabase/migrations/`, numbered `NNNN_name.sql`, contiguous, a
  number used once. Take the next unused one and **re-check before merging** —
  if another PR lands a migration while yours is open, renumber. Two files
  sharing a number leaves the apply order undefined and lets one silently never
  run (this happened: 0026 collided between the resources work and the pin
  work).
- Apply with `supabase db push`, never by pasting into the dashboard SQL
  editor. Hand-application is what let production's recorded history drift out
  of step with the repo; that drift was repaired on 2026-09-04 and the record
  now carries one filename-versioned row per file (see "Migration history" in
  README.md). If a migration has to go in through the Supabase MCP tools, name
  it exactly after the file and repair its recorded version to the `NNNN`
  prefix afterwards, so `db push` keeps agreeing with the directory. Never run
  SQL against production that is not a file in this directory — that is how
  `tracks.sort_order` appeared with no migration to explain it (0033 removed it).
- **Reads must degrade, writes must explain.** Vercel deploys on merge and
  migrations are applied separately, so a shipped build can meet a database
  without its column. A read that hits a missing column retries without it or
  returns empty *and logs which file to run*; it never takes the page down, and
  it never silently reports zero where real data exists (see
  `fetchTaskCompletions`). A write returns a `MIGRATION_*_MISSING_MESSAGE`
  naming the file. Helpers live in `src/lib/migration-errors.ts`.
- Destructive steps (`drop column`, `drop table`) get a `DATA LOSS` note in the
  migration's header comment saying exactly what is lost and whether anything
  read it.

`src/lib/__tests__/migrations.test.ts` checks the naming, the numbering and
the `DATA LOSS` note. The next unused number is whatever follows the last
file in the directory.

What follows is how one gets applied.

### Locally

    supabase start            # applies everything to an empty local database
    supabase db reset         # the same again, from scratch

### Production, by hand

    supabase link --project-ref <ref>     # once
    supabase db push --dry-run            # what would be applied
    supabase db push

### Production, on merge

Merging to `main` applies outstanding migrations to production. Supabase's
GitHub integration does it: the production project is linked to `main`, and
on each merge it runs whatever in `supabase/migrations/` the database has
not recorded. Nobody has to remember.

What that looked like for 0046 (PR #102, 2026-12-30, times UTC):

| | |
|---|---|
| 05:16:15 | merged |
| 05:16:49 | 0046's statements appear in production's Postgres log |
| 05:17:18 | Vercel reports the production deploy ready |

Three things follow from it:

- **The database changes first.** For about half a minute the *previous*
  build runs against the new schema — and for as long as it takes to fix if
  the deploy fails. A migration has to be safe for the build that is already
  live, which is the reason for the two-release rule below.
- **Merging a migration is applying it — a `DATA LOSS` one included.**
  Nothing holds a destructive migration back for a second look. The review
  of the pull request is the only gate, which is why the header has to say
  exactly what is lost.
- **It can fail without anyone hearing.** Before the recorded history was
  repaired (README, "Migration history") four merged migrations never
  reached production and nothing said so. After merging a migration, look:
  the Supabase check on the merge commit should be green, and
  `supabase db push --dry-run` should have nothing to apply.

The integration's *preview* side is not what exercises a migration before it
merges: on #102 its check was skipped and no preview database was made. CI's
`supabase start` is what does that.

**There is deliberately no workflow here that runs `supabase db push`.** One
was added in #102, to run after each production deploy, on the belief that
migrations were still applied by hand. The log above showed the integration
had applied 0046 before that deploy had even finished, so the workflow was
removed: a second thing applying migrations is one too many, and its promise
to hold back a `DATA LOSS` migration could not be kept by whoever is second
in line.

### Removing something the previous build still reads

A merge changes the database about half a minute before the new build is
live (above), so the previous build always meets the new schema — briefly on
a good day, for as long as it takes if the deploy fails or is rolled back.
The reverse happens when a migration fails to apply: the new build meets the
old schema. So a table or column that the *previous* build reads is removed
in two releases, not one:

1. A release that stops reading it (and, if needed, a migration that copies
   what it held somewhere else).
2. Later, once that release is what is running, a migration that drops it.

`track_stages` is mid-way through this. `0046_milestone_from_stages.sql`
copied what the retired stage bars implied into `tracks.milestone` and
stopped new tracks seeding stage rows; the app now reads the table only for
a track with no milestone, on a database that has not had 0046. The table
itself is still there. That build went live and 0046 was applied on
2026-12-30, so the second step is open: a migration that drops
`track_stages` (marked `DATA LOSS`), together with removing
`suggestLegacyMilestones` in `src/lib/data/tracks.ts`, the table's entry in
`EXPORT_TABLES` and its block in `database.types.ts`. Leave it until you
would no longer roll the deploy back past #102 — a build from before it
reads the table on every track page.
