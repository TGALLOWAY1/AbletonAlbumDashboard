-- The export checklist: the user's own list of what to check before a song
-- is called finished, and which of them each song has passed.
--
-- The finish line's "Technical checks" step used to read the seven workflow
-- steps of 0023/0030 (create Suno variations … cleanup in Ableton). Those are
-- how a song gets *made*; none of them asks whether the export is sound. This
-- is the list that does — mono, clipping, loudness, heads and tails, formats,
-- naming, project collected — and it is the user's to rewrite.
--
-- Nothing here is destructive: two new tables. No column or table is dropped
-- and no existing value is rewritten. `track_finishing_steps` and everything
-- hanging off it (variations, step notes) are untouched and still drawn on
-- the track page, as "Workflow steps".
--
-- 1. export_checks — the list, one row per check, in order. No rows means
--    "the built-in seven" (src/lib/export-checks.ts), the quick_capture_tags
--    arrangement of 0042: a list small enough to be replaced whole on every
--    save. `key` is what a tick points at, and it is text rather than this
--    row's id for two reasons: a built-in check can be ticked before the list
--    has ever been saved (there is no row to point at yet), and re-saving the
--    list replaces every row — a tick that pointed at an id would be orphaned
--    by renaming a neighbour.
--
-- 2. track_export_checks — one row per (song, check) that has been ticked.
--    A tick is the row existing and `checked_at` is when; unticking deletes
--    it. There is deliberately no foreign key to export_checks: removing a
--    check from the list must not delete what songs passed, and putting it
--    back (or "Reset to defaults") brings those ticks back with it. A tick
--    whose check is no longer on the list is simply not drawn.
--
-- Reads degrade without this file (the built-in list, nothing ticked) and
-- writes name it — see MIGRATION_0044_MISSING_MESSAGE in
-- src/lib/migration-errors.ts.

create table if not exists export_checks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  key text not null,
  label text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  constraint export_checks_key_check check (key ~ '^[a-z0-9_-]{1,64}$'),
  constraint export_checks_label_check check (char_length(label) between 1 and 120),
  constraint export_checks_owner_key_unique unique (owner_id, key)
);

create index if not exists export_checks_owner_idx
  on export_checks (owner_id, sort_order);

create table if not exists track_export_checks (
  track_id uuid not null references tracks(id) on delete cascade,
  check_key text not null,
  checked_at timestamptz not null default now(),
  primary key (track_id, check_key),
  constraint track_export_checks_key_check check (check_key ~ '^[a-z0-9_-]{1,64}$')
);

-- Server-side access only (service role), like every table since 0016.
alter table export_checks       enable row level security;
alter table track_export_checks enable row level security;
