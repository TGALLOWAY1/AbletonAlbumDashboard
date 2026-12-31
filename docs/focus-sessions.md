# Focus sessions

Starting a session, running it, and ending it as a hand-off: the focus
runner, the wrap-up page and the controls they share with the dashboard.

> Moved here from CLAUDE.md, which now holds the rules and points to this file for the reasoning.
> Read it before changing this area; when the code changes, change this with it.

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
  `useSyncExternalStore`). Notes typed while the
  timer ran are carried in, once (`carrySessionNotes` in
  `src/lib/handoff.ts`): into "What changed" for a session on a song, into
  the session's note when there is no song or they are too long for that
  column. They are read off the session until the field is edited, not
  copied at mount — a hard reload restores the session after the page's
  first render.
- **The wrap-up comes back from a reload as it was left.** A stopped session
  is kept in the tab's storage until it is logged, so a reload always kept
  the time — and used to lose everything else. Two faults, found when a page
  that could not save needed reloading (docs/conventions.md, "A page from
  before the last update"):
  - *The answers were component state.* They are now `ctx.wrapUp`
    (`WrapUpDraft`, `src/lib/wrap-up.ts`), stored and restored with the
    session and cleared with it. A key that is absent has not been touched,
    which is what "read off the session until the field is edited" now
    means; `patchWrapUp` writes only the keys it is passed.
  - *The times were "now, when this page opened".* After a reload the page
    first renders before the session is read back, with no time worked, and
    it froze that: a two-hour session was saved as starting and ending at
    the reload, zero seconds long. A session ended when it was stopped —
    `loggedWindow` takes the end from `stoppedAtMs` and the start from the
    time worked, as the starter wrap-up always did. **A session's times
    never come from when a page was opened.**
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

- The focus runner's track and session-type pickers are decided by the pure
  helpers in `src/lib/focus-runner.ts`; switching track mid-session patches
  the running session in `FocusSessionProvider` *before* the route change so
  the destination page owns it at once, and the goal re-seeds from the new
  track unless the user typed their own.
