# Finish Five — Repo Notes for Claude

An album-in-progress dashboard for tracks built in Ableton. Helps the user see where each song stands, run focused sessions, and finish songs.

**This file is the rules; `docs/` is the reasoning.** Each rule below is the
one-line form of something explained — with the fault it was written after —
in the doc for its area. Read that doc before changing the area, and when the
code changes, change the doc with it. A rule that seems arbitrary has a
reason there.

## Stack

- Next.js 16.5 (app router) + React 19
- Tailwind CSS 4 + shadcn/ui (Radix primitives under the hood)
- Supabase (`@supabase/ssr`) for data + auth
- TypeScript 5, Zod for validation
- Package manager: `pnpm`

## Scripts

- `pnpm dev` — local dev server
- `pnpm build` — production build
- `pnpm lint` — ESLint (Next.js config)
- `pnpm typecheck` — `tsc --noEmit`
- `pnpm test` — vitest (unit tests in `src/**/__tests__/`)
- `pnpm test:e2e` — Playwright against the local Supabase stack (`supabase start` first)
- `pnpm deadcode` — knip: unused files and dependencies
- `pnpm machine-token` — mint a key for a program

Run `pnpm typecheck && pnpm lint && pnpm test` before committing. CI runs
those, the dead-code check and the browser tests on every pull request.

## Where things are

- Desktop track detail → `src/app/tracks/[id]/page.tsx`
- Mobile track detail → `src/app/m/[trackId]/page.tsx`
- Dashboard → `src/app/page.tsx`; widgets in `src/components/dashboard/`, their registry in `src/lib/dashboard/widgets.ts`
- Server actions live under `src/app/actions/`.
- Data fetchers live under `src/lib/data/`.
- The sign-in gate → `src/proxy.ts`, rules in `src/lib/auth/`
- Routes for programs → `src/app/api/machine/`
- Migrations → `supabase/migrations/`; the local stack's config → `supabase/config.jsonc`
- Browser tests → `e2e/`; CI → `.github/workflows/ci.yml`

## The docs

| Area | Read | Covers |
|---|---|---|
| Track pages, tasks, the log, `/tracks` | [docs/track-workspace.md](docs/track-workspace.md) | The three-surface workspace, the header, task order and Undo, workflow-step notes, the timeline, the library's view/sort/search. |
| Dashboard | [docs/dashboard.md](docs/dashboard.md) | The pinned shortlist, studio tasks, the toolbar, and the widget system: grid maths, registry, layout document, the surface, and its easy-to-break rules. |
| Focus sessions | [docs/focus-sessions.md](docs/focus-sessions.md) | Three ways time is recorded, the hand-off, the wrap-up, the phone's action bar, "Resume production". |
| Finishing songs | [docs/completion.md](docs/completion.md) | Milestones, hours remaining, arrangement; session kinds and the planner; palette and reference; Listen & Identify and refinement; recommendations, completion mode, the finish line, the export checklist. |
| Progress | [docs/analytics.md](docs/analytics.md) | `/analytics`, the one range control, the heatmap's geometry, "Where the time went". |
| Resources, library | [docs/resources.md](docs/resources.md) | Categories and their order, tags, shelves, the activity map, ratings, covers. |
| Pad layouts | [docs/pad-layouts.md](docs/pad-layouts.md) | The Push/Drum Rack model, the mapping, touch behaviour, persistence. |
| Sign-in | [docs/sign-in.md](docs/sign-in.md) | The gate, the proxy and its stamp, the two server clients, Storage's owner-only policies. |
| Programs | [docs/machine-access.md](docs/machine-access.md) | Machine tokens: scopes, `/api/machine/*`, minting, revoking, writing a route. |
| Export | [docs/export.md](docs/export.md) | The manifest, why a failed read fails the download. |
| Conventions | [docs/conventions.md](docs/conventions.md) | Triggers, embeds, chrome, Back, toasts, a page from before the last update, artwork, 16px fields, container layouts, the phone's width. |
| Tests, CI, migrations | [docs/testing.md](docs/testing.md) | The test layers, the local stack, writing a browser test, CI, how a migration is written and applied. |
| Session starters | [docs/session-starters.md](docs/session-starters.md) | The starter gallery and its storage. |

## Feature parity rule (desktop ↔ mobile)

**Any track-level user-facing feature on `/tracks/[id]` must also work on `/m/[trackId]`, and vice versa.** Add it to both pages in the same PR.

Exceptions: features that are genuinely platform-specific — e.g. Ableton `.als` file-path copy (desktop-only by nature), camera capture (mobile-only). Document the exception in the PR description.

Reviewers should reject single-platform additions that have no platform-specific justification.

### How to share components between the two surfaces

Prefer **one component with a `variant` prop** over forking files. Existing examples:

- `TrackTodoList.variant: "desktop" | "mobile" | "widget"` — `src/components/mobile/track-todo-list.tsx`
- `TrackHeaderBar.variant: "desktop" | "mobile"` — `src/components/track/track-header-bar.tsx`
- `TrackMilestoneStrip.variant: "desktop" | "mobile"` — `src/components/track/track-milestone-strip.tsx`
- `TrackLogPane.variant: "desktop" | "mobile"` — `src/components/track/track-log-pane.tsx`
- `PinTrackButton.variant: "desktop" | "mobile"` — `src/components/track/pin-track-button.tsx`
- `TrackSunoSection.variant: "desktop" | "mobile"` — `src/components/suno/track-suno-section.tsx`

Variant prop controls sizing (tap targets vs. compact desktop), not behavior. Server actions, optimistic reducers, and data shapes stay shared.

The `src/components/mobile/` directory currently holds components used on **both** platforms (legacy from when they were mobile-only). New shared components should land directly in `src/components/`; renaming the existing directory is a tracked follow-up, not blocking work.

### Known parity gaps (snapshot — file follow-ups under the rule above)

None currently. Both pages mount the same `TrackHeaderBar`, `TrackTodoList`,
`NotesEditor` and `TrackLogPane`, and link to the same shared routes
(`/tracks/[id]/edit`, `/finishing/[stepKey]`, `/arrangement`, `/palette`,
`/listen`, `/refine`, `/finish`). The only difference is arrangement — three
columns vs. three tabs. The `.als` file-path copy is desktop-only (documented
exception). `e2e/phone.spec.ts` exercises the phone page.

## Rules

### Migrations and data — [docs/testing.md](docs/testing.md)

- A migration is `supabase/migrations/NNNN_name.sql`: the next unused number,
  contiguous, used once. **Re-check the number before merging.**
- **Merging to `main` applies a migration to production** (Supabase's GitHub
  integration, within a minute, before the new build is live). By hand it is
  `supabase db push`, never pasting into the dashboard. **Never run SQL
  against production that is not a file in that directory.** If one must go in through the Supabase MCP
  tools, name it after the file and repair its recorded version to `NNNN`.
- **Reads must degrade, writes must explain.** A read that meets a missing
  column or table retries without it or returns empty and logs which file to
  run — never takes the page down, never reports zero where data exists. A
  write returns a `MIGRATION_*_MISSING_MESSAGE`. Helpers:
  `src/lib/migration-errors.ts`.
- A `drop table` / `drop column` carries a `DATA LOSS` note in the file's
  header. **Nothing holds it back: merging it runs it**, so the review of the
  pull request is the only gate.
- **Something the previous build still reads is removed in two releases**:
  stop reading it, then drop it later. (`track_stages` is mid-way.)
- A new table goes in `EXPORT_TABLES` (`src/lib/export/manifest.ts`) and
  `src/lib/database.types.ts` in the same PR; a column that points at a
  stored file goes in `FILE_COLUMNS`.
- An embed across two tables joined by more than one foreign key names the
  key (`tracks!track_versions_track_id_fkey!inner(…)`).
- Narrow a null match with `.is("track_id", null)`, never `.eq(…, null)`.
- Never write `sessions.duration_seconds` (generated). After editing or
  deleting a session, put `tracks.last_worked_at` back in step
  (`src/lib/session-last-worked.ts`).

### Sign-in, programs, export — [docs/sign-in.md](docs/sign-in.md), [docs/machine-access.md](docs/machine-access.md), [docs/export.md](docs/export.md)

- The gate is off until `OWNER_EMAIL` is set and fails closed once it is.
- **Never add a page path to the proxy matcher's exclusions**, and keep the
  matcher a string literal. A new public path goes in `PUBLIC_PATHS` and
  reads no data.
- Two server clients, never mixed: `getServerSupabase()` (service role, no
  cookies) for every fetcher and action; `getSessionSupabase()` only in
  `signIn` / `signOut`.
- A signed-out visitor is shown no data: `/login` imports no fetcher, and
  the root layout draws no chrome when `getAccess()` is `locked`.
- **A program is never the owner.** A machine route lives under
  `src/app/api/machine/`, starts with `requireMachine("<what>.read|write")`,
  and returns the least that answers the question. A session never opens a
  machine route; a token opens nothing else.
- `/api/export` is not a public path and not a machine route, and must never
  become either.
- A new bucket the browser writes to gets its policy by extending the four
  owner policies (`private.is_studio_owner()`), never by copying an `anon`
  block. Browser upload errors go through `uploadErrorMessage` /
  `audioUploadErrorMessage`.
- Never commit a secret; a machine token is stored only as its SHA-256.

### Components and server actions — [docs/conventions.md](docs/conventions.md)

- Server components are the default; `"use client"` only for state, refs or
  browser APIs.
- **A client component that opens from a trigger renders that trigger
  itself** (take its label or classes as props; never the trigger as
  `children` into `asChild` from a server component). Pass it the fields it
  reads, not a whole `TrackWithDetails`.
- A helper a server component calls must not live in a `"use client"` file.
- Server actions that mutate a track call `revalidateTrackSurfaces(trackId)`;
  ones that mutate a resource call `revalidateResourceSurfaces`. Do not
  hand-roll `revalidatePath` lists.
- **Root-layout chrome never throws on a read** — it catches, logs
  (`logSupabaseError`) and degrades. A dashboard *widget* does the opposite:
  it throws, and its own error boundary costs one card.
- User-facing errors go through `useToast()`, never `window.alert()`. Write
  the message for the person — never a raw Zod string.
- **A caught error goes to `toastError(e)`, whole — never
  `toast(e.message)`** (ESLint refuses it): a page from before the last
  update and anything thrown on the server in production both arrive in the
  framework's words.
- **A server action that refuses returns its reason (`{ error }`).** A
  thrown message never reaches the browser in a production build. (Older
  actions still throw — a known gap; do not add to it.)
- **A page that asks for a reload makes the reload free first.** The
  wrap-up's answers live on the session (`ctx.wrapUp`), never in component
  state; a session's times come from when it was stopped (`loggedWindow`),
  never from when a page opened.
- Optimistic UI uses React 19's `useOptimistic` (see `TrackTodoList`).
- Never fork `TrackTodoList` or its actions; they take
  `trackId: string | null`.

### Navigation, chrome, small screens — [docs/conventions.md](docs/conventions.md)

- **A control that says Back is a `BackLink`**, never a `<Link>` to the
  parent. A change of view *replaces* the history entry; a page that is
  finished with is replaced or unwound (`replaceRoute`, `leaveFor`).
- A nav destination is never a page that redirects. `leaveFor` does not
  `router.refresh()` after `router.replace()`.
- Persistent chrome is `position: fixed`, **never `sticky`**, with its
  classes in `APP_CHROME` (`src/lib/layout-chrome.ts`).
- Artwork renders through `CoverArt`, never a bare `<img>`; the caller is
  `relative` with its own dimensions and passes an honest `sizes`.
- A file input on the track page is a `FilePicker`.
- **Form fields are 16px on touch screens** — do not give a field an
  arbitrary size (`text-[13px]`), and never use `maximum-scale=1`.
- A page that is one column on a phone gets its desktop arrangement from its
  *own* width (`@container`, `@3xl:`), not `md:`/`lg:`; the phone's markup
  does not change.
- **Nothing is wider than a phone's screen.** User text wraps
  (`wrap-anywhere`), code blocks scroll in place, button labels that can hold
  a name truncate.
- Styling is Tailwind utilities with `cn()`; no CSS modules.
- A view preference (sort, tab, range, layout, selected track) lives in the
  URL; a control owns one query param and merges the rest with
  `mergeQuery()`.

### What a song's state is — [docs/track-workspace.md](docs/track-workspace.md), [docs/completion.md](docs/completion.md), [docs/focus-sessions.md](docs/focus-sessions.md)

- **There is no stored "next action" and no "bottleneck".** The next thing
  to do is the top of the open task list (`nextTask`, derived in
  `attachDetails`); a hand-off sets it through `planNextAction`.
- **There are no completion percentages**, rings or bars. A song's state is
  its milestone (a pointer, never a ladder), its hours remaining and its
  arrangement.
- Hours remaining is typed, never calculated. No estimate is "Unestimated" —
  never zero, never silently part of a total.
- **Nothing is counted in a stored tally.** Goals, learned resources,
  finished songs, listens and trends are measured from rows each time.
- The shortlist is the pinned tracks. `setTrackPinned` is the only writer and
  holds the cap; `status` means only where a track is in its life.
- A session's kind is asked once; the mappings to session types and
  activities may say "nothing matches" — **never guess one**.
- The planner and recommendations never invent work: with nothing to go on,
  the plan is the first step that would give them something.
- An observation is not a task, and a capture never interrupts playback — no
  confirm step, modal or required field.
- The only gate on finishing is the last: `finishTrack` refuses without
  `exportConfirmed`. Completion mode locks nothing.
- A task's `category` is free text: read it through `toStageKey`, and
  `updateTrackTodoDetails` writes only the keys it was passed.
- Deleting a task is *held*, not deleted and re-created, so Undo returns the
  same row.
- A reference track's sections never appear in `ArrangementStrip` or on the
  dashboard.
- The browser cannot watch a folder, read a project's modified date or
  launch Ableton — never claim it does.

### Dashboard widgets — [docs/dashboard.md](docs/dashboard.md)

- To add a widget: one entry in `WIDGETS`, one component, one line in the
  renderer map. Nothing else changes.
- **A widget is never told its size** — it uses container queries on
  `widget` (`@sm/widget:`, `widget-h3:` …). Where widgets go is CSS, never
  measured in the browser.
- `readLayout` is the only way a stored layout enters the app and never
  throws; changing the stored shape means bumping `LAYOUT_VERSION` and
  adding to `UPGRADES`.
- Edit mode edits a draft; a save is conditional on the revision it was
  based on; unsaved changes are never lost without asking.
- A drag is computed from the layout as it was when the drag began. Only the
  12-column grid is dragged; on a phone a widget is as tall as its content,
  with no scroll box inside the scrolling page.
- Focus is handed on when its control disappears — never left on `<body>`.
- No rows is a valid state (the built-in "My Studio"); a failed read of the
  table shows it read-only.

### Analytics, resources, pad layouts — [docs/analytics.md](docs/analytics.md), [docs/resources.md](docs/resources.md), [docs/pad-layouts.md](docs/pad-layouts.md)

- One range control, one window: every figure under the heatmap comes from a
  single `getRangeStats()`. Do not add a fixed-window stat row.
- **A heatmap cell's size never depends on the range** — on the work heatmap
  or the resources activity map.
- A resource's category is in code and in its URL; tags are free text with
  no check constraint and are stored lowercase (`formatTag` at render).
- Unrated is not zero: `ResourceStars` renders nothing when unrated.
  `setResourcePinned` / `setResourceArchived` are the only writers of those
  states.
- Pad assignments are keyed by MIDI note, never by pad position; only
  `src/lib/pad-layout/mapping.ts` knows where a pad lands; every edit in
  `layout.ts` returns the same object when it changed nothing.
- Nothing on the pad page depends on hover, a modifier key or a double click
  alone, and presses are handled on `click`.

### Tests — [docs/testing.md](docs/testing.md)

- A pure rule gets a unit test beside the others in `src/lib/__tests__/`.
- A flow that crosses the browser, a server action and the database gets a
  browser test in `e2e/`, which checks what was stored as well as what is
  shown.
- Never skip, disable or loosen a test to get green; a browser test that
  flakes is reporting something (docs/testing.md, "What the browser tests
  found").
