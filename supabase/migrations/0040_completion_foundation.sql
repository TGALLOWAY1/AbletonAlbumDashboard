-- Completion foundation (roadmap stage 1): what kind of work is left on a
-- song, how long the user thinks it will take, how the song is laid out, and
-- what a session handed on to the next one.
--
-- Until now a track's standing was five percentages (track_stages) averaged
-- into one. A percentage answers "how far through" with a number nobody can
-- check and says nothing about what to do next. This replaces it with four
-- things that can be acted on. Nothing here is destructive: track_stages is
-- left exactly as it is and still seeds a track's milestone until one is
-- chosen (see `trackMilestone` in src/lib/milestones.ts).
--
-- 1. tracks.milestone — the kind of work that remains, one of six. It is a
--    pointer the user moves, in either direction, not a ladder: going back to
--    sound design from mixing is a normal thing to do. NULL means "never
--    chosen", and the app reads the old stage rows to suggest one.
--
-- 2. track_estimates — the user's own estimate of hours left, as a log. The
--    current estimate is the newest row; there is no "current" column to keep
--    in step with it, for the reason 0035 gives for resources: a tally cannot
--    be un-done and a log can. An estimate is typed, never computed — it can
--    go up while hours are being logged, and that is information. `session_id`
--    records which session's hand-off produced it, when one did.
--
-- 3. track_sections — the song's own arrangement: named sections in order,
--    a length in bars when known, and where each one stands. `bars` is
--    nullable because "I know there is an outro, not how long" is a real
--    state. `status_changed_at` is what lets "sections established this week"
--    be counted from the rows instead of from a counter.
--
-- 4. sessions.goal / goal_achieved / handoff_next — the hand-off. The goal
--    used to be pasted into notes_md as a "**Goal:**" line because it had no
--    column; old rows keep that line and are left alone. `handoff_next` is a
--    snapshot of what the session said to do next. It is history only: the
--    live "next action" on a track is still the top of its open task list,
--    which the hand-off writes to.
--
-- Constraints are named so the app can tell a too-narrow list from any other
-- failure (the lesson of 0026).

alter table tracks add column if not exists milestone text;

alter table tracks drop constraint if exists tracks_milestone_check;
alter table tracks add constraint tracks_milestone_check check (
  milestone is null or milestone in (
    'ideation',
    'sound_design',
    'arrangement',
    'refinement',
    'mixing',
    'finish'
  )
);

create table if not exists track_estimates (
  id         uuid primary key default gen_random_uuid(),
  track_id   uuid not null references tracks(id) on delete cascade,
  hours      numeric(6,2) not null,
  session_id uuid references sessions(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint track_estimates_hours_check check (hours >= 0 and hours <= 999)
);

create index if not exists track_estimates_track_idx
  on track_estimates (track_id, created_at desc);

create table if not exists track_sections (
  id                uuid primary key default gen_random_uuid(),
  track_id          uuid not null references tracks(id) on delete cascade,
  name              text not null,
  bars              integer,
  status            text not null default 'not_arranged',
  notes             text not null default '',
  sort_order        integer not null default 0,
  status_changed_at timestamptz not null default now(),
  created_at        timestamptz not null default now(),
  constraint track_sections_name_check check (char_length(name) between 1 and 60),
  constraint track_sections_bars_check check (bars is null or (bars > 0 and bars <= 999)),
  constraint track_sections_status_check check (
    status in ('not_arranged', 'needs_work', 'issue', 'established')
  )
);

create index if not exists track_sections_track_idx
  on track_sections (track_id, sort_order, created_at);

alter table sessions add column if not exists goal text;
alter table sessions add column if not exists goal_achieved boolean;
alter table sessions add column if not exists handoff_next text;

-- Same posture as every other table since 0016: RLS on, no policies, the
-- server's service-role client bypasses it.
alter table track_estimates enable row level security;
alter table track_sections  enable row level security;
