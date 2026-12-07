-- Listen, identify & refine (roadmap stage 3): what was heard in a bounce,
-- when the song was last listened to, and how much a task matters.
--
-- Nothing here is destructive: three new tables and one new nullable column.
-- No column or table is dropped and no existing value is rewritten.
--
-- 1. track_observations — one thing noticed while listening: a moment in a
--    bounce, a tag ("Add fill"), an optional note.
--
--    `time_seconds` is the playhead when it was captured, and it only means
--    something against the audio it was heard in, so the row also carries
--    `version_id`. Both the version and the section it fell in are kept
--    twice — as a link (`on delete set null`) and as the name at the time
--    (`version_label`, `section_name`) — because a bounce gets replaced and
--    an arrangement gets rearranged, and "1:24 in the March bounce, during
--    Drop A" has to stay readable after either has gone.
--
--    `category` is free text with no check constraint, like
--    track_palette_items.category: the eleven categories are a list in code
--    (src/lib/observations.ts) and adding one must never need a migration.
--
--    `status` is what the user decided about it: still `open`, `kept` (worth
--    remembering, nothing to do — a great moment), `deferred` (not for now),
--    `dismissed`, or `done` (dealt with directly). Becoming a task is *not* a
--    status: it is `action_id`, the task the observation was folded into.
--    Several observations can point at one task, which is how "two drum
--    fills" becomes a single piece of work that still knows both timestamps.
--    `on delete set null`, so deleting that task hands its observations back
--    as open rather than losing them.
--
-- 2. track_listens — a listening pass. One row each time the song was
--    heard; "heard today" and "overdue" are read off the newest row, never
--    stored. Listening counts as work even when nothing is captured, so this
--    is its own record rather than something inferred from observations.
--
-- 3. quick_capture_tags — the user's own row of capture buttons, in order.
--    No rows means "the built-in six"; the vocabulary they are picked from is
--    in code. One row per button rather than a document because the row is
--    tiny and replaced whole.
--
-- 4. actions.priority — whether a task is `required` for the song to be
--    finished or `optional`. Null means nobody said, which every task before
--    this is. A deferred idea is not a third value here: it stays an
--    observation with status `deferred` and never becomes a task at all.
--
-- Reads degrade without this file and writes name it — see
-- MIGRATION_0042_MISSING_MESSAGE in src/lib/migration-errors.ts.

create table if not exists track_observations (
  id uuid primary key default gen_random_uuid(),
  track_id uuid not null references tracks(id) on delete cascade,
  version_id uuid references track_versions(id) on delete set null,
  version_label text not null default '',
  time_seconds numeric(8, 2),
  section_id uuid references track_sections(id) on delete set null,
  section_name text not null default '',
  category text not null,
  label text not null,
  note text not null default '',
  status text not null default 'open',
  action_id uuid references actions(id) on delete set null,
  status_changed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint track_observations_time_check check (
    time_seconds is null or (time_seconds >= 0 and time_seconds <= 86400)
  ),
  constraint track_observations_category_check check (char_length(category) between 1 and 40),
  constraint track_observations_label_check check (char_length(label) between 1 and 60),
  constraint track_observations_note_check check (char_length(note) <= 500),
  constraint track_observations_status_check check (
    status in ('open', 'kept', 'deferred', 'dismissed', 'done')
  )
);

create index if not exists track_observations_track_idx
  on track_observations (track_id, created_at);

create index if not exists track_observations_action_idx
  on track_observations (action_id)
  where action_id is not null;

create table if not exists track_listens (
  id uuid primary key default gen_random_uuid(),
  track_id uuid not null references tracks(id) on delete cascade,
  version_id uuid references track_versions(id) on delete set null,
  listened_at timestamptz not null default now()
);

create index if not exists track_listens_track_idx
  on track_listens (track_id, listened_at desc);

create table if not exists quick_capture_tags (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  category text not null,
  label text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  constraint quick_capture_tags_category_check check (char_length(category) between 1 and 40),
  constraint quick_capture_tags_label_check check (char_length(label) between 1 and 60)
);

create index if not exists quick_capture_tags_owner_idx
  on quick_capture_tags (owner_id, sort_order);

alter table actions add column if not exists priority text;

alter table actions drop constraint if exists actions_priority_check;
alter table actions add constraint actions_priority_check check (
  priority is null or priority in ('required', 'optional')
);

-- Server-side access only (service role), like every table since 0016.
alter table track_observations enable row level security;
alter table track_listens      enable row level security;
alter table quick_capture_tags enable row level security;
