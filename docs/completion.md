# Finishing songs

How the app says where a song is, what a sitting is for, how listening turns
into work, and what "finished" means. Four layers, each built on the last.

> Moved here from CLAUDE.md, which now holds the rules and points to this file for the reasoning.
> Read it before changing this area; when the code changes, change this with it.

## Completion model

How far along a song is, in the three things the app now prints everywhere a
percentage used to be. All three arrived in migration 0040.

- **There are no completion percentages.** Not on the dashboard, the sidebar,
  the track header or the library cards. The five `track_stages` bars are
  retired: migration 0046 copied what they implied into `tracks.milestone`
  for every track that had not chosen one, made `ideation` the column's
  default and stopped new tracks seeding stage rows. The table is read in
  exactly one place — `suggestLegacyMilestones`, only for a track with no
  milestone on a database that has not had 0046 — and is dropped in a later
  migration (docs/testing.md, "Removing something the previous build still
  reads"). `TrackEffort` (`src/components/track-effort.tsx`) is what a card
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
