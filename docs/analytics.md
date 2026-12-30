# Progress and analytics

`/analytics`: the work heatmap, the figures measured over it and the session
history — and the rules the dashboard's smaller windows onto the same data
follow.

> Moved here from CLAUDE.md, which now holds the rules and points to this file for the reasoning.
> Read it before changing this area; when the code changes, change this with it.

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
