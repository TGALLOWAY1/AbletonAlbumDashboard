"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { getServerSupabase } from "@/lib/supabase/server";
import { logSupabaseError } from "@/lib/supabase/log-error";
import { OWNER_ID } from "@/lib/owner";
import {
  isCheckViolation,
  isMissingColumn,
  isMissingTable,
  MIGRATION_0042_MISSING_MESSAGE,
} from "@/lib/migration-errors";
import { revalidateTrackSurfaces } from "@/lib/revalidate-track";
import { LISTEN_DEDUPE_MINUTES } from "@/lib/listening";
import {
  captureObservationSchema,
  convertObservationsSchema,
  observationFromRow,
  OBSERVATION_STATUSES,
  quickTagsSchema,
  sharedSectionId,
  stageForObservations,
  TASK_PRIORITIES,
  updateObservationSchema,
  type QuickTag,
} from "@/lib/observations";

/**
 * Writes for Listen & Identify (migration 0042): capturing what was heard,
 * deciding what to do about it, and recording that the song was listened to.
 *
 * Same contract as `actions/completion.ts`: every action returns `{ error }`
 * instead of throwing, so the message — most of all "run 0042" — survives
 * the trip to the client.
 */
export type ListeningResult = { error: string | null };

const OK: ListeningResult = { error: null };
const NOT_FOUND = "Track not found, or the update was blocked.";

function fail(context: string, error: unknown, fallback: string): ListeningResult {
  if (isMissingColumn(error) || isMissingTable(error) || isCheckViolation(error, "actions_priority_check")) {
    return { error: MIGRATION_0042_MISSING_MESSAGE };
  }
  logSupabaseError(context, error);
  return { error: fallback };
}

function firstIssue(error: z.ZodError): string {
  return error.issues[0]?.message ?? "That value is not valid.";
}

/** Observations and listens reach their owner through the track. */
async function ownsTrack(trackId: string): Promise<boolean> {
  const { data, error } = await getServerSupabase()
    .from("tracks")
    .select("id")
    .eq("owner_id", OWNER_ID)
    .eq("id", trackId)
    .maybeSingle();
  if (error) throw error;
  return data != null;
}

/** The listen and refine pages sit under the track's path but are their own routes. */
function revalidate(trackId: string) {
  revalidateTrackSurfaces(trackId);
  revalidatePath(`/tracks/${trackId}/listen`);
  revalidatePath(`/tracks/${trackId}/refine`);
}

// ---------------------------------------------------------------- listens ----

/**
 * Insert a listen unless one was recorded for this track in the last
 * `LISTEN_DEDUPE_MINUTES`. Returns whether a row was written. Throws on a
 * failed read or write; the callers decide whether that matters.
 */
async function insertListen(trackId: string, versionId: string | null): Promise<boolean> {
  const supabase = getServerSupabase();
  const since = new Date(Date.now() - LISTEN_DEDUPE_MINUTES * 60_000).toISOString();
  const recent = await supabase
    .from("track_listens")
    .select("id")
    .eq("track_id", trackId)
    .gte("listened_at", since)
    .limit(1);
  if (recent.error) throw recent.error;
  if ((recent.data ?? []).length > 0) return false;

  const { error } = await supabase
    .from("track_listens")
    .insert({ track_id: trackId, version_id: versionId });
  if (error) throw error;
  return true;
}

const listenSchema = z.object({
  trackId: z.string().uuid(),
  versionId: z.string().uuid().nullable(),
});

/**
 * Record that the song was listened to. Called by the player once playback
 * has run long enough to count, and by "Mark as heard" for a listen that
 * happened somewhere else — in the car, on a phone.
 */
export async function recordListen(
  trackId: string,
  versionId: string | null,
): Promise<ListeningResult> {
  const parsed = listenSchema.safeParse({ trackId, versionId });
  if (!parsed.success) return { error: "Invalid track." };

  try {
    if (!(await ownsTrack(parsed.data.trackId))) return { error: NOT_FOUND };
    const written = await insertListen(parsed.data.trackId, parsed.data.versionId);
    if (written) revalidate(parsed.data.trackId);
  } catch (e) {
    return fail("[recordListen]", e, "Could not record the listen. Please try again.");
  }
  return OK;
}

// ---------------------------------------------------------------- capture ----

export type CaptureResult = ListeningResult & { id: string | null };

/**
 * Capture one observation at a moment in a bounce.
 *
 * The version's label and the section's name are read here and stored on the
 * row beside their ids: both can later be deleted or renamed, and the
 * observation has to stay readable when they are. A section the client sent
 * that is not this track's is dropped rather than refused — the capture is
 * the part that must not fail while the song is playing.
 *
 * Capturing also counts as having listened; that write is best-effort and
 * never fails the capture.
 */
export async function captureObservation(input: {
  trackId: string;
  versionId: string | null;
  timeSeconds: number | null;
  sectionId: string | null;
  category: string;
  label: string;
  note?: string;
}): Promise<CaptureResult> {
  const parsed = captureObservationSchema.safeParse(input);
  if (!parsed.success) return { error: firstIssue(parsed.error), id: null };
  const { trackId, versionId, timeSeconds, sectionId, category, label, note } = parsed.data;
  const supabase = getServerSupabase();

  let id: string | null = null;
  try {
    if (!(await ownsTrack(trackId))) return { error: NOT_FOUND, id: null };

    const [version, section] = await Promise.all([
      versionId
        ? supabase
            .from("track_versions")
            .select("id, label")
            .eq("track_id", trackId)
            .eq("id", versionId)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      sectionId
        ? supabase
            .from("track_sections")
            .select("id, name")
            .eq("track_id", trackId)
            .eq("id", sectionId)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);
    if (version.error) throw version.error;
    // Sections arrived in 0040; without them an observation simply has none.
    if (section.error && !isMissingTable(section.error)) throw section.error;

    const { data, error } = await supabase
      .from("track_observations")
      .insert({
        track_id: trackId,
        version_id: version.data?.id ?? null,
        version_label: version.data?.label ?? "",
        time_seconds: timeSeconds == null ? null : Math.round(timeSeconds * 100) / 100,
        section_id: section.data?.id ?? null,
        section_name: section.data?.name ?? "",
        category,
        label,
        note,
      })
      .select("id")
      .single();
    if (error) throw error;
    id = data.id;
  } catch (e) {
    return { ...fail("[captureObservation]", e, "Could not save that observation. Please try again."), id: null };
  }

  try {
    await insertListen(trackId, versionId);
  } catch (e) {
    logSupabaseError("[captureObservation] listen", e);
  }

  revalidate(trackId);
  return { error: null, id };
}

// ----------------------------------------------------------------- update ----

/**
 * Change an observation's note, section or status. Only the keys the caller
 * passed are written. A new section re-reads its name for the snapshot.
 */
export async function updateObservation(input: {
  trackId: string;
  observationId: string;
  note?: string;
  sectionId?: string | null;
  status?: string;
}): Promise<ListeningResult> {
  const parsed = updateObservationSchema.safeParse(input);
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const { trackId, observationId, note, sectionId, status } = parsed.data;
  const supabase = getServerSupabase();

  const patch: {
    note?: string;
    section_id?: string | null;
    section_name?: string;
    status?: string;
    status_changed_at?: string;
  } = {};
  if (note !== undefined) patch.note = note;
  if (status !== undefined) {
    patch.status = status;
    patch.status_changed_at = new Date().toISOString();
  }

  try {
    if (!(await ownsTrack(trackId))) return { error: NOT_FOUND };
    if (sectionId !== undefined) {
      if (sectionId === null) {
        patch.section_id = null;
        patch.section_name = "";
      } else {
        const section = await supabase
          .from("track_sections")
          .select("id, name")
          .eq("track_id", trackId)
          .eq("id", sectionId)
          .maybeSingle();
        if (section.error) throw section.error;
        if (!section.data) return { error: "That section no longer exists." };
        patch.section_id = section.data.id;
        patch.section_name = section.data.name;
      }
    }
    if (Object.keys(patch).length === 0) return OK;

    const { data, error } = await supabase
      .from("track_observations")
      .update(patch)
      .eq("track_id", trackId)
      .eq("id", observationId)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!data) return { error: "That observation no longer exists." };
  } catch (e) {
    return fail("[updateObservation]", e, "Could not save that change. Please try again.");
  }

  revalidate(trackId);
  return OK;
}

const statusSchema = z.object({
  trackId: z.string().uuid(),
  observationIds: z.array(z.string().uuid()).min(1).max(100),
  status: z.enum(OBSERVATION_STATUSES),
});

/**
 * Decide about several observations at once: keep, defer, dismiss, mark
 * done, or reopen. Reopening is what makes the other four safe to press.
 */
export async function setObservationsStatus(input: {
  trackId: string;
  observationIds: string[];
  status: string;
}): Promise<ListeningResult> {
  const parsed = statusSchema.safeParse(input);
  if (!parsed.success) return { error: "Pick at least one observation." };
  const { trackId, observationIds, status } = parsed.data;

  try {
    if (!(await ownsTrack(trackId))) return { error: NOT_FOUND };
    const { error } = await getServerSupabase()
      .from("track_observations")
      .update({ status, status_changed_at: new Date().toISOString() })
      .eq("track_id", trackId)
      .in("id", observationIds);
    if (error) throw error;
  } catch (e) {
    return fail("[setObservationsStatus]", e, "Could not save that change. Please try again.");
  }

  revalidate(trackId);
  return OK;
}

const idPair = z.object({ trackId: z.string().uuid(), id: z.string().uuid() });

export async function deleteObservation(
  trackId: string,
  observationId: string,
): Promise<ListeningResult> {
  const parsed = idPair.safeParse({ trackId, id: observationId });
  if (!parsed.success) return { error: "Invalid observation." };

  try {
    if (!(await ownsTrack(parsed.data.trackId))) return { error: NOT_FOUND };
    const { error } = await getServerSupabase()
      .from("track_observations")
      .delete()
      .eq("track_id", parsed.data.trackId)
      .eq("id", parsed.data.id);
    if (error) throw error;
  } catch (e) {
    return fail("[deleteObservation]", e, "Could not delete that observation. Please try again.");
  }

  revalidate(parsed.data.trackId);
  return OK;
}

// ------------------------------------------------------ observations → task ----

export type ConvertResult = ListeningResult & { taskId: string | null };

/**
 * Fold one or several observations into a single task.
 *
 * The task is new, lands at the bottom of the list like any other, and is
 * filed under the stage its observations agree on. The observations are not
 * consumed: each keeps its timestamp, its section and its bounce and gains a
 * link to the task, so the task can always be traced back to the moments
 * that prompted it. Only pending observations are taken — one already part
 * of another task is left where it is.
 *
 * Linking is the second write. If it fails the task is removed again, so a
 * failure never leaves a task with no sources beside observations that still
 * look undecided.
 */
export async function convertObservations(input: {
  trackId: string;
  observationIds: string[];
  description: string;
  priority: string | null;
  estimatedMinutes: number | null;
}): Promise<ConvertResult> {
  const parsed = convertObservationsSchema.safeParse(input);
  if (!parsed.success) return { error: firstIssue(parsed.error), taskId: null };
  const { trackId, observationIds, description, priority, estimatedMinutes } = parsed.data;
  const supabase = getServerSupabase();

  try {
    if (!(await ownsTrack(trackId))) return { error: NOT_FOUND, taskId: null };

    const rows = await supabase
      .from("track_observations")
      .select("*")
      .eq("track_id", trackId)
      .in("id", observationIds)
      .is("action_id", null);
    if (rows.error) throw rows.error;
    const sources = (rows.data ?? []).map(observationFromRow);
    if (sources.length === 0) {
      return { error: "Those observations are already part of a task.", taskId: null };
    }

    const task = await supabase
      .from("actions")
      .insert({
        track_id: trackId,
        owner_id: OWNER_ID,
        description,
        category: stageForObservations(sources),
        section_id: sharedSectionId(sources),
        priority,
        estimated_minutes: estimatedMinutes,
      })
      .select("id")
      .single();
    if (task.error) throw task.error;

    const link = await supabase
      .from("track_observations")
      .update({ action_id: task.data.id, status: "open" })
      .eq("track_id", trackId)
      .in(
        "id",
        sources.map((o) => o.id),
      );
    if (link.error) {
      await supabase.from("actions").delete().eq("id", task.data.id);
      throw link.error;
    }

    revalidate(trackId);
    return { error: null, taskId: task.data.id };
  } catch (e) {
    return { ...fail("[convertObservations]", e, "Could not make that task. Please try again."), taskId: null };
  }
}

const prioritySchema = z.object({
  trackId: z.string().uuid(),
  taskId: z.string().uuid(),
  priority: z.enum(TASK_PRIORITIES).nullable(),
});

/** Mark a task required or optional — or take the mark off again. */
export async function setTaskPriority(input: {
  trackId: string;
  taskId: string;
  priority: string | null;
}): Promise<ListeningResult> {
  const parsed = prioritySchema.safeParse(input);
  if (!parsed.success) return { error: "Pick required or optional." };
  const { trackId, taskId, priority } = parsed.data;

  try {
    const { data, error } = await getServerSupabase()
      .from("actions")
      .update({ priority })
      .eq("owner_id", OWNER_ID)
      .eq("track_id", trackId)
      .eq("id", taskId)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!data) return { error: "That task no longer exists." };
  } catch (e) {
    return fail("[setTaskPriority]", e, "Could not save the priority. Please try again.");
  }

  revalidate(trackId);
  return OK;
}

// ------------------------------------------------------------- quick tags ----

/**
 * Replace the user's capture row. Delete-then-insert rather than an upsert:
 * the row is at most eight buttons and is always saved whole.
 */
export async function saveQuickTags(tags: QuickTag[]): Promise<ListeningResult> {
  const parsed = quickTagsSchema.safeParse(tags);
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const seen = new Set<string>();
  const unique = parsed.data.filter((tag) => {
    const key = tag.label.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const supabase = getServerSupabase();

  try {
    const cleared = await supabase.from("quick_capture_tags").delete().eq("owner_id", OWNER_ID);
    if (cleared.error) throw cleared.error;
    const { error } = await supabase.from("quick_capture_tags").insert(
      unique.map((tag, index) => ({
        owner_id: OWNER_ID,
        category: tag.category,
        label: tag.label,
        sort_order: index,
      })),
    );
    if (error) throw error;
  } catch (e) {
    return fail("[saveQuickTags]", e, "Could not save the capture buttons. Please try again.");
  }

  revalidatePath("/tracks", "layout");
  return OK;
}

/** Back to the built-in six: no rows means the defaults. */
export async function resetQuickTags(): Promise<ListeningResult> {
  try {
    const { error } = await getServerSupabase()
      .from("quick_capture_tags")
      .delete()
      .eq("owner_id", OWNER_ID);
    if (error) throw error;
  } catch (e) {
    return fail("[resetQuickTags]", e, "Could not reset the capture buttons. Please try again.");
  }

  revalidatePath("/tracks", "layout");
  return OK;
}
