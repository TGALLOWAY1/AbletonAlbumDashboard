-- Finish Five: saved Push pad layouts (the Pad Layout Designer, /pad-layouts).
--
-- WHY
-- ---
-- The Pad Layout Designer plans which instrument sits on which cell of an
-- Ableton Drum Rack, drawn as Push's 64 Pads grid. A layout is a reusable
-- performance template ("Live set A", "Finger-drum kit"), so it has to follow
-- the user across devices like everything else here — a row, not browser
-- storage.
--
-- One row per named layout. `layout` is the whole template as a versioned
-- JSON document: the visible base note and the assignments keyed by MIDI
-- note number 0-127 (see src/lib/pad-layout/layout.ts). It is a document
-- rather than a row per cell for the reasons 0038 gives for dashboards:
--
--   - a layout is edited as a draft and saved as a unit, so it is one write
--     with no window where half a rearrangement is stored;
--   - the categories and the document's shape are owned by the code; the
--     document carries its own `version` and is sanitized when it is read
--     (readPadLayout), so adding a category never needs a migration;
--   - nothing queries inside it. Every read is "this owner's layouts".
--
-- No check constraint on the document's contents, for the same reason.
--
-- A database with no rows here is a valid state: the page opens on an
-- unsaved empty layout and the first save creates the row. So this migration
-- backfills nothing.
--
-- Additive only. Nothing is dropped or rewritten.

create table if not exists pad_layouts (
  id          uuid        primary key default gen_random_uuid(),
  owner_id    uuid        not null,
  name        text        not null,
  layout      jsonb       not null,
  sort_order  integer     not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists pad_layouts_owner_idx
  on pad_layouts (owner_id, sort_order, created_at);

-- Same posture as every other table since 0016: RLS on, no policies, the
-- server's service-role client bypasses it.
alter table pad_layouts enable row level security;
