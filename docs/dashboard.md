# The dashboard

The home page: the shortlist of pinned tracks, studio tasks, and the widget
system the whole page is built from.

> Moved here from CLAUDE.md, which now holds the rules and points to this file for the reasoning.
> Read it before changing this area; when the code changes, change this with it.

## What is on it

- **The dashboard (`src/app/page.tsx`) is a grid of widgets the user arranges**
  — see "The widget system" below. It is still a single responsive surface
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

- The shortlist is the Finish Five Pipeline widget (type `pinned-tracks`,
  `src/components/dashboard/widgets/pinned-tracks-list.tsx`): compact rows
  with dividers, since the widget is already a card. A row prints milestone,
  next action and hours remaining; pressing its name **selects** the track for
  the dashboard (see "Completion model" in [completion.md](completion.md)) rather than opening it — Open is in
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
  `TrackHeaderBar` (so both track surfaces get it — the parity rule in CLAUDE.md; on a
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

- **The dashboard toolbar is one row.** On a phone every line above the
  first widget decides what makes the first screen, so the row is the layout
  name (which is the switcher) and three buttons that drop their labels below
  `sm:` (`TOOLBAR_BUTTON_CLASS` in `dashboard-shell.tsx`), fitting down to a
  375px phone. There is no greeting and no tagline. The default layout's
  phone order leads with the Current Track card, then the shortcuts, the
  session planner, that track's tasks, the listening checklist and the
  pipeline.

## The widget system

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
