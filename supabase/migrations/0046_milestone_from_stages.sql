-- Stop depending on track_stages: the five percentage bars a track used to be
-- measured by (idea, sound design, arrangement, mixing, mastering).
--
-- Migration 0040 replaced them with one pointer per track, tracks.milestone,
-- and since then nothing has drawn or edited the bars. The rows were kept for
-- one reason: a track whose milestone had never been chosen read its old bars
-- to suggest one ("the first stage not at 100%"). That suggestion is the only
-- thing the table still meant, so this file stores it in tracks.milestone
-- once, for every track that has none. After it, no track needs the table.
--
-- Nothing is dropped here, on purpose. The build that was live before this
-- file reads track_stages for every track list, so removing the table in the
-- same step would take that build down for as long as the two were out of
-- order. This is the first half of the usual two-step removal: stop needing
-- the thing, ship, and only then delete it. The table is left exactly as it
-- is (and still exported from Settings → Your data); a later migration drops
-- it once the build that ships with this file is the one that is deployed.
--
-- Safe in either order with the deploy:
--   * old build, new database — tracks now have a milestone, which that build
--     already prefers to the bars; a new track gets no bar rows, which it
--     reads as "no stages" and, with the default below, as Ideation.
--   * new build, old database — a track with no milestone still reads its
--     bars (one extra query, only for those tracks) until this file runs.

-- 1. Keep the suggestion. Same rule as the code it replaces
--    (`milestoneFromLegacyStages` in src/lib/milestones.ts): walk the five
--    stages in order and stop at the first that is missing or not finished; a
--    track with all five finished is at Finish. The old model had no bar for
--    Refinement, so nothing lands there — a song that needs refining says so
--    when its owner moves it.
update tracks t
   set milestone = coalesce(
         (
           select m.milestone
             from (values
                    (1, 'idea',         'ideation'),
                    (2, 'sound_design', 'sound_design'),
                    (3, 'arrangement',  'arrangement'),
                    (4, 'mixing',       'mixing'),
                    (5, 'mastering',    'finish')
                  ) as m(pos, stage_key, milestone)
             left join track_stages s
               on s.track_id = t.id
              and s.stage_key = m.stage_key
            where not coalesce(s.complete or coalesce(s.percent, 0) >= 100, false)
            order by m.pos
            limit 1
         ),
         'finish'
       )
 where t.milestone is null;

-- 2. A new track starts at Ideation, which is what a fresh set of bars
--    suggested. The column stays nullable: the app reads null as Ideation,
--    and nothing here forbids clearing it.
alter table tracks alter column milestone set default 'ideation';

-- 3. Stop seeding five rows for every new track. The rows already there stay.
drop trigger if exists tracks_seed_stages on tracks;
drop function if exists seed_track_stages();
