# Finish Five — Repo Notes for Claude

An album-in-progress dashboard for tracks built in Ableton. Helps the user see where each song stands, run focused sessions, and finish songs.

## Stack

- Next.js 16.2 (app router) + React 19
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

Run `pnpm typecheck && pnpm lint && pnpm test` before committing.

## Layout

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
- **Every workflow-step row opens its own notes.** (The seven
  `track_finishing_steps`; the page calls them "Workflow steps" — see the
  export checklist under "Completion system".) The label, date and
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
- **The dashboard (`src/app/page.tsx`) is a grid of widgets the user arranges**
  — see "Dashboard widgets" below. It is still a single responsive surface
  with no user-agent sniffing and no separate mobile route: the same markup is
  a 12-column grid, a six-column flow or one column, by the dashboard's own
  width. Everything the page used to be is a widget in the default layout.
- **The shortlist is the pinned tracks** — up to `MAX_PINNED_TRACKS`
  (5) tracks carrying `tracks.pinned_at` + `pin_order` (migration 0027), in an
  order you drag. It is deliberately *not* derived from album membership or
  `status`: it used to be the intersection of "in the active album" and
  "status = active" under a hard cap, so changing your mind meant archiving a
  song. The cap now lives on the pin (`setTrackPinned`, the only writer — it is
  not a database constraint, see 0027) and finishing or archiving a track
  unpins it automatically in `setTrackStatus`. `status` means only where a
  track is in its life; nothing caps how many are active. Migration 0027 also
  dropped the never-wired one-track `is_focus` flag from 0012.
- **A new active track is pinned while there is room.** `createTrack` calls
  `setTrackPinned` after the insert, so the cap and the status rule are the
  ones every pin obeys — at five, or for a backlog track, nothing is pinned
  and that is not an error, and a failed pin never fails the create. Without
  it a first song left every widget empty until someone found the pin.
- **With no tracks at all the dashboard is one card** (`FirstSong`,
  `hasAnyTrack` in `src/app/page.tsx`): "Add your first song", in place of
  ten widgets each saying it has nothing to show. Archived and finished
  tracks count as tracks, and a failed read answers "yes" — the dashboard is
  never hidden by an error.
- **The phone's bottom bar is Home, Tracks, Focus, Starters, Resources.**
  Settings is in the header's menu (the drawer lists `NAV_ITEMS`). Focus is
  the one tab with no sidebar nav item — the sidebar's Focus Mode panel is
  its desktop counterpart — and where it goes is decided before the press:
  the runner for the top of the shortlist (`MobileBottomNavChrome` reads
  `getTopPinnedTrackId` on the server, and as root-layout chrome never
  throws), `/focus/new` with nothing pinned, or the running session.
- **Templates is not in the nav**, and its built-in samples are not studio
  assets. The page has no table behind it (`src/lib/data/templates.ts`), so
  nothing on it is the user's: it was being offered as "Already in your
  studio" on the palette page and "From your studio" beside a plan. The
  route still answers; put it back in `NAV_ITEMS` and
  `getStudioAssetsCached` when templates are stored.
- The shortlist is the Finish Five Pipeline widget (type `pinned-tracks`,
  `src/components/dashboard/widgets/pinned-tracks-list.tsx`): compact rows
  with dividers, since the widget is already a card. A row prints milestone,
  next action and hours remaining; pressing its name **selects** the track for
  the dashboard (see "Completion model") rather than opening it — Open is in
  the row's detail. The header's sort menu (`src/lib/pipeline.ts`) is a view,
  not a write: the drag handle only shows in Priority, the hand-set order. A row's chevron opens a
  short inline detail (next task in full, open count, last worked, Open /
  Unpin) — **not** the full `TrackCard`, which picks its layout from the
  viewport (`md:`) and would draw four columns inside a quarter-width card.
  The detail still carries what that card offered from the home page — the
  Suno status toggle (once the track has one, see `showsSunoMarker`), the
  `.als` path copy (desktop) and the track actions menu — as server-rendered
  nodes passed in per track (`controls`).
  The top row is the song that matters most, and the one the Current Track
  widget follows when it is not pointed at a specific track.
  Pinning is reachable from three places: the "+" in the widget's header,
  which opens `PinTrackDialog`
  (`src/components/home/pin-track-dialog.tsx`); Unpin in a row's detail (and
  an icon on the row from 28rem of widget width — narrower, that width goes
  to the name and next task); and `PinTrackButton` in the shared
  `TrackHeaderBar` (so both track surfaces get it — parity rule below; on a
  phone it is the Pin item in the header's ⋯ menu). The
  dialog lists the shortlist as well as the candidates, so at the cap a swap
  happens inside it instead of dead-ending on disabled Pin buttons, and its
  rows hold their order while it is open (`src/lib/pin-picker.ts`) so a toggle
  never moves a row under the pointer. Finished tracks are left out of its
  list, so when that is why it offers nothing (`pinPickerDeadEnd`) — or why a
  search came up empty — it says so and links to `/tracks`: a status can be
  moved back, and "add a track" would be the wrong advice.
- There is no active-album card on the dashboard. `albums.is_active` still
  exists and still means "the album a new track defaults into"
  (`resolveAlbumId`, `/tracks/new`, settings) — it just no longer decides what
  the home page shows. Album-less tracks are not called out here either; the
  `/tracks` shelf already files them under `BACKLOG_GROUP_LABEL`.
- **Tasks do not have to belong to a track.** `actions.track_id` is nullable
  (migration 0028); a row with no track and an `owner_id` is a studio task
  ("back up the drive", "sort the sample folder"). They render in the Tasks
  widget (`src/components/dashboard/widgets/tasks.tsx` + `tasks-panel.tsx`),
  whose settings are which list it shows: the dashboard's selected track
  (`source: "selected"`, what the default layout uses), or a chosen one — the
  studio's, or a fixed track's. It is
  the *same* `TrackTodoList` and the *same* server actions in
  `src/app/actions/track-todos.ts`, which all take `trackId: string | null` —
  never fork the list. The widget's "To do" / "Done" tabs are two views of
  that list (`list="open" | "done"`); there is no "In progress", because a
  task is open or completed and nothing else. Note `scopeToList` in the
  actions: narrow a studio-task query with `.is("track_id", null)`, never
  `.eq("track_id", null)`, which PostgREST renders as `track_id=eq.null` and
  matches nothing.
- **The full progress view is its own page, `/analytics`**
  (`src/components/home/progress-panel.tsx`): the work heatmap with every
  figure measured over it, and the session history log behind a tab in the
  URL (`src/lib/progress-tab.ts`). For a while it was the dashboard's last
  section (`/#progress`); several widgets are now small windows onto the same
  data and link here for the whole of it — and editing or deleting a logged
  session must not depend on which widgets someone kept. `/sessions` and the
  old `/?progress=history` redirect to it. It is not a nav item: it is reached
  from the dashboard toolbar and from those widgets, and it lights up Home
  (`isHomeSection` in `nav-items.ts`).
- **One range control, one window.** The 7D/30D/3M/6M/1Y tabs govern the
  heatmap *and* the time, session count, tasks-done and streak figures printed
  under it — all read off a single `getRangeStats()` (`src/lib/analytics.ts`).
  Do not reintroduce a fixed-window stat row: the page used to carry "this
  week" tiles above a heatmap defaulting to three months, and the two halves
  routinely disagreed about what "now" meant. `getWeeklyDelta` is gone for the
  same reason. Tasks-done needs completion timestamps, so `fetchAnalyticsData`
  ships `taskCompletions` alongside sessions and the client filters by range.
  On the dashboard each analytics widget is its own window and names it in its
  header, but they all compute through the same `getRangeStats()` — so a
  widget and `/analytics` set to the same range print the same figure. A
  widget's reference time ("now") must advance when refreshed data arrives,
  not be fixed at mount, or a task ticked a moment ago falls outside the
  window until a reload.
- **A heatmap cell's size never depends on the range.** It used to: week
  columns were `flex-1` turned square by `aspect-square`, so the fewer columns
  a range had the bigger its squares got — 504px at 7D on a 1080px card, 1.8px
  at 1Y on a phone — and the 24px weekday gutter lined up with those rows at
  no range at all. Geometry now lives in `--cell`/`--gap`
  (`src/components/analytics/work-heatmap.tsx`). Trail cells are exactly
  `--cell` and anything wider than the card scrolls; calendar cells are a
  seventh of the container under a 30rem cap, so they track the viewport
  between ~35px and 63px but are identical for 7D and 30D. Do not "fix" the
  calendar to a hard pixel width — a month grid that refuses a phone's width
  is a worse calendar. The grid itself is a pure model in `src/lib/heatmap.ts`,
  and month labels carry a **week column index** rather than a width share, so
  a label cannot drift off the column it names.
- **"Where the time went" is the same window cut two more ways**
  (`src/lib/analytics-breakdown.ts`): time per song and time per session
  kind, both computed from `RangeStats.sessions` — the list the heatmap and
  the Time figure are measured over — so each column adds up to that figure
  and the one range control governs it. A session with no track is "No
  track" and one with no kind is "No plan"; both close their list and
  neither is guessed at (not from the session type, either). Past
  `BREAKDOWN_LIMIT` songs the tail folds into one "n more" row. The rows
  print their figures as text, so nothing depends on hover. Without
  `sessions.workflow` (0041) the read is retried without it and the panel
  says kinds are not recorded, rather than filing a year under "No plan".
- Short and long windows are drawn differently on purpose (`heatmapMode`):
  7D/30D as a `calendar` — seven weekday columns, the date printed in every
  square, the month named in place on its 1st — and 3M/6M/1Y as the compact
  `trail`. A date cannot be read off a 14px square, and a `title` tooltip never
  fires on touch, so the trail names the hovered or tapped day in a readout
  line instead. `WorkHeatmap` also takes `density="compact"` for a dashboard
  widget's box, where a 30-day calendar has about 170px of height: fixed
  small cells that print no dates and lean on the same readout line. It is
  opt-in and keeps the invariant above — `/analytics` draws `regular`.
- Time gets recorded three ways, all on the dashboard: a Quick Actions
  shortcut into the focus runner (or its "Log session", the backfill
  `SessionFormDialog`), the Session Planner widget, and the Focus Timer
  widget — the last two run the session in place, through the same
  `FocusTimerPanel`. The timer is not a second clock: it drives the one global session in
  `FocusSessionProvider` (which is why moving, resizing or re-rendering the
  widget cannot disturb it) and Stop hands off to `/focus/log` like every
  other stop. A preset length is `targetMs` on that session — the widget
  counts down to it and then keeps counting the overtime rather than ending
  the session. While the widget is on screen it calls `showTimerSurface()`
  and `FloatingFocusBar` stands down, so the same timer is not drawn twice;
  for that reason the widget keeps a Stop control at every size, and stands
  aside for the pill while the dashboard is being customized (its contents
  are inert then, so it could show the clock but not stop it).
- **Ending a session is a hand-off.** With a track attached, `/focus/log`
  shows `SessionHandoffCard`: what changed (`sessions.improved`), the next
  action, and hours remaining. `completeSession` stores the goal and the note
  on the session (0040's `goal`, `goal_achieved`, `handoff_next`), then turns
  the next action into the **top of the task list** via `planNextAction`
  (`src/lib/next-action.ts`: keep, promote an existing task, or create one) —
  so "no stored next action" still holds — and appends a `track_estimates`
  row only if the figure changed. Those two follow-ups cannot fail the save:
  they come back as `warnings` and are toasted.
- **The wrap-up is three questions and Save; the rest is behind "Add
  detail".** `/focus/log` (`session-log-page.tsx`) asks whether the goal was
  reached, what changed and what comes next. The activity time-split, the two
  ratings and the extra note are optional and sit in one disclosure whose
  open state is remembered per browser (read through
  `useSyncExternalStore`, like `useTemplateValues`). Notes typed while the
  timer ran are carried in, once (`carrySessionNotes` in
  `src/lib/handoff.ts`): into "What changed" for a session on a song, into
  the session's note when there is no song or they are too long for that
  column. They are read off the session until the field is edited, not
  copied at mount — a hard reload restores the session after the page's
  first render.
- **Start, Stop and Save are a bar pinned above the phone's bottom nav**
  (`APP_CHROME.phoneActionBar`, on the focus runner's controls and the
  wrap-up's Save). `max-md:` only — it is placed against the viewport and
  the nav it clears exists below `md:`; from there up the same element is in
  the flow, so there is one Start button, not two. The element carries
  `data-phone-bar`, and `globals.css` lifts the toast region above any page
  that has one (`body:has([data-phone-bar])`). Write that offset as one
  length: as a sum of two `rem` terms beside the `env()`, the dev server's
  CSS step dropped the whole rule without a word.
- On a phone the runner's plan opens as its conclusion (kind, length,
  objective) with the controls behind "Change"; the wide arrangement always
  shows all of it. Same elements, hidden rather than duplicated.
- **"Resume production" starts the session.** The Current Track card links
  with `focusHref(id, { start: true })` (`?start=1`). The runner reads the
  flag from the live URL once the provider has restored any stored session
  (`ctx.isHydrated` — starting earlier would overwrite a running one),
  removes it with `history.replaceState` *before* starting, and toasts a
  Cancel. It must not become a prop from the server page: the router
  restores that page's rendered copy on Back, flag and all. Only that button
  carries the flag — a quick action still opens the runner planned and
  waits for Start.
- **The dashboard toolbar is one row.** On a phone every line above the
  first widget decides what makes the first screen, so the row is the layout
  name (which is the switcher) and three buttons that drop their labels below
  `sm:` (`TOOLBAR_BUTTON_CLASS` in `dashboard-shell.tsx`), fitting down to a
  375px phone. There is no greeting and no tagline. The default layout's
  phone order leads with the Current Track card, then the shortcuts, the
  session planner, that track's tasks, the listening checklist and the
  pipeline.
- Library (`src/app/library/**`) is likewise a single responsive surface — the feature parity rule below is track-level and does not imply an `/m/library` route. `src/app/library/layout.tsx` mounts the preview player so playback survives navigation between Library routes without leaking an audio element onto every other page.
- Resources (`src/app/resources/**`) is one system at three scopes: `/resources`
  is the landing page, `/resources/[categoryId]` is a category, and
  `/resources/[categoryId]/[resourceId]` is a single topic. All three share the
  same parts — `ResourceCategoryNav` (the horizontal tab row; `null` means All),
  `ResourceTopicGallery` + `ResourceTopicCard` (the numbered, thumbnail-first
  cards) and `AddResourceDialog`. There is no separate category-directory page:
  the nav *is* the directory. Numbering is positional, off "recommended order"
  (oldest first), not a stored field.
- **`/resources` is not the "All" gallery any more.** It used to open on every
  resource the user owned, numbered 1..n — the least useful view in the
  section, since the category tabs reach the same material organised and search
  reaches it faster. It now opens on `ResourcesRestingView`: the activity map,
  then the pinned poster shelf, then the learned one. The gallery is still
  there and now searches *every* category at once — `ResourceGalleryView` takes
  a `resting` node and swaps to results the moment a word is typed or a tag
  picked. A category page passes no `resting`, because there the gallery is the
  page.
- **The category tabs are rearrangeable, the categories are not editable.** The
  seven categories stay a list in code (pinned to 0026's check constraint); only
  their *order* is the user's, stored in `resource_category_order` (migration
  0036) as one row per placed category. `orderCategories`
  (`src/lib/resource-category-order.ts`) applies it: unplaced or newly added
  categories follow the placed ones, stale ids are dropped. "Rearrange" in
  `ResourceCategoryTabs` drags tabs (Pointer Events, arrow keys too) and
  `reorderResourceCategories` upserts 0..n-1; "All" always stays first. Only
  the tab row follows this order — the add dialog and move menu keep the
  default. Reads degrade to the default order without the table.
- **Archiving a resource is the learning event, and there is no counter.**
  `resources.archived_at` (migration 0035) is the whole log: the figure on
  `/resources` is `count(archived_at is not null)` and the activity map shades
  each day by how many landed on it, both derived in
  `src/lib/resource-shelf.ts`. Nothing increments a stored tally — a tally
  cannot be un-learned and this can. Archiving also clears the pin
  (`setResourceArchived`), so nothing is on two shelves at once, and archived
  material leaves every gallery and comes back as the Learned shelf on
  `/resources` *and* at the foot of its own category page.
- The activity map is **not** the work heatmap and does not share its model.
  `src/lib/heatmap.ts` draws minutes on a Monday-aligned week grid because a
  producer's week has a shape; `src/lib/learning-activity.ts` draws counts on a
  single strip of days because what a learning log answers is "did the habit
  hold". What they do share is `toDayKey` (so both line up with the user's own
  calendar day), `RangeKey` — one range vocabulary, `RANGE_LONG_LABELS` is just
  the spelled-out wording for a dropdown — and the invariant that **a cell's
  size never depends on the range**: fixed `--cell`/`--gap`, scroll when wider
  than the card, month markers carrying a column index rather than a width
  share. `ResourceActivityCard` is the one range control for everything on it,
  Overall and By Category alike.
- **A resource carries 1-5 stars, and unrated is not zero.** `resources.rating`
  is nullable; `readRating` reads anything outside 1-5 back as null rather than
  clamping, and `ResourceStars` renders *nothing at all* when unrated — a row
  of hollow stars on every card is a judgement the user never made. The only
  writer is `ResourceRatingControl` on the detail page; everywhere else shows
  it read-only.
- Pinned resources are a wall of covers (`ResourcePosterShelf`, 2:3, numbered
  underneath), capped at `MAX_PINNED_RESOURCES` in `setResourcePinned` — the
  only writer, for the reason 0027 gives for tracks. Order is the pin timestamp
  itself, so unlike the dashboard's hand-dragged shortlist there is no
  `pin_order` to keep in step.
- **A PDF and a markdown note get a generated cover.** `ResourcePosterArt`
  falls back to one — the category's colourway (`RESOURCE_POSTER_GRADIENTS`,
  keyed by category so all seven differ, unlike `ResourceColor` where three
  share green), the source's icon, and on `poster` the title set on the
  artwork. `tile` leaves the title off for the gallery card, which prints it
  underneath already. A thumbnail, when there is one, still goes through
  `CoverArt`.
- `AddResourceDialog` renders its own trigger button on purpose. Category pages
  are server components, and an element passed into Radix's `asChild` Slot from
  one hydrates without the props the Slot injects on the client. Pass
  `categoryId`/`categoryTitle` to it and the new resource inherits that category
  (read-only label instead of a picker); omit them on `/resources`, where there
  is no category context, and the user picks one.
- **A resource's category is its shelf; its tags are what it is about.**
  `resources.tags` (migration 0032) is a free-form `text[]` — instrument and
  role words like bass, drums, pad, fx — with *no* check constraint, because
  adding a word must never need a migration. `src/lib/resource-tags.ts` owns
  the storage form (trim, lowercase, dedupe, length cap), the suggested
  vocabulary (seeded from the library's `PRESET_CATEGORIES` so a pad article
  and a pad preset answer to the same word), the AND-semantics filter and the
  grouping. Display casing is `formatTag` at render time — never store it.
- Search, the tag chip row, the group-by-tag toggle and the gallery are one
  component (`ResourceGalleryView`) mounted by both `/resources` and every
  category page, so the two scopes cannot drift. The tag selection and the
  grouping live in the URL (`?tag=a&tag=b`, `?group=tag`) so a filtered view is
  linkable and the pages stay server components; search is client state.
  Grouping repeats a two-tag resource in both groups on purpose — it is a way
  of browsing, not a partition — and untagged items come last.
- A saved resource is editable (`updateResource` + `EditResourceDialog` off the
  detail page). Category is *not* part of that form: it is in the resource's
  URL, so moving one stays `updateResourceCategory`, which returns the
  destination. Nor is `source_kind` — the body field follows the row's own kind
  and a PDF's storage path is not editable.
- Server actions that mutate a resource call `revalidateResourceSurfaces` from
  `src/lib/revalidate-resources.ts` — the sibling of `revalidateTrackSurfaces`.
- Server actions live under `src/app/actions/`.
- Data fetchers live under `src/lib/data/`.
- **A task can carry an estimate and a stage.** `actions.estimated_minutes`
  and `actions.category` have existed since 0001; `src/lib/task-details.ts`
  owns their meaning (`formatMinutes`, `sumOpenEstimates`, `toStageKey`).
  `category` is free text and the Suno round trip stores `"suno"` in it, so
  reads *narrow* it to one of the six milestone keys (`toStageKey` goes through
  `toMilestoneKey`, so the old "idea"/"mastering" still read) rather than casting, and
  `updateTrackTodoDetails` only writes the keys the caller passed — an
  untouched picker must never erase that marker. Studio tasks (`trackId`
  null) may have an estimate but never a stage; the action refuses one.
- **A logged session is editable.** `updateSession` / `deleteSession` in
  `src/app/actions/sessions.ts` never write `duration_seconds` (generated),
  and afterwards put `tracks.last_worked_at` back in step with the rule in
  `src/lib/session-last-worked.ts`, because the insert-only trigger cannot.
  Backfill and edit share one form, `SessionFormDialog`; the Edit/Delete
  controls are one `SessionActions` component with a `variant` prop, mounted
  in the History tab and in the track log on both surfaces.
- `/tracks` also keeps its sort (`src/lib/track-sort.ts`, default last
  worked) and name/tag search (`src/lib/track-search.ts`) in the URL, sorted
  within each album shelf. Every control on that page owns one query param
  and merges the others through `mergeQuery`, so none resets another.
- The focus runner's track and session-type pickers are decided by the pure
  helpers in `src/lib/focus-runner.ts`; switching track mid-session patches
  the running session in `FocusSessionProvider` *before* the route change so
  the destination page owns it at once, and the goal re-seeds from the new
  track unless the user typed their own.

## Dashboard widgets

The home page is a grid of widgets the user adds, moves, resizes and
configures, saved as named layouts. Four layers, each ignorant of the ones
above it:

- **Grid maths — `src/lib/dashboard/grid.ts`.** Rectangles on a 12-column
  grid: collision, compaction, move, resize, first free slot. Pure and
  unit-tested, like `task-order.ts`. Two invariants hold for everything it
  returns: nothing overlaps or leaves the grid (placement is sequential, so
  this is true by construction even for broken input), and gravity pulls up
  (no holes). A drag is always computed from the layout **as it was when the
  drag began**, never from the previous frame — chaining frames lets push
  order accumulate, so dragging out and back would not restore the layout.
  Who yields when a widget lands on another is the *centre rule*: the mover
  takes a widget's place once its centre has crossed that widget's centre
  (`moveItem`); the keyboard uses `stepItem`, where up/down mean "past the
  neighbour", because with gravity a one-row nudge just floats back.
- **The registry — `src/lib/dashboard/widgets.ts`.** What a widget *is*:
  name, blurb, category, the size presets it offers, whether a second copy
  makes sense (`multiple`), and a Zod schema plus field descriptors for its
  settings. Plain data, importable from the browser. The components live
  apart, in `src/components/dashboard/widgets/index.tsx`, because they are
  server components; that map is typed `Record<WidgetType, …>`, so a widget
  with no renderer does not compile. **To add a widget: one entry in
  `WIDGETS`, one component, one line in the renderer map.** The grid, the
  gallery, the settings dialog and persistence all iterate the registry and
  need no change.
- **The layout document — `src/lib/dashboard/layout.ts`.** A *type* is a kind
  of widget; an *instance* is one copy on a dashboard with its own id, box and
  settings (two Tasks widgets, two tracks). A layout is
  `{ version, items, order }`, stored whole in `dashboard_layouts.layout`
  (migration 0038) — a document rather than a row per widget because it is
  saved and cancelled as a unit and nothing queries inside it. **`readLayout`
  is the only way a stored layout enters the app, and it never throws**: an
  unknown or future version falls back to the default (flagged, and nothing is
  overwritten until the user saves); a type that no longer exists is dropped
  (renames go in `WIDGET_TYPE_ALIASES`); settings that fail the schema read as
  that widget's defaults; ids, boxes and overlaps are repaired. Changing the
  stored shape means bumping `LAYOUT_VERSION` and adding a step to `UPGRADES`.
  The save action runs the same function, so what is stored is always
  something the reader accepts.
- **The surface — `src/components/dashboard/`.** `page.tsx` picks the layout
  (`?layout=<id>`, omitted for the default, like every other view preference),
  renders one `WidgetHost` per instance **on the server**, and passes them to
  `DashboardShell` as nodes — the `PinnedTracks`-card trick, at page scale. So
  the shell and `DashboardGrid` are client components (they hold drag and
  edit state) while widgets stay server components that each read their own
  data. `WidgetHost` gives every widget a Suspense skeleton and its own error
  boundary: a failed query costs one card, not the page, so **a widget throws
  on a failed read** and never swallows it into zeros. Queries several widgets
  share are wrapped in `cache()` in `src/lib/data/dashboard.ts`.

Rules that are easy to break:

- **A widget is never told its size.** Its card is a CSS size container named
  `widget`; it decides what to show with `@sm/widget:`-style width queries and
  the `widget-h3:` / `widget-h4:` / `widget-h5:` height variants
  (`globals.css`). That is why content responds *while* the corner is being
  dragged, with no round trip. A bigger box shows more, not the same thing
  scaled. `dash-stack:` is the phone arrangement, where the box is as tall as
  its content and the height variants never match.
- **Where widgets go is CSS, not measurement.** Each cell carries
  `--x --y --w --h --mw --o` inline and `.dash-grid` picks the arrangement
  from a container query on the dashboard's *own* width (the sidebar takes
  16rem of a desktop viewport and none of a phone's, so the viewport is the
  wrong thing to ask): 12 columns from 58rem, six flowed columns from 32rem,
  one column below. Nothing is measured in the browser and nothing moves
  after hydration. Do not swap this for a library that positions with
  measured pixel transforms.
- **Only the 12-column grid is dragged.** There a widget moves by its top bar
  and resizes from its corner (Pointer Events — one path for mouse, pen and
  touch — plus arrow keys on the focused grip, Shift to resize). Narrower
  arrangements have no cells to drag between; they flow in `order`, which the
  up/down buttons rearrange. `order` is `null` until someone does that, so a
  desktop-only user's phone follows their desktop layout for free; the default
  layout sets it explicitly, because the best first screen on a phone
  (shortcuts, shortlist, tasks) is not the desktop read top to bottom. Which
  arrangement is live is read from the grid's computed style at the moment of
  the gesture, never tracked in state.
- **On a phone a widget is as tall as its content.** No fixed rows and no
  scrolling inside a card: a scroll box inside a scrolling page traps the
  thumb. `.dash-scroll` only scrolls where the box has a fixed height.
- **Edit mode edits a draft.** Nothing reaches the database until Save, which
  is what makes Cancel honest. A widget added or re-configured mid-edit has
  no server-rendered node, so `renderWidgetPreview` (a server action that
  returns the rendered `WidgetHost`) supplies one; previews are dropped when
  the page re-renders from the saved layout. Widget contents are `inert`
  while editing.
- **A save is conditional on the revision it was based on.** The whole
  document is written at once, so a save from a page that loaded before
  someone else's save would put back everything they changed — the widget
  removed in the other tab (or on the phone) silently reappears.
  `saveDashboardLayout` takes the `updated_at` the caller loaded and only
  matches a row still at it; otherwise nothing is written and the result says
  `conflict`, and the shell *asks* whether to replace the other change
  (`force`). The built-in layout has the same hazard in another shape — two
  tabs would each insert a "My Studio" — so once any row exists a save of it
  is refused. A successful save returns the new row id and revision, and the
  shell keeps both in state so a second save before the refresh lands is not
  a false conflict.
- **Unsaved changes are not lost without asking, and nothing changes under a
  save.** `beforeunload` covers reloads and leaving the site; an in-app link
  is a client-side route change and never fires it, so the shell also
  intercepts link clicks (capture phase) while the draft is dirty. While a
  save is in flight the grid is `inert`: the save carries the draft as it was
  when Save was pressed and replaces it when it lands.
- **Document order follows what is on screen.** Where a widget is drawn is
  CSS, but the order of the elements is what Tab and a screen reader follow,
  and the stacked and gridded arrangements read differently. The server
  renders stack order; `DashboardGrid` re-sorts to grid reading order once it
  sees the 12-column grid is live. That order is pinned from press to release
  of a pointer gesture — moving an element in the document drops its pointer
  capture — and a keyboard move puts focus back on the grip it came from.
- **Focus is handed on when its control disappears.** Saving removes Save,
  removing a widget removes its menu, a dialog opened from a menu has no
  trigger to return to. The shell names the next element (`focusNext`); the
  dashboard's dialogs `preventDefault` Radix's close-autofocus so it is not
  overridden. Do not let focus fall to `<body>`.
- **The options menu is portalled, and React bubbles its events to the drag
  bar anyway.** The bar's `onPointerDown` checks
  `currentTarget.contains(target)`; without it a press on a menu item starts
  a drag, captures the pointer, and the item is never chosen.
- **Goals are measured, not stored.** A goal is a target over the current
  week or month in the widget's settings, counted from `sessions` and
  `actions.completed_at` each time it is drawn — the "no counter" rule the
  resources shelf follows. There is no goals table. The widget is named
  Weekly Outcomes and its defaults measure outcomes — session goals reached,
  sections established, bounces (`src/lib/outcomes.ts`,
  `fetchOutcomeEvents`) — ahead of attendance; the activity metrics are still
  there to pick.
- **No rows is a valid state.** With nothing in `dashboard_layouts` the app
  shows its built-in default ("My Studio", `defaultLayout()`), and the first
  save creates the row. `createDashboardLayout` writes the built-in first when
  it is about to create the only row, or "My Studio" would vanish from the
  switcher. A failed read of the table shows the built-in **read-only** —
  saving over an unknown set of rows could bury the real ones.

## Completion model

How far along a song is, in the three things the app now prints everywhere a
percentage used to be. All three arrived in migration 0040.

- **There are no completion percentages.** Not on the dashboard, the sidebar,
  the track header or the library cards. The five `track_stages` bars are no
  longer drawn or edited anywhere; the rows are kept and read in exactly one
  place (`milestoneFromStages`) to suggest a milestone for a track that never
  chose one. `TrackEffort` (`src/components/track-effort.tsx`) is what a card
  shows instead. Do not reintroduce a ring or a bar for "how finished".
- **Milestone** — `tracks.milestone`, one of six (`src/lib/milestones.ts`):
  Ideation, Sound Design, Arrangement, Refinement, Mixing, Finish. A pointer
  the user moves in either direction, never a ladder: nothing draws the
  earlier ones as done, and each carries a "done when" line. Read it with
  `trackMilestone(track)`. Task stages use the same six keys.
- **Hours remaining** — the user's own estimate (`src/lib/estimates.ts`).
  Typed, never calculated: nothing subtracts logged time or sums task
  estimates into it. `track_estimates` is append-only, the current figure is
  the newest row (`TrackWithDetails.hoursRemaining`), and a row is only
  written when the figure changes, so the log is a trend. **A track with no
  rows is "Unestimated" — never zero**, never part of a total without the
  total saying how many songs it leaves out, and sorted last.
- **Arrangement** — a track's own sections (`track_sections`,
  `src/lib/arrangement.ts`): name, optional bars, and one of four statuses
  (not arranged / needs work / issue / established). `ArrangementStrip` draws
  them wherever the map appears (the Current Track card, the arrangement
  page) and `/tracks/[id]/arrangement` edits them. It is only ever this
  track's structure — a reference track's sections never go in it.
- **The dashboard has a selected track**: `?track=<id>`, valid only for a
  pinned track, omitted for the top of the shortlist
  (`src/lib/dashboard/selection.ts`). `WidgetProps.selectedTrackId` carries
  it to every widget; `getContextTrack` resolves "the configured track, else
  the selection". The Current Track card's arrows and the pipeline's rows are
  `SelectTrackLink`s that change it, and every widget set to follow it moves
  together.
- A helper a server component calls must not live in a `"use client"` file.
  `arrangementHref` is in `src/lib/track-links.ts` for that reason: exported
  from the strip's client module it type-checked and then threw at render.

## Production workflows

What a sitting is *for*, and the two inventories that make sound design and
arranging separable. Everything here arrived in migration 0041.

- **A session has a kind, and a kind has an expected output.**
  `src/lib/session-kinds.ts` is a fixed vocabulary of nine
  (`sessions.workflow`): Sound Design, Arrangement, Listen & Identify,
  Refinement, Mixing, Completion, Create, Build, Perform — each with the
  output it should leave behind, a "done when", and for some a rule
  (arrangement: "if a sound is missing, note a placeholder and keep
  arranging"). They are *not* the user's `session_types`, which colour the
  history and can be renamed. A kind rides in `FocusSessionProvider`
  (`kind`, plus a `brief` of done-when / first move / links) and is saved by
  `completeSession`; on a pre-0041 database the session is saved without it.
- **A session is asked what it is for once.** The app has three vocabularies
  for it — the nine kinds, the user's own `session_types`, and the ten
  logging activities of the wrap-up's time split — and
  `src/lib/session-vocabulary.ts` is the only file that knows how they line
  up. The kind is the one that is picked; the other two follow. A planned
  session's type is the user's type whose *name* means that kind
  (`sessionTypeForKind` — types are renamable, so there is no id to join
  on), set by the runner at Start and again in `completeSession` for the
  surfaces with no picker at all (the planner widget, the refinement
  workspace). The runner draws the type picker only when nothing else says
  what the session is (`asksSessionType`: "No plan" before Start, a session
  with no kind after). A `?type=` that arrives on a song's runner is read as
  the kind it means; one that means none opens with no plan, picker on
  screen. The wrap-up's split is pre-filled from the kind
  (`activityPrefill`) until it is edited — derived, not copied at mount,
  like the carried notes. **Both mappings may say "nothing matches"**: four
  kinds have an activity, and a kind with no matching type is saved untyped.
  Do not make either guess — a guess is written into the history as if the
  user had said it.
- **A plan prints its "Done when" and task list only when they add
  something** (`planDetailRows`). A definition of done that is just "the
  task is ticked off", and a task list that repeats the objective, are
  dropped; the tasks that come after the objective are listed as "Then".
  The running session carries the plan's objective and tasks in its brief
  so the card reads the same after Start as before.
- **The planner is a pure function of what the track already holds.**
  `planSession({ track, minutes, kind })` (`src/lib/session-planner.ts`)
  returns an objective, a reason, a starting action, a definition of done,
  the tasks it takes on and links to the relevant workspaces. It reads open
  tasks, palette gaps, unsettled sections and the export checklist —
  nothing else — and **never invents a target**: where the track has nothing
  to go on, the plan is the first step that would give it something ("list
  the sounds this song needs") and `grounded` is false, which surfaces show
  as "First step" rather than "Recommended". Time decides how much goes in a
  plan, never what kind. No plan is stored; it is recomputed on every render.
- **The planner and the timer are one card.** The Session Planner widget is
  the planner while idle and renders `FocusTimerPanel` once any session is
  running, which is why the default layout no longer carries a standing
  Focus Timer (it is still in the gallery). The focus runner opens a track
  session already planned (`?kind=` and `?minutes=` preselect; "No plan" puts
  the open-ended runner back). The plan's parts live in
  `src/components/planner/` so the widget and the runner cannot describe one
  plan differently.
- **Quick actions carry context.** `src/lib/quick-actions.ts` maps each
  shortcut to where it goes *for the selected track*: a session kind opens
  the runner with that kind planned, Map Reference and Prepare Palette open
  that track's workspace. The widget's setting is its favorites (at most
  `MAX_QUICK_FAVORITES`); every other shortcut is under "More", so a setting
  saved before a shortcut existed never hides it.
- **Sound palette** — `track_palette_items`, `src/lib/palette.ts`,
  `/tracks/[id]/palette`. What the song needs, each element `missing` or
  `ready`, required or optional, under a free-text category. Readiness is
  counted over **required** elements only — "enough to arrange with", not
  "everything imaginable" — and an empty palette is "not listed", never
  ready. A gap becomes a sound-design task with `createGapTask`, which will
  not queue the same task twice. `source` is a note of where a sound lives;
  the app does not read the Ableton project.
- **The arrangement page is the arrangement workspace.** Each section opens
  onto its own tasks (`actions.section_id`) and the sounds it is waiting on.
  "Needs a sound" (`addSoundPlaceholder`) files a required gap in the palette
  tied to that section and queues the sound-design task — the mechanism that
  lets arranging continue without the sound.
- **A reference is a blueprint, and it stays in that workspace.**
  `tracks.reference_name` + `track_reference_sections` (name, bars, energy
  1-5), `src/lib/reference.ts`. `compareToReference` matches by name only and
  reports what the song lacks and where lengths differ, as fact;
  `addMissingSections` adds the missing ones as `not_arranged` placeholders
  at the position the reference has them (`insertionIndex`). A reference
  section is never drawn in `ArrangementStrip` or anywhere on the dashboard.
- **Stage Workspace** (`widgets/stage-workspace.tsx`) follows the selected
  track's milestone: sound gaps, unfinished sections, the refinement or mix
  task list, or the last blockers and finishing steps. It is a window with
  links, not an editor, and at Arrangement it lists what is unfinished rather
  than redrawing the map the Current Track card already shows.
- All of 0041's reads degrade (`palette: []`, no reference, `section_id`
  read as null) and its writes return `MIGRATION_0041_MISSING_MESSAGE`.

## Listen, identify & refine

Listening to an unfinished song as a workflow: play the bounce, mark what
stands out, decide afterwards what is worth doing. Everything here arrived in
migration 0042.

- **Listen & Identify is its own page, `/tracks/[id]/listen`** — one
  responsive route for both surfaces, like the arrangement and palette pages.
  The dashboard carries only a summary and a link (the `listening` widget);
  the player, the capture buttons and the review list are never drawn there.
  `?version=<id>` picks a bounce other than the newest and `?t=<seconds>`
  opens at a moment (`listenHref` in `track-links.ts`), which is how a task's
  timestamp links back to the audio. A `reference` version is never offered:
  it is not this song.
- **A capture is one press and never interrupts playback.** It does not
  pause, open anything or wait for the server: the pin appears optimistically
  and `captureObservation` follows. A note is optional — typed before the
  press it rides along, stamped at the playhead *when typing began*; Enter
  saves it alone as a plain note. Digits 1-8 capture, space plays, arrows
  nudge — never while typing or while a dialog or menu has the keyboard. Do
  not add a confirm step, a modal or a required field to a capture.
- The player is `useWaveform`, the hook the track log's bounces use, so a
  file plays here exactly when it plays there. The hook exposes `mediaRef`,
  `getTime` and `seek` but deliberately **not** the playhead as state — a
  list of bounces mounts one per row, and a `timeupdate` re-rendering each
  would be paid by rows that never show the time. The listen page subscribes
  to the element itself.
- **An observation is not a task** (`track_observations`,
  `src/lib/observations.ts`). It is a moment, a tag and an optional note.
  `status` is what the user decided — `open`, `kept`, `deferred`,
  `dismissed`, `done` — and becoming a task is *not* a status: it is
  `action_id`. Several observations can share one task (that is grouping),
  each keeps its own timestamp, and deleting the task hands them back as
  open (`on delete set null`). "Pending" everywhere means `isPending`: open
  and not in a task. Nothing converts an observation by itself —
  `convertObservations` runs only from the dialog, where the description is a
  suggestion to edit and priority starts on "not decided".
- **Snapshots beside links.** An observation stores `version_id` *and*
  `version_label`, `section_id` *and* `section_name`: a bounce gets replaced
  and an arrangement rearranged, and "1:24 in the March bounce, during Drop
  A" has to stay readable after either is gone. Show the stored name when
  the id is null.
- **Sections are laid along the bounce only when that can be done honestly**
  (`sectionTimeline`): every section needs a bar count. With the track's BPM
  it is exact (four beats to the bar); without, the bounce's length is shared
  out by bars and the page says it is an estimate. Otherwise there is no
  timeline and the user picks the section. Never guess one.
- The eleven categories and their tags are a list in code
  (`OBSERVATION_CATEGORY_INFO`); `category` is free text in the database and
  an unknown one reads as `note`. The capture *row* is the user's
  (`quick_capture_tags`, at most `MAX_QUICK_TAGS`, none stored means the
  built-in six) — a custom button is a new label under an existing category,
  never a new category, so the refinement workspace can always group it.
  Chip colours are solid tints (`border-sky-200 bg-sky-50`), not alpha ones:
  `/30` borders drew hue-shifted corners.
- **The refinement workspace, `/tracks/[id]/refine`,** lists *improvements*
  (`src/lib/improvements.ts`): open tasks that came from observations, plus
  observations still pending — and nothing else; a task with no observation
  belongs to the Tasks pane. Grouping (type, section, priority, effort) puts
  every item under exactly one heading so counts add up. Ticking rows and
  pressing Start opens a refinement session whose goal and brief are that
  selection (`SessionBrief.items`). Observations can be kept, deferred or
  dismissed here; they leave the list and sit under "Set aside", reopenable.
- **Task priority** is `actions.priority`: `required`, `optional`, or null
  for "nobody said" — which is not the same as required. A deferred idea is
  not a third value; it stays a deferred observation and never becomes a
  task.
- **Listening is recorded, not inferred** (`track_listens`,
  `src/lib/listening.ts`). The player writes a listen after
  `LISTEN_AFTER_SECONDS` of continuous playback (a seek is not listening),
  a capture counts as one, and "Mark as heard" covers the car and the phone;
  two within `LISTEN_DEDUPE_MINUTES` are one pass. "Heard today", "new
  bounce" and "overdue" are read off the newest listen, the newest playable
  version and the clock — never stored — and a day is the *reader's*
  calendar day, so they are computed in the browser (`useIsClient`).
  Listening passes are also an outcome the Weekly Outcomes widget can count
  (`listens`).
- The planner reads `pendingObservations`: a listen plan links to the listen
  page, and a refinement plan with no refinement tasks but undecided
  observations plans *deciding about them*. The Listen quick action goes
  straight to the selected track's listen page.
- All of 0042's reads degrade (no observations, never listened, the built-in
  capture row) and its writes return `MIGRATION_0042_MISSING_MESSAGE`.

## Completion system

What connects the pieces above into "this song gets finished". Everything
here arrived in migration 0043, and none of it is a new dashboard widget.

- **A recommendation is a ranked plan, and it says why.**
  `recommendSessions({ track, minutes, energy, now })`
  (`src/lib/recommendations.ts`) plans every track session kind with the same
  `planSession` and scores each on impact (the song's milestone, required
  tasks, sound gaps, unsettled sections, a bounce nobody has heard, undecided
  observations, a growing estimate), fit to the time, and fit to the energy.
  Each signal carries the sentence it is shown as, so the "why" cannot drift
  from the score. `topRecommendations` keeps grounded plans only, one per
  objective. Pure, recomputed every render, nothing stored. **It never
  invents work**: a kind with nothing behind it is not offered, and a song
  with nothing to go on gets one first step. Energy is a chip on the planner
  (client state, default medium) — it is not saved and not a statistic.
- Accept, modify, or ask again are three controls on the one card
  (`useSessionPlan`): Start accepts; "Change focus" and the time and energy
  chips modify; "Another" steps down the ranking. The focus runner shows the
  same parts (`src/components/planner/plan-parts.tsx`).
- **Completion mode is a timestamp the user sets** —
  `tracks.completion_mode_at`, read with `isCompleting(track)`
  (`src/lib/completion.ts`). Nothing turns it on or off but the switch on the
  finish page. It changes what is recommended (required work first, optional
  exploration no longer offered, a finishing session ranked up); it locks
  nothing.
- **Scope is the open task list split by `actions.priority`**: required,
  optional, not decided (`scopeOf`). Only required work counts toward "what
  is left", and "not decided" is never folded into either side. "Since you
  started finishing" (`scopeChange`) is counted from row timestamps, so it is
  a fact about the list and not a tally.
- **The parking lot is its own table** (`track_parked_ideas`), not a flag on
  `actions` — so every reader of the open task list is unaffected, and a
  parked idea cannot become the next action or inflate an estimate.
  `parkTask` moves a task there (deferring any observations it came from);
  `restoreIdea` brings one back as a task at the bottom. Deferred
  observations are *not* copied in: the lot shows their count and links to
  the refinement workspace, where they already live.
- **The finish line is `/tracks/[id]/finish`** — one responsive route, like
  the arrangement and listen pages. Four steps read off the track
  (`finishLine`): resolve what is required, final creative review, technical
  checks (the export checklist, below), export. The first three are
  advice. **The only gate is the last: `finishTrack` refuses without
  `exportConfirmed`**, because a song is finished when its audio exists, not
  when a box is ticked. "Mark complete" in the track menu links here for the
  same reason. Finishing unpins the song, stamps `tracks.finished_at`
  (optionally `final_version_id`), and the page then offers the freed slot
  to the next song (`nextPinCandidates`: least estimated work first,
  unestimated last). Reopening clears the date.
- **The export checklist is the user's own list, and the ticks are the
  song's** (migration 0044, `src/lib/export-checks.ts`,
  `ExportChecklist`). `export_checks` holds the list — one per owner, the
  same for every song, edited as a draft in a dialog on the finish page —
  and **no rows means the built-in seven** (`DEFAULT_EXPORT_CHECKS`: mono,
  clipping, loudness, heads and tails, formats, naming, project collected),
  the dashboard's "no rows is a valid state" rule. `track_export_checks`
  holds one row per ticked check, keyed by the check's text `key` with **no
  foreign key to the list**: a save replaces the list's rows, so a rename
  keeps its tick (the key is kept) and a check removed and later put back
  by "Reset" finds its tick still there. `attachDetails` puts
  `exportChecks` on every `TrackWithDetails`; the finish line's step 3, the
  planner's completion plan and the Stage Workspace's Finish view all read
  that one field. Reads degrade to the built-in list, unticked; writes
  return `MIGRATION_0044_MISSING_MESSAGE`.
- **The seven `track_finishing_steps` are "Workflow steps" now**, on both
  track pages, and are no longer part of the finish line. They were never
  export checks (stems, vocals, a video); step notes and variations hang
  off them, so they stay where they were under a name that says what they
  are. Do not point the finish line back at `TrackFinishingSteps`.
- The export checklist is rendered by the page beside `FinishWorkspace`,
  not passed into it as a node: a server-rendered element handed to that
  client component as a prop raised a false "unique key" warning.
- **The estimate trend is read off the log that already exists**
  (`track_estimates`; `src/lib/estimate-trend.ts`): the newest estimate
  against the one in force `TREND_WINDOW_DAYS` ago — converging, flat or
  growing, with a dead band of `TREND_FLAT_HOURS`. It describes and does not
  grade: a growing estimate is "the song grew, or you learned how much it
  needs", and it nudges recommendations toward settling scope. Songs with
  one estimate take no part in a pipeline figure (`pipelineTrend` says how
  many it compared). `EstimateTrendChart` is a step line — the figure holds
  until it is changed — drawn in percentages of its box, with a readout line
  for touch and the full log as a table.
- **Finished songs are a measured outcome** (`songs_finished`, counted from
  `tracks.finished_at` while the status is still completed). It leads the
  Weekly Outcomes defaults over a *month*; nothing increments.
- **Studio assets are matched to needs by words**
  (`src/lib/studio-assets.ts`): the palette's categories are free text, so
  there is no id to join on. `getStudioAssetsCached` flattens presets, loop
  stacks, session starters and Push layouts into summaries — it
  never throws and never writes (it does not go through `getSessionStarters`,
  which seeds). They surface in two places only: beside a plan
  (`assetsForSession`) and under a missing sound on the palette page
  (`assetsForNeed`, where "Use" marks the sound ready with the asset noted as
  its source — presets and loop stacks only, since a template is not a
  sound). Each links to the asset on its own page (`/library?q=` seeds the
  library's search); none is re-drawn here.
- **What the browser can and cannot automate.** A web page cannot watch a
  folder, see a project's modified date, tell whether a file still exists, or
  launch Ableton — so none of that is claimed. What is done instead:
  - *Locators → sections.* `ImportSections` on the arrangement page opens a
    picked `.als` **in the browser** (`readAlsFile`: gzip via
    `DecompressionStream`, scanned as a stream so a large set is never held
    whole) and never uploads it. `planSectionImport` is additive — it never
    renames, removes or re-statuses a section. The last locator has no
    length and bars assume 4/4; the preview says both.
  - *Exports → tracks.* "Add bounces" (a quick action) takes several files
    and files each under the song its filename names (`matchExportToTrack`:
    whole-word match, longest name wins, a tie is no match). An unmatched
    file waits for a choice; it is never guessed.
  - *Exports → sessions.* The track log shows a bounce as the output of the
    session it arrived during or within `EXPORT_AFTER_SESSION_MINUTES` of
    (`sessionForExport`) — derived, so there is no link to go stale.
  Both upload paths go through `uploadBounce`
  (`src/components/audio/upload-bounce.ts`).
- All of 0043's reads degrade (not completing, an empty lot, no finished
  songs counted) and its writes return `MIGRATION_0043_MISSING_MESSAGE` —
  except `finishTrack` and `setTrackStatus`, which still finish the song and
  say the date could not be recorded.

## Pad Layout Designer

`/pad-layouts` plans a Push 64 Pads performance layout and shows where each
instrument goes in a Drum Rack. It is a planning tool: no MIDI, no Live
connection. One responsive route (not a track surface, so the parity rule's
two routes do not apply), drawn dark by `.pad-studio` in `globals.css`, which
redefines the theme's colour variables on its own root so the shared
`Button`/`Input` turn dark inside it with no class changes.

- **Assignments are keyed by MIDI note number (0–127), never by pad
  position.** `PadLayoutDoc.pads[36]` is the cell at C1 whatever Push is
  showing; `baseNote` is view state that travels with the layout. Scrolling
  the range therefore cannot move, drop or duplicate anything.
- **The Push grid and the Drum Rack are two drawings of one document**
  (`pushView`, `rackView` in `src/lib/pad-layout/layout.ts`). There is no
  syncing code to keep them in step, and selection, hover and the clipboard
  are in note numbers too — selecting a rack cell *is* selecting its pad.
  Do not give either view state of its own about what a cell holds.
- **Only `src/lib/pad-layout/mapping.ts` knows where a pad lands.** The
  arrangement is data (`PUSH_64_PADS`: two 4-wide halves, rows of four,
  halves 32 apart, base C1, 16-note pages, base up to 112), checked against
  Ableton's own Push 1/2 control script but **not** against a Push 3 script
  or hardware. Correct it there and nowhere else; `noteToPad` searches rather
  than inverts so a new mapping needs no second formula. `padToNote` returns
  null rather than an address outside 0–127, which is how the dead pads at
  the top of the rack are drawn.
- Note names follow Live (60 = C3, so 0 = C-2 and 127 = G8).
- Rack pages are cut relative to the base note, as Live's are (its default
  page starts at 36, not at a multiple of 16), so what Push shows is always
  exactly four whole pages and the short pages sit at the ends of the rack.
- Every edit in `layout.ts` is pure and **returns the same object when it
  changed nothing**; `history.ts` (whole-document undo/redo) relies on that
  to skip no-op steps.
- A pad's colour is its category's unless one was chosen by hand
  (`color: null` means "the category's"); picking a category clears the
  override. Categories are a list in code with no check constraint.
- Persistence copies the dashboard's: one row per named layout in
  `pad_layouts` (migration 0039), the document stored whole, sanitized by
  `readPadLayout` on the way in and out (never throws), and a save
  conditional on the revision it was based on. The page edits a draft —
  nothing is written until Save — and a layout with no row yet has
  `id: null`; New, Duplicate and Import all make one. Without the table the
  designer still opens and exports; saving names the file to run.
- Drag is Pointer Events through `usePadDrag`; the drop target is whatever
  element under the pointer carries `data-pad-note`, in either view. **A
  mouse drags on travel; a finger drags only after holding still** (350ms,
  the home-screen gesture), because a finger that travels is a scroll and the
  grid is most of a phone's screen. Once a hold completes, a non-passive
  `touchmove` listener holds the page still. Do not put `touch-action: none`
  on the pads for touch.
- **Presses are handled on `click`, not `pointerup`,** and a double press is
  detected there (two clicks on one cell within 400ms), not by `dblclick`. A
  touch is followed by a compatibility `mousedown` that focuses the cell, so
  anything focused from `pointerup` loses focus at once; `click` is after it
  and still a user gesture, which iOS needs to raise the keyboard.
- **Nothing on this page may depend on hover, a modifier key or a double
  click alone.** Each has a touch path: hover linkage is also selection;
  Shift/⌘ is the "Select several" toggle (shown for a coarse pointer); drag
  is also "Move to another pad" in the inspector, then a tap on the
  destination; rename by double press focuses the inspector's field on touch
  instead of a field on the pad (a 16px field does not fit a 40px pad).
- Narrow (under `@3xl` of the designer's own width) the order is Push grid,
  inspector, rack — a tap on a pad is followed by the inspector, so it sits
  directly under the grid with its actions above the pickers. The rack there
  is as tall as its pages with no inner scroll box (the dashboard's "no
  scroll box inside a scrolling page" rule) and shows only the pages on Push
  until asked for all 128.
- Cells show the note name only. MIDI numbers are the storage key and stay in
  the CSV export, but are not printed on pads, rack cells or the image.
- The PNG export is drawn on a canvas from the same two view models
  (`export-image.ts`), not captured from the DOM.

## Sign-in gate

One owner, one account, and a lock that is off until it is configured.

- **The gate is off until `OWNER_EMAIL` is set, and fails closed once it is.**
  Unset means the app is as public as it always was — a build that locked the
  door on merge would lock its owner out before an account existed — and
  Settings → Account says so in plain words with the steps to fix it. Set, a
  request gets in only with a verified Supabase session whose email is that
  address; a session that cannot be checked (auth unreachable, env missing) is
  not let in. It is an allowlist of one, not "any signed-in user": a Supabase
  project accepts sign-ups from anyone holding the anon key unless that is
  turned off in its dashboard.
- **`src/proxy.ts` is the gate** (Next 16's name for middleware). The rules are
  pure functions in `src/lib/auth/config.ts` — who the owner is, which paths
  are public, where `next` may point (`safeNextPath`: this site only). The
  matcher covers everything but `_next/static` and `_next/image`, and must stay
  a string literal for Next to read at build time. **Never add a page path to
  its exclusions**: a server action is a POST to the page it is used on, so an
  excluded path's actions run unchecked. A new public path goes in
  `PUBLIC_PATHS` instead, and must read no data.
- **The proxy stamps what it lets in; the data client checks the stamp.** The
  stamp (`src/lib/auth/stamp.ts`) is an HMAC keyed with the service-role key,
  sent on in a request header the proxy always overwrites — so a browser can
  neither forge it nor smuggle one through. `getAccess()` reads it back
  (`open` / `owner` / `locked`, never throws, no network), and
  `getServerSupabase()` answers every query from a `locked` request with a 401
  before it leaves the server. That second check is why a matcher mistake
  costs a broken page rather than the whole database. It *returns a Response*
  rather than throwing: postgrest-js treats a thrown fetch as a dropped
  connection and retries a read three times over seven seconds.
- **Two server clients, never mixed.** `getServerSupabase()` is the data
  client: service-role key, no cookies, used by every fetcher and action.
  `getSessionSupabase()` (`src/lib/supabase/session.ts`) holds the anon key and
  the session cookie and is used by exactly two actions, `signIn` and
  `signOut` (`src/app/actions/auth.ts`). No query runs with a visitor's
  permissions and no fetcher handles a cookie.
- **A signed-out visitor is shown no data.** The root layout renders bare
  `{children}` when `getAccess()` is `locked` — the sidebar prints the current
  track and the week's figures on every page, the login page included if it
  were drawn there — and `/login` imports no fetcher. `signIn` and `signOut`
  call `revalidatePath("/", "layout")` before redirecting, because the layout
  is shared between `/login` and the app and would otherwise keep whichever
  side of that branch it drew first.
- **Signing out does not wait for Supabase's permission.** auth-js removes the
  session cookie only after the Auth server confirms the logout, so a dropped
  connection or a 5xx would leave it in place and the proxy would let the
  "signed-out" owner straight back in. `forgetSession` deletes the session
  cookies itself (`isSessionCookieName`) whatever that call returned.
- **A refused server action is told so in words.** From a tab that outlived
  its session the proxy answers 401 with `Content-Type: text/plain` — exactly
  that, no charset — because Next shows the body of such a response as the
  action's error message and the app's toasts print it. It is not redirected:
  bouncing the tab to `/login` would discard whatever was typed into it.
- **The session cookie is not `httpOnly`**, deliberately: uploads go from the
  browser straight to Storage, and `getBrowserSupabase()` (`createBrowserClient`)
  has to present the session itself. It is `secure` in production builds
  (`SESSION_COOKIE_OPTIONS`, shared by all three clients so they agree).
- **Storage accepts the signed-in owner and nobody else** (migration 0045).
  The twenty `anon` policies of 0003, 0004, 0011 and 0020 are gone; four
  remain, `to authenticated` *and* through `private.is_studio_owner()` — the
  project's oldest account, because the database is never told `OWNER_EMAIL`
  and `authenticated` alone is anyone who can create an account. So **a
  browser upload needs the gate on and the browser signed in**: an install
  with no sign-in cannot upload, and 0045 is applied only after every device
  is signed in. The server is untouched (service-role key bypasses policies).
  A refusal reaches the person as `UPLOAD_REFUSED_MESSAGE`
  (`src/lib/upload-errors.ts`) — every browser upload reports its error
  through `uploadErrorMessage` or `audioUploadErrorMessage`, never Storage's
  raw sentence. `storage-lock.test.ts` replays every storage policy in the
  migrations and fails on one that names `anon`, on a bare `to
  authenticated`, or on a browser-upload bucket with no owner policy: **a new
  bucket the browser writes to gets its policy by extending the four, not by
  copying an old `anon` block.**
- **Public buckets are still public.** `track-images`, `resource-files` and
  `library-artwork` serve a file to anyone holding its exact address, with no
  policy consulted — that is how a cover renders. The addresses carry a
  random UUID and can no longer be listed. Making them private means signing
  every image and PDF address (and `CoverArt`'s optimizer fetching them), and
  has not been done.
- `auth-gate.test.ts` covers the rules, the stamp, the proxy's decisions
  (with Supabase Auth mocked), the matcher's coverage and the data client's
  refusal.

## Export

Settings → Your data downloads everything as one JSON file
(`GET /api/export`).

- **The manifest is data, and a test keeps it whole.**
  `src/lib/export/manifest.ts` lists every table with its primary key (rows
  are read a page at a time, and paging is only stable over a total order)
  and whether it has an `owner_id` to filter on. `export.test.ts` reads
  `database.types.ts` and fails when a table exists that the list does not
  name — **a new table goes in `EXPORT_TABLES` in the same PR**, and a new
  column that points at a stored file goes in `FILE_COLUMNS`.
- **A failed read fails the export.** A backup that looks complete and is
  not is worse than none, so a table that errors aborts the download
  (`ExportReadError`, a 500 naming the table). The one exception is a table
  the database does not have yet, which cannot hold data and is listed under
  `missing_tables`.
- **Rows, not media.** Audio, images and PDFs stay in Storage; `files` lists
  where each one is (bucket and path, or the stored address), derived from
  the rows in the same document.
- **It is behind the gate twice**: the proxy's matcher covers `/api/export`,
  and the route answers a `locked` request with 401 before reading a table,
  because it is the one response that carries the whole database. It is not
  a public path and must never become one.
- The button fetches and then saves (`ExportDataButton`), rather than being
  an `<a download>`: a link would save a failed export as a file named like
  a backup with an error inside.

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

## Migrations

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

## Conventions

- Server components are the default; mark client components with `"use client"` only when they need state, refs, or browser APIs.
- **A client component that opens from a trigger renders that trigger itself.**
  `TrackActionsMenu`, `AddNoteDialog` and `AddResourceDialog` each draw their
  own button and take only its classes or label as props. Passing the trigger
  as `children` from a server component into Radix's `asChild` Slot leaves the
  button out of the HTML the dev server renders, and hydration then fails and
  redraws the whole list — on `/tracks` that was every row. A production
  build happens to inline the element today, so it only showed in dev, where
  a standing hydration error hides the next real one. Pass such a component
  the fields it reads, not a whole `TrackWithDetails`: props cross to the
  browser.
- **An embed across two tables joined by more than one foreign key names the
  key** (`tracks!track_versions_track_id_fkey!inner(…)`). PostgREST will not
  choose between two relationships: the whole read fails with PGRST201.
  Migration 0043 gave `tracks` a second link to `track_versions`
  (`final_version_id`), and the bounce count written before it took the
  Weekly Outcomes widget down in production. Nothing type-checks a select
  string, so `ambiguous-embeds.test.ts` reads the migrations for such pairs
  and every query in `src` for an unhinted embed across one — a new foreign
  key that makes an old query ambiguous fails there, not on the dashboard.
- **Root-layout chrome never throws on a read.** The sidebar's data panels
  (`SidebarFocusPanel`, `SidebarStats`) render inside `src/app/layout.tsx` on
  every page, including on phones where CSS merely hides them. A throw there
  has no page-level `error.tsx` above it: it reaches `global-error.tsx` and
  replaces the whole app, whatever page the user was on — which is how one
  transient Supabase "Gateway Timeout" during a resources-page refresh became
  a full-screen "Something went wrong" for a save that had already succeeded.
  So the chrome catches, logs (`logSupabaseError`) and degrades: the focus
  panel to the plain `SidebarFocusLink`, the stats block to "Unavailable right
  now" rather than confident zeros. The fetchers they call keep throwing — on
  their own pages a failed read *should* reach that page's boundary.
  `layout-chrome-reads.test.ts` asserts the catch.
- **A control that says Back goes back.** It is a `BackLink`
  (`src/components/back-link.tsx`), never a `<Link>` to the parent page: a
  link *pushes* the parent, and the parent's own Back then returns to the
  page you just left — "Back to track" on the focus runner and the track's
  Back arrow used to send each other round for ever. The installed app is
  `display: standalone`, so on an iPhone there is no browser Back to escape
  with. Two more ways history grew loops, both now closed: a change of view
  rather than of place (the mobile track's pane tabs, a starter's
  previous/next) *replaces* the entry (`replace` on the link, plus
  `replaceTop`/`replaceRoute` so the nav stack agrees); and a page that is
  finished with (a stopped timer, a logged session) is replaced or unwound
  (`replaceRoute`, `leaveFor` in `src/lib/nav-stack.ts`), never pushed over.
  `NavigationTracker` treats a `popstate` as a step through history
  (`settlePop`), so the phone's own back gesture keeps the stack honest.
  Two things that broke it, both found by pressing Discard a dozen times:
  **a nav destination is never a page that redirects** — the redirect
  replaces its history entry but the tracker has already recorded the
  signpost, so the stack is one longer than history and `leaveFor` goes back
  a step too far (a `/focus` signpost for the phone's Focus tab did this);
  and **`leaveFor` does not `router.refresh()` after `router.replace()`** —
  the refresh raced the navigation and about one time in six won, leaving a
  blank wrap-up page. Only its go-back branch refreshes.
- Server actions that mutate track-level data must call `revalidateTrackSurfaces(trackId)` from `src/lib/revalidate-track.ts`, which revalidates **both** route shapes plus the dashboard/focus/session surfaces. Do not hand-roll `revalidatePath` lists.
- User-facing errors in client components go through `useToast()` (`src/components/toast.tsx`, provider mounted in the root layout) — never `window.alert()`. `toast(message, { action, duration })` puts one button on the toast ("Undo", "Cancel"); pressing it runs the action and dismisses the toast, and timing out runs nothing. Toasts sit above dialogs (`z-[100]`): most validation errors are raised from inside one, and under the dialog's backdrop the action just looked like it did nothing. Write the message for the person — a schema's messages are user copy (see the widget registry), never a raw Zod string.
- Optimistic UI uses React 19's `useOptimistic` (see `TrackTodoList`).
- Persistent chrome (sidebar, mobile header, mobile bottom nav, library
  mini-player) is pinned with `position: fixed`, **never** `sticky`, and its
  positioning classes live in `src/lib/layout-chrome.ts` (`APP_CHROME`).
  `sticky` keeps regressing into "the nav bar moves when I scroll" — an
  ancestor gaining `overflow`, a parent that stops being taller than the bar,
  or horizontal page overflow all unpin it silently. Because fixed chrome is
  out of flow, the scrolling column reserves its space via
  `APP_CHROME.contentColumn` / `.mainPadding`; `layout-chrome.test.ts` asserts
  those offsets still match the chrome's dimensions.
- Artwork — track covers, album covers, library artwork, resource thumbnails —
  renders through `CoverArt` (`src/components/cover-art.tsx`), never a bare
  `<img>`. Uploads are full-resolution originals and most slots that show them
  are 24-96px, so `CoverArt` wraps `next/image` to serve a resized, lazy WebP.
  It takes `fill`, so **the calling element must be `relative` and carry its
  own dimensions**, and it requires an explicit `sizes` describing that slot —
  a wrong `sizes` silently undoes the whole thing. Hosts the optimizer may
  fetch from are listed once in `src/lib/image-hosts.ts`, which `next.config.ts`
  and `CoverArt` both read; an unlisted host degrades to a lazy `<img>` rather
  than throwing. Image uploads go through `prepareImageUpload`
  (`src/lib/image-downscale.ts`) and are stored with a one-year `cacheControl`,
  since every storage key is unique per upload.
- Styling: Tailwind utility classes, no CSS modules. Use `cn()` / `tailwind-merge` for conditional classes.
- **Form fields are 16px on touch screens.** iOS zooms the page in whenever it
  focuses a field whose text is under 16px, and never zooms back out;
  client-side navigation then carries the zoom to every later page, which is
  what "I keep pinching the app back to size on my phone" was. `globals.css`
  redefines `--text-xs`/`--text-sm` to 1rem on `input`, `textarea` and
  `select` under `(pointer: coarse)`. Tailwind's size utilities read those
  variables when they apply, so a field's `text-sm` is 14px with a mouse and
  16px on a phone with no class change, and a field with no size is floored
  at `max(1rem, 1em)`. An arbitrary size on a field (`text-[13px]`) skips the
  variables, so fields do not take one; and a layout that only fits the
  desktop size breaks on touch (`SessionFormDialog` puts start and minutes
  side by side only `sm:pointer-fine:`). Never stop the zoom with
  `maximum-scale=1`: it also stops Android users pinch-zooming at all.
  `mobile-zoom.test.ts` compiles the stylesheet to check the rule.
- **A page that is one column on a phone gets its desktop arrangement from
  its own width, and the phone column does not change.** The focus runner,
  `/focus/log` (and the starter wrap-up), `/tracks/new`, `/tracks/[id]/edit`,
  `/albums/new`, the finishing-step notes and `/templates/[id]` each wrap
  their root in `@container` and switch with `@3xl:`/`@4xl:` variants, not
  `md:`/`lg:`: the sidebar takes 16rem of a desktop window, so the viewport
  overstates the room by that much. Below the breakpoint the markup is the
  phone's tree exactly — wrappers added for the wide layout are `contents`,
  hidden, or nested `space-y` blocks where margins matter (`contents` boxes
  take none) — and document order matches what is on screen in both. A
  phone screenshot taken before and after such a change should be identical.
- **Nothing is wider than a phone's screen.** Safari shrinks a page whose
  content is wider than the viewport to fit it, so one overflowing element
  reads as the app rescaling itself between pages.
  Rendered user text wraps (`wrap-anywhere`) and its code blocks scroll in
  place (`[&_pre]:overflow-x-auto`); `MarkdownBody` and `NotesEditor` carry
  both. A button-styled label that can hold a name truncates (`BackLink`),
  since button styles never wrap. A row of full-size buttons has to be allowed
  to shrink so it can wrap, which is why `SunoStatusToggle`'s group is not
  `shrink-0`.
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
