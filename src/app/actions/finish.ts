"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getServerSupabase } from "@/lib/supabase/server";
import { logSupabaseError } from "@/lib/supabase/log-error";
import { OWNER_ID } from "@/lib/owner";
import {
  isMissingColumn,
  isMissingTable,
  MIGRATION_0043_MISSING_MESSAGE,
} from "@/lib/migration-errors";
import { parkIdeaSchema } from "@/lib/completion";
import { toTaskPriority } from "@/lib/observations";
import { revalidateTrackSurfaces } from "@/lib/revalidate-track";
import { taskDetails } from "@/lib/task-details";
import { finishHref } from "@/lib/track-links";

/**
 * Writes for the completion system (migration 0043): completion mode, the
 * parking lot, and marking a song finished.
 *
 * Every action returns `{ error }` rather than throwing, for the reason
 * `setTrackPinned` gives: React replaces the message of anything a server
 * action throws, and each of these has something specific to say — most of
 * all "run 0043", since a deploy can land before the migration does.
 */
export type FinishResult = { error: string | null };

const OK: FinishResult = { error: null };
const NOT_FOUND = "Track not found, or the update was blocked.";

function isMissing0043(error: unknown): boolean {
  return isMissingColumn(error) || isMissingTable(error);
}

function fail(context: string, error: unknown, fallback: string): FinishResult {
  if (isMissing0043(error)) return { error: MIGRATION_0043_MISSING_MESSAGE };
  logSupabaseError(context, error);
  return { error: fallback };
}

function revalidate(trackId: string) {
  revalidateTrackSurfaces(trackId);
  revalidatePath(finishHref(trackId));
  revalidatePath(`/tracks/${trackId}/refine`);
}

// -------------------------------------------------------- completion mode ----

/**
 * Move a song into completion mode, or back to exploring. Always the user's
 * call, in either direction — nothing else sets this. Entering stamps the
 * moment, which is what "added since you started finishing" is counted from;
 * re-entering later starts that count again.
 */
export async function setCompletionMode(trackId: string, on: boolean): Promise<FinishResult> {
  const parsed = z.object({ trackId: z.string().uuid(), on: z.boolean() }).safeParse({ trackId, on });
  if (!parsed.success) return { error: "Invalid track id." };

  try {
    const { data, error } = await getServerSupabase()
      .from("tracks")
      .update({ completion_mode_at: parsed.data.on ? new Date().toISOString() : null })
      .eq("owner_id", OWNER_ID)
      .eq("id", parsed.data.trackId)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!data) return { error: NOT_FOUND };
  } catch (e) {
    return fail("[setCompletionMode]", e, "Could not change the mode. Please try again.");
  }

  revalidate(parsed.data.trackId);
  return OK;
}

// ------------------------------------------------------------ parking lot ----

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

/** Park an idea that was never a task: typed straight into the lot. */
export async function parkIdea(input: { trackId: string; body: string }): Promise<FinishResult> {
  const parsed = parkIdeaSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Type the idea first." };

  try {
    if (!(await ownsTrack(parsed.data.trackId))) return { error: NOT_FOUND };
    const { error } = await getServerSupabase()
      .from("track_parked_ideas")
      .insert({ track_id: parsed.data.trackId, body: parsed.data.body });
    if (error) throw error;
  } catch (e) {
    return fail("[parkIdea]", e, "Could not park the idea. Please try again.");
  }

  revalidate(parsed.data.trackId);
  return OK;
}

const taskRef = z.object({ trackId: z.string().uuid(), taskId: z.string().uuid() });

/**
 * Take a task off the list and keep it as a parked idea.
 *
 * The idea is written first and the task deleted second, so a failure in
 * between leaves the task where it was (and at worst a duplicate idea) —
 * never a task that vanished. Its estimate and stage ride along, so bringing
 * it back loses nothing that was typed. Observations folded into the task
 * are set to deferred: they were heard, they are not for now, and the
 * refinement workspace's "Set aside" list is where deferred ones already live.
 */
export async function parkTask(input: { trackId: string; taskId: string }): Promise<FinishResult> {
  const parsed = taskRef.safeParse(input);
  if (!parsed.success) return { error: "Invalid task." };
  const { trackId, taskId } = parsed.data;
  const supabase = getServerSupabase();

  try {
    const { data: task, error: readError } = await supabase
      .from("actions")
      .select("id, description, estimated_minutes, category, completed_at")
      .eq("owner_id", OWNER_ID)
      .eq("track_id", trackId)
      .eq("id", taskId)
      .maybeSingle();
    if (readError) throw readError;
    if (!task) return { error: "That task no longer exists." };
    if (task.completed_at != null) return { error: "That task is already done." };

    const details = taskDetails(task);
    const { error: insertError } = await supabase.from("track_parked_ideas").insert({
      track_id: trackId,
      body: task.description.slice(0, 500),
      estimated_minutes: details.estimatedMinutes,
      category: details.category,
    });
    if (insertError) throw insertError;

    // Best effort, and before the delete: afterwards the link is already
    // nulled and there is no telling which observations were this task's. A
    // database without 0042 has no observations to move.
    const deferred = await supabase
      .from("track_observations")
      .update({ status: "deferred", status_changed_at: new Date().toISOString() })
      .eq("track_id", trackId)
      .eq("action_id", taskId);
    if (deferred.error && !isMissingTable(deferred.error)) {
      logSupabaseError("[parkTask] deferring observations", deferred.error);
    }

    const { error: deleteError } = await supabase
      .from("actions")
      .delete()
      .eq("owner_id", OWNER_ID)
      .eq("track_id", trackId)
      .eq("id", taskId);
    if (deleteError) throw deleteError;
  } catch (e) {
    return fail("[parkTask]", e, "Could not park the task. Please try again.");
  }

  revalidate(trackId);
  return OK;
}

const ideaRef = z.object({
  trackId: z.string().uuid(),
  ideaId: z.string().uuid(),
  priority: z.string().nullable().optional(),
});

/**
 * Bring a parked idea back as a task, at the bottom of the list (a new task
 * has no `sort_order`, which sorts last). The task is created first and the
 * idea removed second, for the same reason `parkTask` orders its writes.
 */
export async function restoreIdea(input: {
  trackId: string;
  ideaId: string;
  priority?: string | null;
}): Promise<FinishResult> {
  const parsed = ideaRef.safeParse(input);
  if (!parsed.success) return { error: "Invalid idea." };
  const { trackId, ideaId } = parsed.data;
  const supabase = getServerSupabase();

  try {
    if (!(await ownsTrack(trackId))) return { error: NOT_FOUND };
    const { data: idea, error: readError } = await supabase
      .from("track_parked_ideas")
      .select("*")
      .eq("track_id", trackId)
      .eq("id", ideaId)
      .maybeSingle();
    if (readError) throw readError;
    if (!idea) return { error: "That idea is no longer parked." };

    const { error: insertError } = await supabase.from("actions").insert({
      track_id: trackId,
      owner_id: OWNER_ID,
      description: idea.body.slice(0, 300),
      estimated_minutes: idea.estimated_minutes,
      category: idea.category,
      priority: toTaskPriority(parsed.data.priority),
    });
    if (insertError) throw insertError;

    const { error: deleteError } = await supabase
      .from("track_parked_ideas")
      .delete()
      .eq("track_id", trackId)
      .eq("id", ideaId);
    if (deleteError) throw deleteError;
  } catch (e) {
    return fail("[restoreIdea]", e, "Could not bring the idea back. Please try again.");
  }

  revalidate(trackId);
  return OK;
}

export async function deleteIdea(input: { trackId: string; ideaId: string }): Promise<FinishResult> {
  const parsed = ideaRef.safeParse(input);
  if (!parsed.success) return { error: "Invalid idea." };

  try {
    if (!(await ownsTrack(parsed.data.trackId))) return { error: NOT_FOUND };
    const { error } = await getServerSupabase()
      .from("track_parked_ideas")
      .delete()
      .eq("track_id", parsed.data.trackId)
      .eq("id", parsed.data.ideaId);
    if (error) throw error;
  } catch (e) {
    return fail("[deleteIdea]", e, "Could not delete the idea. Please try again.");
  }

  revalidate(parsed.data.trackId);
  return OK;
}

// ----------------------------------------------------------------- finish ----

const finishSchema = z.object({
  trackId: z.string().uuid(),
  exportConfirmed: z.literal(true, "Confirm the finished audio is exported first."),
  finalVersionId: z.string().uuid().nullable(),
});

export type FinishTrackResult = FinishResult & {
  /** Set when the song was finished but something beside it could not be saved. */
  warning: string | null;
};

/**
 * Mark a song finished. Only ever after the user confirms the finished audio
 * exists — the one hard gate on the finish line; everything else there is
 * advice.
 *
 * Finishing unpins the song (the shortlist rule: unpin one, or finish it),
 * which is what frees a slot for the next. `finished_at` and the named final
 * bounce need migration 0043; without it the song is still finished and the
 * result says what could not be recorded, rather than blocking the one
 * action the whole app is for.
 */
export async function finishTrack(input: {
  trackId: string;
  exportConfirmed: boolean;
  finalVersionId: string | null;
}): Promise<FinishTrackResult> {
  const parsed = finishSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid request.", warning: null };
  }
  const { trackId, finalVersionId } = parsed.data;
  const supabase = getServerSupabase();
  const base = { status: "completed", pinned_at: null, pin_order: null };
  let warning: string | null = null;

  try {
    if (finalVersionId) {
      const { data: version, error } = await supabase
        .from("track_versions")
        .select("id")
        .eq("track_id", trackId)
        .eq("id", finalVersionId)
        .maybeSingle();
      if (error) throw error;
      if (!version) return { error: "That bounce no longer exists. Pick another, or none.", warning: null };
    }

    const full = await supabase
      .from("tracks")
      .update({ ...base, finished_at: new Date().toISOString(), final_version_id: finalVersionId })
      .eq("owner_id", OWNER_ID)
      .eq("id", trackId)
      .select("id")
      .maybeSingle();
    if (full.error && isMissingColumn(full.error)) {
      const plain = await supabase
        .from("tracks")
        .update(base)
        .eq("owner_id", OWNER_ID)
        .eq("id", trackId)
        .select("id")
        .maybeSingle();
      if (plain.error) throw plain.error;
      if (!plain.data) return { error: NOT_FOUND, warning: null };
      warning =
        "The song is marked finished. The date it was finished could not be recorded, " +
        "because supabase/migrations/0043_completion_system.sql is not applied yet.";
    } else if (full.error) {
      throw full.error;
    } else if (!full.data) {
      return { error: NOT_FOUND, warning: null };
    }
  } catch (e) {
    logSupabaseError("[finishTrack]", e);
    return { error: "Could not mark the song finished. Please try again.", warning: null };
  }

  revalidate(trackId);
  return { error: null, warning };
}
