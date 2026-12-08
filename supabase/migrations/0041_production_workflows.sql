-- Production workflows (roadmap stage 2): what a session is *for*, which
-- sounds a song has and still needs, the reference it is being shaped
-- against, and which section a task belongs to.
--
-- Nothing here is destructive: four additions, no column or table dropped,
-- no existing value rewritten.
--
-- 1. sessions.workflow — the kind of session, one of nine (Sound Design,
--    Arrangement, Listen & Identify, …; see src/lib/session-kinds.ts). It is
--    separate from session_type_id on purpose: session types are the user's
--    own list and colour the history, while a workflow is a fixed vocabulary
--    that says what the session should produce. Null for every session
--    logged before this, and for one started without choosing.
--
-- 2. track_palette_items — a track's sound palette: the musical elements it
--    needs to be arranged, each either ready or still missing, required or
--    optional. `category` is free text with no check constraint — Drums,
--    Bass, Melodic and FX are only the suggestions — because adding a
--    category must never need a migration (the rule resources.tags follows).
--    `section_id` marks a placeholder: a sound found missing while arranging
--    that section. It is `on delete set null`, so removing a section never
--    removes the gap it revealed.
--
-- 3. tracks.reference_name + track_reference_sections — the structure of a
--    reference track, used as a blueprint. Deliberately a separate table from
--    track_sections: the map printed on the dashboard is only ever the song's
--    own sections, and keeping the reference in its own table makes mixing
--    the two impossible rather than merely discouraged.
--
-- 4. actions.section_id — an optional link from a task to the section of the
--    arrangement it is about. `on delete set null`: deleting a section leaves
--    its tasks on the track.
--
-- Reads degrade without this file and writes name it — see
-- MIGRATION_0041_MISSING_MESSAGE in src/lib/migration-errors.ts.

alter table sessions add column if not exists workflow text;

alter table sessions drop constraint if exists sessions_workflow_check;
alter table sessions add constraint sessions_workflow_check check (
  workflow is null or workflow in (
    'sound_design',
    'arrangement',
    'listen',
    'refinement',
    'mixing',
    'completion',
    'create',
    'build',
    'perform'
  )
);

create table if not exists track_palette_items (
  id uuid primary key default gen_random_uuid(),
  track_id uuid not null references tracks(id) on delete cascade,
  category text not null,
  name text not null,
  required boolean not null default true,
  status text not null default 'missing',
  source text not null default '',
  section_id uuid references track_sections(id) on delete set null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  constraint track_palette_items_category_check check (char_length(category) between 1 and 40),
  constraint track_palette_items_name_check check (char_length(name) between 1 and 60),
  constraint track_palette_items_source_check check (char_length(source) <= 200),
  constraint track_palette_items_status_check check (status in ('missing', 'ready'))
);

create index if not exists track_palette_items_track_idx
  on track_palette_items (track_id, sort_order, created_at);

alter table tracks add column if not exists reference_name text;

create table if not exists track_reference_sections (
  id uuid primary key default gen_random_uuid(),
  track_id uuid not null references tracks(id) on delete cascade,
  name text not null,
  bars integer,
  energy smallint,
  notes text not null default '',
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  constraint track_reference_sections_name_check check (char_length(name) between 1 and 60),
  constraint track_reference_sections_bars_check check (bars is null or (bars > 0 and bars <= 999)),
  constraint track_reference_sections_energy_check check (energy is null or energy between 1 and 5)
);

create index if not exists track_reference_sections_track_idx
  on track_reference_sections (track_id, sort_order, created_at);

alter table actions add column if not exists section_id uuid
  references track_sections(id) on delete set null;

create index if not exists actions_section_idx on actions (section_id)
  where section_id is not null;

-- Server-side access only (service role), like every table since 0016.
alter table track_palette_items      enable row level security;
alter table track_reference_sections enable row level security;
