-- The completion system (roadmap stage 4): a song can be put into completion
-- mode, ideas can be parked instead of growing the finish line, and finishing
-- a song is recorded as the moment it happened.
--
-- Nothing here is destructive: three new nullable columns and one new table.
-- No column or table is dropped and no existing value is rewritten.
--
-- 1. tracks.completion_mode_at — when the user moved this song from
--    exploring to finishing; null while it is still exploration. A timestamp
--    rather than a boolean because "what was added to the list since I
--    decided to finish" is the question completion mode exists to answer,
--    and it is counted from `actions.created_at` against this moment. Nothing
--    sets it but the user, and clearing it is always allowed.
--
-- 2. tracks.finished_at — when the song was marked finished. `status =
--    'completed'` already says *that* it is; this says *when*, so finished
--    songs can be counted over a week or a month like every other outcome.
--    It is NOT backfilled for songs completed before this migration: nobody
--    recorded when that was, and a made-up date would put them in the wrong
--    week. They still count as finished everywhere a date is not needed.
--
-- 3. tracks.final_version_id — the uploaded bounce the user named as the
--    finished export, when there is one. Optional on purpose: the finished
--    file usually lives on the studio machine, and the confirmation that it
--    exists is part of the act of finishing, not a stored flag.
--    `on delete set null`, so deleting that bounce does not un-finish a song.
--
-- 4. track_parked_ideas — the parking lot: ideas that do not need to go into
--    this song. A row is plain text plus what it carried if it used to be a
--    task (estimate, stage), so bringing it back loses nothing that was
--    typed. It is its own table rather than a flag on `actions` because a
--    parked idea is, by definition, not work on the list — every reader of
--    open tasks would otherwise have to remember to leave it out.

alter table tracks add column if not exists completion_mode_at timestamptz;
alter table tracks add column if not exists finished_at timestamptz;
alter table tracks add column if not exists final_version_id uuid
  references track_versions(id) on delete set null;

create table if not exists track_parked_ideas (
  id uuid primary key default gen_random_uuid(),
  track_id uuid not null references tracks(id) on delete cascade,
  body text not null,
  estimated_minutes integer,
  category text,
  created_at timestamptz not null default now(),
  constraint track_parked_ideas_body_check check (char_length(body) between 1 and 500),
  constraint track_parked_ideas_minutes_check check (
    estimated_minutes is null or estimated_minutes between 1 and 6000
  )
);

create index if not exists track_parked_ideas_track_idx
  on track_parked_ideas (track_id, created_at desc);

-- Server-side access only (service role), like every table since 0016.
alter table track_parked_ideas enable row level security;
