# The track workspace

The two track pages (`/tracks/[id]` and `/m/[trackId]`), the task list, the
track log, and the `/tracks` library that lists them.

> Moved here from CLAUDE.md, which now holds the rules and points to this file for the reasoning.
> Read it before changing this area; when the code changes, change this with it.

## The two pages

- Desktop track detail → `src/app/tracks/[id]/page.tsx`
- Mobile track detail → `src/app/m/[trackId]/page.tsx`
- Both track surfaces are the same **three-surface workspace**: Tasks, Notes and the
  track log. Desktop shows all three side by side in one non-scrolling viewport
  (each pane scrolls itself); mobile shows one at a time behind tabs whose state
  lives in the URL (`src/lib/track-pane.ts`). Identity, the `.als` path, the six
  milestones with hours remaining and the arrangement, palette, listen and
  finish-line links (`TrackMilestoneStrip`), and Start-focus-session all ride in the shared header
  bar (`src/components/track/track-header-bar.tsx`) because they are status, not
  work.
- **On a phone the track header is three rows**: identity with Start and ⋯,
  the six milestones, and one sideways-scrolling row of status chips (hours,
  arrangement, palette, listen, finish — `-mx-4 overflow-x-auto`, so the
  scroll is contained and the page is still no wider than the screen). It
  used to be six, and the tabs began 404px down a 664px screen; they begin at
  230. Pin, "Log past session" and the editor are behind the ⋯ menu
  (`TrackHeaderMenu`, which renders its own trigger and hands focus back to
  it when the session dialog closes); the desktop bar keeps them as buttons —
  placement, not behaviour. The album is named once, as its link; *moving* a
  track to another album is in the editor (`/tracks/[id]/edit`), not the
  header.
- **Suno is one folded row above the track log** (`TrackSunoSection`,
  `src/components/suno/`), on both track pages. It opens itself only for an
  experiment that has not been closed — a thing waiting on the user — and
  otherwise prints one line (`sunoSectionSummary`): an untouched track reads
  "Not used on this track", never "Not done". The standing marker
  (`SunoStatusToggle`) is drawn outside that row only once it says something
  (`showsSunoMarker`: any status but the default), so cards, list rows, the
  pipeline's detail and the header carry no Suno chip for songs that never
  went near it; the `/tracks` Suno filter still finds those. The Suno
  Round-trips widget is in the gallery, not the default layout.
- **A file input is a `FilePicker`** (`src/components/ui/file-picker.tsx`) on
  the track page: the browser's own "Choose File  No file chosen" control is
  unreadable in a narrow column. It clears its value after every pick (copy
  the `FileList` first — it is live), so the caller holds what was chosen. The
  log's bounce upload is that one button until a file is picked; the label
  field and Upload appear with the file.

### Parity between the two

The rule itself is in CLAUDE.md ("Feature parity rule"). Where it stands:

None currently. Both `/tracks/[id]` and `/m/[trackId]` mount the same
`TrackHeaderBar`, `TrackTodoList`, `NotesEditor` and `TrackLogPane` (including
bounce upload and the Suno round-trip), and link to the shared metadata editor at
`/tracks/[id]/edit`, the shared finishing-step notes at
`/tracks/[id]/finishing/[stepKey]`, the shared arrangement workspace at
`/tracks/[id]/arrangement`, the shared sound palette at
`/tracks/[id]/palette`, the shared Listen & Identify page and refinement
workspace at `/tracks/[id]/listen` and `/tracks/[id]/refine`, and the shared
finish line at `/tracks/[id]/finish`. The only difference is arrangement — three
columns vs. three tabs — which is a viewport constraint, not a feature gap. The `.als` file-path copy
renders in the desktop header only; it is meaningless on a phone (documented
exception).

## Tasks

- There is no "bottleneck" and no "next action". The next thing to do on a track is
  **the top of its open task list** — an ordering, not a stored flag. `nextTask` on
  `TrackWithDetails` is derived in `attachDetails`, and the focus session seeds its
  goal from the same row, so the two can never disagree. Migration 0024 dropped the
  `bottlenecks` table and `actions.is_primary`.
- That ordering is **hand-set**: tasks carry a nullable `actions.sort_order`
  (migration 0025) and reads sort by it with NULLs last, then `created_at`. So an
  untouched track keeps creation order and a new task lands at the bottom, both
  without a backfill. Drag the handle in `TrackTodoList` (Pointer Events, so mouse
  and touch share one path; the handle is also focusable and moves with
  arrow keys) and `reorderTrackTodos` writes an explicit 0..n-1. The list-shaped
  move helpers live in `src/lib/task-order.ts` so the drag and keyboard paths
  cannot drift.
- **Deleting a task is held for five seconds, with Undo on the toast.** The
  row is hidden and `deleteTrackTodo` is not sent until the hold runs out
  (`createHoldQueue`, `src/lib/hold-queue.ts`). Held, not deleted and
  re-created: Undo then gives back the same row — its id, its place in the
  order, and the observations and section that point at it (a deleted task
  hands its observations back as open; a new row would not get them). The
  hold is a promise already made, so an unmount or a hidden page *sends*
  what is still held rather than dropping it.

- **A task can carry an estimate and a stage.** `actions.estimated_minutes`
  and `actions.category` have existed since 0001; `src/lib/task-details.ts`
  owns their meaning (`formatMinutes`, `sumOpenEstimates`, `toStageKey`).
  `category` is free text and the Suno round trip stores `"suno"` in it, so
  reads *narrow* it to one of the six milestone keys (`toStageKey` goes through
  `toMilestoneKey`, so the old "idea"/"mastering" still read) rather than casting, and
  `updateTrackTodoDetails` only writes the keys the caller passed — an
  untouched picker must never erase that marker. Studio tasks (`trackId`
  null) may have an estimate but never a stage; the action refuses one.

## Workflow steps and the log

- **Every workflow-step row opens its own notes.** (The seven
  `track_finishing_steps`; the page calls them "Workflow steps" — see the
  export checklist under "Completion system" in [completion.md](completion.md).) The label, date and
  chevron on a `TrackFinishingSteps` row are one link to
  `/tracks/[id]/finishing/[stepKey]` (`?variation=<id>` for a variation's run);
  the tick stays a separate control. Notes live in `track_step_notes`
  (migration 0034), each one either **markdown** typed in or an **image**
  uploaded to the public `track-images` bucket under `step-notes/<track>/` —
  the resources `source_kind` shape, narrowed to two kinds. Any number of notes
  per step, newest first, so `variation_id` can be nullable without 0031's
  upsert problem. `src/lib/step-notes.ts` owns the shapes, the href, the row
  mapping, the counts and the action schemas; `attachDetails` loads only the
  keys and puts a `noteCount` on every `FinishingStep`. The page is one
  responsive route for both surfaces, like `/tracks/[id]/edit`; only its back
  link is decided per user agent. Stored markdown renders through
  `MarkdownBody` (`src/components/markdown-body.tsx`), shared with resources.
- Bounces, logged sessions and completed tasks are one timeline
  (`src/components/track/track-log-pane.tsx`) — they all answer "what happened to
  this track", so they are not three sections. A session's closed row prints
  one line of what it did — what changed (`sessions.improved`), or failing
  that the goal and whether it was reached — and its detail adds the
  hand-off's next action (`handoff_next`, "Left as next": a record of what
  was said then, not the live task list). A row that says only when and how
  long is a row for a session that recorded nothing else.

- **A logged session is editable.** `updateSession` / `deleteSession` in
  `src/app/actions/sessions.ts` never write `duration_seconds` (generated),
  and afterwards put `tracks.last_worked_at` back in step with the rule in
  `src/lib/session-last-worked.ts`, because the insert-only trigger cannot.
  Backfill and edit share one form, `SessionFormDialog`; the Edit/Delete
  controls are one `SessionActions` component with a `variant` prop, mounted
  in the History tab and in the track log on both surfaces.

## The track library (`/tracks`)

- `/tracks` also keeps its sort (`src/lib/track-sort.ts`, default last
  worked) and name/tag search (`src/lib/track-search.ts`) in the URL, sorted
  within each album shelf. Every control on that page owns one query param
  and merges the others through `mergeQuery`, so none resets another.

- The track library (`/tracks`) keeps its gallery/list + large/medium/small
  view preference in the URL (`src/lib/view-mode.ts`), so the page stays a server
  component and the choice is linkable. Controls that own their own query params
  take a `preserveQuery` prop and merge with `mergeQuery()` rather than
  overwriting the whole query string.
- `/tracks` is also the album shelf: it groups the library by album
  (`src/lib/track-grouping.ts`), listing empty albums too when no filter is
  applied, so every record has an entry point. There is no `/albums` index —
  that route redirects here; `/albums/[id]` is still where an album is edited,
  and it highlights the Tracks nav item (`EXTRA_SECTION_PREFIXES` in
  `src/components/nav-items.ts`).
