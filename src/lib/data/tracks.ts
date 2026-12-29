import { getServerSupabase } from "@/lib/supabase/server";
import { OWNER_ID } from "@/lib/owner";
import { isMissingColumn, isMissingTable } from "@/lib/migration-errors";
import type { SunoExperimentStatus } from "@/lib/suno";
import { countStepNotes } from "@/lib/step-notes";
import { sectionFromRow, type TrackSection } from "@/lib/arrangement";
import { paletteItemFromRow, type PaletteItem } from "@/lib/palette";
import type { EstimatePoint } from "@/lib/estimates";
import { exportChecklist } from "@/lib/export-checks";
import {
  exportTickRowsOrMissing,
  getExportCheckListCached,
  type ExportTickRow,
} from "@/lib/data/export-checks";
import {
  comparePinPosition,
  finishingStepsFromRows,
  trackVariationFromRow,
  type ActionRow,
  type FinishingStepRow,
  type TrackRow,
  type TrackStatus,
  type TrackSunoSummary,
  type TrackVariation,
  type TrackWithDetails,
} from "@/lib/types";
import {
  milestoneFromLegacyStages,
  toMilestoneKey,
  trackMilestone,
  type LegacyStage,
  type MilestoneKey,
} from "@/lib/milestones";

type TrackAlbum = { id: string; title: string | null; genre: string | null };

/**
 * Album membership for a set of tracks.
 *
 * Membership is essential — it decides how `/tracks` groups, and whether a
 * track reads as "on a record" at all — while `genre` (migration 0021) is
 * decoration. So a project that has not applied 0021 yet must still get its
 * albums: selecting the column outright made PostgREST fail the whole query
 * with `42703 undefined_column`, which silently filed every track under
 * Backlog. On any error we retry for just the columns that have always
 * existed and treat the genre as unset.
 */
export async function fetchTrackAlbums(
  supabase: ReturnType<typeof getServerSupabase>,
  albumIds: string[],
): Promise<TrackAlbum[]> {
  if (albumIds.length === 0) return [];

  const withGenre = await supabase
    .from("albums")
    .select("id, title, genre")
    .in("id", albumIds);
  if (!withGenre.error) return withGenre.data ?? [];

  const base = await supabase
    .from("albums")
    .select("id, title")
    .in("id", albumIds);
  if (base.error) {
    // Both attempts failed — the albums table itself is missing or
    // unreadable. Membership is lost either way, but say so rather than
    // letting the page quietly claim every track is unassigned.
    console.warn(
      "[tracks] could not load albums for track membership:",
      base.error.message,
    );
    return [];
  }
  console.warn(
    "[tracks] albums.genre is missing — apply supabase/migrations/" +
      "0021_album_genre_track_suno.sql to enable album genres.",
  );
  return (base.data ?? []).map((a) => ({ ...a, genre: null }));
}

/**
 * Open tasks for a set of tracks, in display order: hand-set `sort_order`
 * (migration 0025) with NULLs last, then `created_at`. The one definition of
 * that order, shared by `attachDetails` and `getOpenActionsForTrack`, so the
 * dashboard's `nextTask` and the detail page's list cannot disagree.
 *
 * Ordering by a column PostgREST does not know fails the whole query with
 * `42703 undefined_column`, which took down every track detail page when a
 * deploy landed before 0025 was applied. Same posture as `fetchTrackAlbums`
 * above: the hand-set order is refinement, the tasks are essential — retry in
 * creation order and say what to run.
 */
async function selectOpenActions(
  supabase: ReturnType<typeof getServerSupabase>,
  trackIds: string[],
) {
  // `*` rather than a column list on purpose: the row this returns is the
  // `ActionRow` every task surface renders, which now includes the optional
  // `estimated_minutes` and `category` (both there since migration 0001) that
  // the list draws as chips and `attachDetails` sums below.
  const openActions = () =>
    supabase
      .from("actions")
      .select("*")
      .in("track_id", trackIds)
      .is("completed_at", null);

  const ordered = await openActions()
    .order("sort_order", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: true });
  if (!isMissingColumn(ordered.error)) return ordered;

  console.warn(
    "[tracks] actions.sort_order is missing — apply supabase/migrations/" +
      "0025_action_sort_order.sql to enable hand-set task ordering.",
  );
  return openActions().order("created_at", { ascending: true });
}

let warnedMissingFoundation = false;
let warnedMissingWorkflows = false;

/**
 * Migration 0041's palette, read the same way `rowsOrMissing` reads 0040's
 * tables: no table is an empty palette (named once), anything else is thrown.
 */
function paletteRowsOrMissing<T>(res: { data: T[] | null; error: unknown }): T[] {
  if (!res.error) return res.data ?? [];
  if (isMissingTable(res.error)) {
    if (!warnedMissingWorkflows) {
      warnedMissingWorkflows = true;
      console.warn(
        "[tracks] track_palette_items is missing — apply supabase/migrations/" +
          "0041_production_workflows.sql to enable the sound palette, " +
          "reference structures and section tasks.",
      );
    }
    return [];
  }
  throw res.error;
}

/**
 * A read of one of migration 0040's tables. A database without the migration
 * has no estimates and no sections — which is exactly what an empty list
 * says — so a missing table degrades (and names the file, once). Any other
 * failure is thrown: "Unestimated" over a real estimate would be a wrong
 * answer, not a missing one.
 */
function rowsOrMissing<T>(
  res: { data: T[] | null; error: unknown },
  what: string,
): T[] {
  if (!res.error) return res.data ?? [];
  if (isMissingTable(res.error)) {
    if (!warnedMissingFoundation) {
      warnedMissingFoundation = true;
      console.warn(
        `[tracks] ${what} is missing — apply supabase/migrations/` +
          "0040_completion_foundation.sql to enable hours-remaining " +
          "estimates and arrangement sections.",
      );
    }
    return [];
  }
  throw res.error;
}

/**
 * Milestones for the tracks that have none of their own, read off the retired
 * stage bars — and a query that normally does not run.
 *
 * Migration 0046 stores this suggestion in `tracks.milestone` for every track
 * and gives new tracks a default, so on a current database no track is
 * "unset" and this returns at once. It exists for the window in which this
 * build meets a database that has not run that file: without it those tracks
 * would all read as Ideation, a wrong answer where a right one is still
 * stored. Only the unset tracks are asked about.
 *
 * A missing table is not an error here — the bars are being removed, and
 * with nothing to suggest from a track is simply at the start. Any other
 * failure is thrown, for the reason given in `attachDetails`.
 */
async function suggestLegacyMilestones(
  supabase: ReturnType<typeof getServerSupabase>,
  tracks: TrackRow[],
): Promise<Map<string, MilestoneKey>> {
  const suggested = new Map<string, MilestoneKey>();
  const unset = tracks
    .filter((t) => toMilestoneKey(t.milestone) == null)
    .map((t) => t.id);
  if (unset.length === 0) return suggested;

  const { data, error } = await supabase
    .from("track_stages")
    .select("track_id, stage_key, complete, percent")
    .in("track_id", unset);
  if (error) {
    if (isMissingTable(error)) return suggested;
    throw error;
  }

  const byTrack = new Map<string, LegacyStage[]>();
  (data ?? []).forEach((row) => {
    const list = byTrack.get(row.track_id) ?? [];
    list.push(row);
    byTrack.set(row.track_id, list);
  });
  for (const id of unset) {
    suggested.set(id, milestoneFromLegacyStages(byTrack.get(id) ?? []));
  }
  return suggested;
}

async function attachDetails(tracks: TrackRow[]): Promise<TrackWithDetails[]> {
  if (tracks.length === 0) return [];
  const supabase = getServerSupabase();
  const ids = tracks.map((t) => t.id);
  const albumIds = [
    ...new Set(
      tracks
        .map((t) => t.album_id)
        .filter((id): id is string => id != null),
    ),
  ];

  const [
    legacyMilestones,
    openActionsRes,
    completedActionsRes,
    albumsRes,
    sunoRes,
    finishingRes,
    variationsRes,
    stepNotesRes,
    estimatesRes,
    sectionsRes,
    paletteRes,
    exportList,
    exportTicksRes,
  ] =
    await Promise.all([
      suggestLegacyMilestones(supabase, tracks),
      // One query serves the open-task count, the remaining-time estimate and
      // `nextTask`. The first row per track is the top of the list the detail
      // page renders (`getOpenActionsForTrack` uses the same helper).
      selectOpenActions(supabase, ids),
      supabase
        .from("actions")
        .select("track_id")
        .in("track_id", ids)
        .not("completed_at", "is", null),
      fetchTrackAlbums(supabase, albumIds),
      // At most one non-terminal Suno experiment per track (partial unique
      // index); embedded candidate decisions give the unreviewed count.
      supabase
        .from("suno_experiments")
        .select("id, track_id, status, goal, suno_candidates(decision)")
        .in("track_id", ids)
        .not("status", "in", "(integrated,discarded)"),
      // Migration 0023. A project that has not applied it yet still gets its
      // cards: every step reads as outstanding (see below) rather than the
      // whole track query failing on `42P01 undefined_table`.
      supabase.from("track_finishing_steps").select("*").in("track_id", ids),
      // Migration 0031. Steps embed through the variation FK, so one query
      // carries each variation and its checklist run; same degrade posture as
      // finishing steps — no table means no variations, not a dead page.
      supabase
        .from("track_variations")
        .select("*, track_variation_steps(*)")
        .in("track_id", ids)
        .order("created_at", { ascending: true }),
      // Migration 0034. Only the keys — the checklist prints a count per
      // step, the notes themselves load on their own page. Same degrade
      // posture: no table means no counts, not a dead page.
      supabase
        .from("track_step_notes")
        .select("track_id, variation_id, step_key")
        .in("track_id", ids),
      // Migration 0040. The whole log, oldest first: the newest row per
      // track is the current estimate and the rest is its trend.
      supabase
        .from("track_estimates")
        .select("track_id, hours, session_id, created_at")
        .in("track_id", ids)
        .order("created_at", { ascending: true }),
      supabase
        .from("track_sections")
        .select("*")
        .in("track_id", ids)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true }),
      // Migration 0041. The sound palette: what the song needs and whether
      // each element exists yet.
      supabase
        .from("track_palette_items")
        .select("*")
        .in("track_id", ids)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true }),
      // Migration 0044. The export checklist is one list for every song, so
      // it is read once (and once per request, across fetchers), then each
      // song's ticks are laid over it.
      getExportCheckListCached(),
      supabase
        .from("track_export_checks")
        .select("track_id, check_key, checked_at")
        .in("track_id", ids),
    ]);

  // Tasks are what a track's next step and open count are made of, and the
  // table has existed since 0001 — so unlike the reads below there is no
  // "migration not applied" case to degrade for. A failure used to fall
  // through `?? []` and draw every track with no open tasks, which is a wrong
  // answer rather than a missing one. Thrown, it reaches the page's error
  // boundary, or the one dashboard widget's. (`selectOpenActions` has already
  // retried without `sort_order` for a database that predates 0025, so an
  // error here is a real one.)
  for (const res of [openActionsRes, completedActionsRes]) {
    if (res.error) throw res.error;
  }

  const nextTaskByTrack = new Map<string, ActionRow>();
  const openCountByTrack = new Map<string, number>();
  const estMinutesByTrack = new Map<string, number>();
  // `actions.track_id` is nullable since migration 0028 (studio tasks own no
  // track), but both queries above filter `.in("track_id", ids)`, so a null
  // here is impossible. The guard is for the type system, not for the data.
  (openActionsRes.data ?? []).forEach((a) => {
    const trackId = a.track_id;
    if (!trackId) return;
    // Rows arrive in list order, so the first one seen per track is the top of
    // that track's list — i.e. its next action.
    if (!nextTaskByTrack.has(trackId)) nextTaskByTrack.set(trackId, a);
    openCountByTrack.set(trackId, (openCountByTrack.get(trackId) ?? 0) + 1);
    // Remaining time, so open tasks only — which this query already is. The
    // same rule as `sumOpenEstimates` in src/lib/task-details.ts, which is what
    // the task list prints above itself: a completed task's estimate is
    // history, not work left, and the two figures must agree.
    if (a.estimated_minutes != null && a.estimated_minutes > 0) {
      estMinutesByTrack.set(
        trackId,
        (estMinutesByTrack.get(trackId) ?? 0) + a.estimated_minutes,
      );
    }
  });
  const completedCountByTrack = new Map<string, number>();
  (completedActionsRes.data ?? []).forEach((a) => {
    const trackId = a.track_id;
    if (!trackId) return;
    completedCountByTrack.set(
      trackId,
      (completedCountByTrack.get(trackId) ?? 0) + 1,
    );
  });
  const albumById = new Map<string, TrackAlbum>();
  albumsRes.forEach((a) => albumById.set(a.id, a));
  const finishingByTrack = new Map<string, FinishingStepRow[]>();
  if (finishingRes.error) {
    console.warn(
      "[tracks] could not load finishing steps — apply supabase/migrations/" +
        "0023_track_finishing_steps.sql to enable the finishing checklist: " +
        finishingRes.error.message,
    );
  }
  (finishingRes.data ?? []).forEach((row) => {
    const list = finishingByTrack.get(row.track_id) ?? [];
    list.push(row);
    finishingByTrack.set(row.track_id, list);
  });
  if (stepNotesRes.error) {
    // A count is a badge on a row, not the notes themselves (the notes page
    // fails loudly through `getStepNotes`), so neither failure takes down
    // every track surface — but only a missing table is the migration's
    // fault, and only that gets the "apply 0034" hint.
    if (isMissingTable(stepNotesRes.error)) {
      console.warn(
        "[tracks] could not load step notes — apply supabase/migrations/" +
          "0034_track_step_notes.sql to enable finishing-step notes: " +
          stepNotesRes.error.message,
      );
    } else {
      console.error(
        "[tracks] step-note counts unavailable; every step reads as having " +
          "no notes until this clears:",
        stepNotesRes.error.message,
      );
    }
  }
  const noteCounts = countStepNotes(stepNotesRes.data ?? []);
  const variationsByTrack = new Map<string, TrackVariation[]>();
  if (variationsRes.error) {
    console.warn(
      "[tracks] could not load variations — apply supabase/migrations/" +
        "0031_track_variations.sql to enable per-variation checklists: " +
        variationsRes.error.message,
    );
  }
  (variationsRes.data ?? []).forEach((v) => {
    const list = variationsByTrack.get(v.track_id) ?? [];
    list.push(
      trackVariationFromRow(
        v,
        v.track_variation_steps,
        noteCounts.byVariation.get(v.id),
      ),
    );
    variationsByTrack.set(v.track_id, list);
  });
  const estimatesByTrack = new Map<string, EstimatePoint[]>();
  rowsOrMissing(estimatesRes, "track_estimates").forEach((row) => {
    const list = estimatesByTrack.get(row.track_id) ?? [];
    // `numeric` arrives as a number or a string depending on the driver.
    list.push({
      hours: Number(row.hours),
      at: row.created_at,
      sessionId: row.session_id,
    });
    estimatesByTrack.set(row.track_id, list);
  });
  const sectionsByTrack = new Map<string, TrackSection[]>();
  rowsOrMissing(sectionsRes, "track_sections").forEach((row) => {
    const list = sectionsByTrack.get(row.track_id) ?? [];
    list.push(sectionFromRow(row));
    sectionsByTrack.set(row.track_id, list);
  });
  const paletteByTrack = new Map<string, PaletteItem[]>();
  paletteRowsOrMissing(paletteRes).forEach((row) => {
    const list = paletteByTrack.get(row.track_id) ?? [];
    list.push(paletteItemFromRow(row));
    paletteByTrack.set(row.track_id, list);
  });
  const exportTicksByTrack = new Map<string, ExportTickRow[]>();
  exportTickRowsOrMissing(exportTicksRes).forEach((row) => {
    const list = exportTicksByTrack.get(row.track_id) ?? [];
    list.push(row);
    exportTicksByTrack.set(row.track_id, list);
  });
  const sunoByTrack = new Map<string, TrackSunoSummary>();
  (sunoRes.data ?? []).forEach((e) => {
    sunoByTrack.set(e.track_id, {
      id: e.id,
      status: e.status as SunoExperimentStatus,
      goal: e.goal,
      unreviewedCount: (e.suno_candidates ?? []).filter(
        (c) => c.decision === "unreviewed",
      ).length,
    });
  });

  return tracks.map((t) => {
    const estimates = estimatesByTrack.get(t.id) ?? [];
    return {
    ...t,
    hoursRemaining: estimates.length > 0 ? estimates[estimates.length - 1].hours : null,
    estimates,
    sections: sectionsByTrack.get(t.id) ?? [],
    palette: paletteByTrack.get(t.id) ?? [],
    // Always one of the six. `milestone` on the row is what the user chose;
    // without one, a database that predates 0046 may still say something.
    milestone: legacyMilestones.get(t.id) ?? trackMilestone(t),
    finishingSteps: finishingStepsFromRows(
      finishingByTrack.get(t.id) ?? [],
      noteCounts.byTrack.get(t.id),
    ),
    variations: variationsByTrack.get(t.id) ?? [],
    nextTask: nextTaskByTrack.get(t.id) ?? null,
    openTaskCount: openCountByTrack.get(t.id) ?? 0,
    completedTaskCount: completedCountByTrack.get(t.id) ?? 0,
    estMinutesRemaining: estMinutesByTrack.get(t.id) ?? 0,
    album: (t.album_id && albumById.get(t.album_id)) || null,
    sunoExperiment: sunoByTrack.get(t.id) ?? null,
    exportChecks: exportChecklist(exportList, exportTicksByTrack.get(t.id) ?? []),
    };
  });
}

export async function getTracksByStatus(
  status: TrackStatus,
): Promise<TrackWithDetails[]> {
  const supabase = getServerSupabase();
  const { data, error } = await supabase
    .from("tracks")
    .select("*")
    .eq("owner_id", OWNER_ID)
    .eq("status", status)
    .order("last_worked_at", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false });
  if (error) throw error;
  return attachDetails(data ?? []);
}

/**
 * The shortlist: pinned tracks in priority order.
 *
 * This is what the dashboard shows. Deliberately not filtered by status or by
 * album — a pin is the whole answer to "is this on my list right now", and
 * scoping it again by either would resurrect the coupling migration 0027 set
 * out to remove.
 *
 * Ordering by `pin_order` fails the whole query with `42703 undefined_column`
 * on a database that has not applied 0027, which would take the dashboard
 * down rather than degrade it. Same posture as `selectOpenActions` above:
 * retry without the order and sort in memory, where `comparePinPosition`
 * gives the same answer. A database missing the columns entirely returns no
 * pinned rows, and the dashboard says the shortlist is empty — which, without
 * the migration, it is.
 */
/**
 * Whether the library holds any track at all, in any status. The dashboard
 * asks before drawing its widgets: with none, it shows one "add your first
 * song" card instead. Throws on a failed read — the caller decides what an
 * unknown answer means.
 */
export async function hasAnyTrack(): Promise<boolean> {
  const { data, error } = await getServerSupabase()
    .from("tracks")
    .select("id")
    .eq("owner_id", OWNER_ID)
    .limit(1);
  if (error) throw error;
  return (data?.length ?? 0) > 0;
}

/**
 * The id of the top of the shortlist, or null with nothing pinned — the
 * order `getPinnedTracks` uses, without loading five tracks' details to
 * learn one id. Null on a database without the pin columns (0027), like the
 * shortlist itself.
 */
export async function getTopPinnedTrackId(): Promise<string | null> {
  const supabase = getServerSupabase();
  const pinned = () =>
    supabase.from("tracks").select("id").eq("owner_id", OWNER_ID).not("pinned_at", "is", null);

  const ordered = await pinned()
    .order("pin_order", { ascending: true, nullsFirst: false })
    .order("pinned_at", { ascending: true })
    .limit(1);
  if (ordered.error) {
    if (isMissingColumn(ordered.error)) return null;
    throw ordered.error;
  }
  return ordered.data?.[0]?.id ?? null;
}

export async function getPinnedTracks(): Promise<TrackWithDetails[]> {
  const supabase = getServerSupabase();
  const pinned = () =>
    supabase
      .from("tracks")
      .select("*")
      .eq("owner_id", OWNER_ID)
      .not("pinned_at", "is", null);

  const ordered = await pinned()
    .order("pin_order", { ascending: true, nullsFirst: false })
    .order("pinned_at", { ascending: true });
  const res = isMissingColumn(ordered.error) ? await pinned() : ordered;

  if (res.error) {
    if (isMissingColumn(res.error)) {
      console.warn(
        "[tracks] tracks.pinned_at is missing — apply supabase/migrations/" +
          "0027_track_pins.sql to enable the pinned shortlist.",
      );
      return [];
    }
    throw res.error;
  }

  const rows = [...(res.data ?? [])].sort(comparePinPosition);
  return attachDetails(rows);
}

/** How many tracks are pinned — the cap check in `setTrackPinned`. */
export async function countPinnedTracks(): Promise<number> {
  const supabase = getServerSupabase();
  const { count, error } = await supabase
    .from("tracks")
    .select("*", { count: "exact", head: true })
    .eq("owner_id", OWNER_ID)
    .not("pinned_at", "is", null);
  if (error) {
    if (isMissingColumn(error)) return 0;
    throw error;
  }
  return count ?? 0;
}

export type TrackOption = {
  id: string;
  name: string;
  status: string;
  pinned: boolean;
  lastWorkedAt: string | null;
  coverImageUrl: string | null;
};

/**
 * Lean rows for the pickers: every non-archived track, name and status only.
 *
 * The manual "log a session" dialog and the dashboard's pin shortlist both
 * need a list of tracks to choose from, and neither draws a track card. Going
 * through `getAllTracks` for that ran the whole `attachDetails` fan-out —
 * stages, both task queries, albums, Suno experiments and finishing steps for
 * every track in the library — to render a name in a dropdown.
 */
export async function listTrackOptions(): Promise<TrackOption[]> {
  const supabase = getServerSupabase();
  const columns = "id, name, status, last_worked_at, cover_image_url, pinned_at";
  const query = () =>
    supabase
      .from("tracks")
      .select(columns)
      .eq("owner_id", OWNER_ID)
      .neq("status", "archived")
      .order("last_worked_at", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false });

  const withPin = await query();
  if (!isMissingColumn(withPin.error)) {
    if (withPin.error) throw withPin.error;
    return (withPin.data ?? []).map((t) => ({
      id: t.id,
      name: t.name,
      status: t.status,
      pinned: t.pinned_at != null,
      lastWorkedAt: t.last_worked_at,
      coverImageUrl: t.cover_image_url,
    }));
  }

  // Pre-0027 database: still list the tracks, just with nothing pinned.
  const base = await supabase
    .from("tracks")
    .select("id, name, status, last_worked_at, cover_image_url")
    .eq("owner_id", OWNER_ID)
    .neq("status", "archived")
    .order("last_worked_at", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false });
  if (base.error) throw base.error;
  return (base.data ?? []).map((t) => ({
    id: t.id,
    name: t.name,
    status: t.status,
    pinned: false,
    lastWorkedAt: t.last_worked_at,
    coverImageUrl: t.cover_image_url,
  }));
}

export async function getTracksByAlbum(
  albumId: string,
): Promise<TrackWithDetails[]> {
  const supabase = getServerSupabase();
  const { data, error } = await supabase
    .from("tracks")
    .select("*")
    .eq("owner_id", OWNER_ID)
    .eq("album_id", albumId)
    .order("last_worked_at", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false });
  if (error) throw error;
  return attachDetails(data ?? []);
}

export type AssignableTrack = {
  id: string;
  name: string;
  albumId: string | null;
  albumTitle: string | null;
};

/** All non-archived owner tracks that are NOT in the given album — lean rows
 * for the assign-tracks dialog (unassigned tracks + tracks in other albums). */
export async function getAssignableTracks(
  albumId: string,
): Promise<AssignableTrack[]> {
  const supabase = getServerSupabase();
  const { data, error } = await supabase
    .from("tracks")
    .select("id, name, album_id")
    .eq("owner_id", OWNER_ID)
    .neq("status", "archived")
    .order("name", { ascending: true });
  if (error) throw error;

  const rows = (data ?? []).filter((t) => t.album_id !== albumId);
  const albumIds = [
    ...new Set(
      rows.map((t) => t.album_id).filter((id): id is string => id != null),
    ),
  ];
  const titleByAlbumId = new Map<string, string | null>();
  if (albumIds.length > 0) {
    const { data: albums, error: albumsError } = await supabase
      .from("albums")
      .select("id, title")
      .in("id", albumIds);
    if (albumsError) throw albumsError;
    (albums ?? []).forEach((a) => titleByAlbumId.set(a.id, a.title));
  }

  return rows.map((t) => ({
    id: t.id,
    name: t.name,
    albumId: t.album_id,
    albumTitle: t.album_id ? (titleByAlbumId.get(t.album_id) ?? null) : null,
  }));
}

export async function getAllTracks(): Promise<TrackWithDetails[]> {
  const supabase = getServerSupabase();
  const { data, error } = await supabase
    .from("tracks")
    .select("*")
    .eq("owner_id", OWNER_ID)
    .order("last_worked_at", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false });
  if (error) throw error;
  return attachDetails(data ?? []);
}

export async function getTrack(id: string): Promise<TrackWithDetails | null> {
  const supabase = getServerSupabase();
  const { data, error } = await supabase
    .from("tracks")
    .select("*")
    .eq("owner_id", OWNER_ID)
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const [withDetails] = await attachDetails([data]);
  return withDetails;
}

export async function getOpenActionsForTrack(
  trackId: string,
): Promise<ActionRow[]> {
  const supabase = getServerSupabase();
  // Hand-set order first (migration 0025), then anything never reordered by
  // age. The first row is the track's next action.
  const { data, error } = await selectOpenActions(supabase, [trackId]);
  if (error) throw error;
  return data ?? [];
}

export async function getCompletedActionsForTrack(
  trackId: string,
): Promise<ActionRow[]> {
  const supabase = getServerSupabase();
  const { data, error } = await supabase
    .from("actions")
    .select("*")
    .eq("track_id", trackId)
    .not("completed_at", "is", null)
    .order("completed_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

