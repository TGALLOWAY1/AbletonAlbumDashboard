"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getServerSupabase } from "@/lib/supabase/server";
import { completeAction } from "@/app/actions/actions";
import { OWNER_ID } from "@/lib/owner";
import { revalidateTrackSurfaces } from "@/lib/revalidate-track";
import { PRODUCTION_ACTIVITY_KEYS } from "@/lib/production-activities";
import { lastWorkedAtFrom } from "@/lib/session-last-worked";
import { ANALYTICS_PATH } from "@/lib/progress-tab";
import { starterRunSchema, type StarterRun } from "@/lib/starter-run";
import { STARTER_MIGRATION_MESSAGE } from "@/lib/session-starters";
import { isMissingColumn, isMissingTable } from "@/lib/migration-errors";
import { SESSION_KINDS, type SessionKind } from "@/lib/session-kinds";
import { sessionTypeForKind } from "@/lib/session-vocabulary";
import type { Json } from "@/lib/database.types";
import { hoursSchema, isNewEstimate, roundHours } from "@/lib/estimates";
import { MAX_NEXT_ACTION_LENGTH, planNextAction } from "@/lib/next-action";
import { logSupabaseError } from "@/lib/supabase/log-error";
import { getHandoffContext, type HandoffContext } from "@/lib/data/handoff";

// A session moves the dashboard's widgets and the analytics page's heatmap,
// figures and history log.
const REVALIDATE = () => {
  revalidatePath("/");
  revalidatePath(ANALYTICS_PATH);
};

// ---------------------------------------------------------------------------
// Log a finished session — from the focus runner's stop-and-log flow or the
// manual "log past session" dialog.
// ---------------------------------------------------------------------------

const completeSchema = z.object({
  starterRun: starterRunSchema.optional(),
  workedSeconds: z.number().int().min(0).max(604800).optional(),
  trackId: z.string().uuid().nullable().optional(),
  sessionTypeId: z.string().uuid().nullable().optional(),
  actionId: z.string().uuid().nullable().optional(),
  startedAt: z.string(),
  endedAt: z.string(),
  improved: z.string().max(2000).optional().or(z.literal("")),
  stillBroken: z.string().max(2000).optional().or(z.literal("")),
  notesMd: z.string().max(10000).optional().or(z.literal("")),
  energyRating: z.number().int().min(1).max(5).optional().nullable(),
  enjoymentRating: z.number().int().min(1).max(5).optional().nullable(),
  progressImpact: z.number().int().min(1).max(5).optional().nullable(),
  activities: z
    .array(
      z.object({
        key: z.enum(PRODUCTION_ACTIVITY_KEYS),
        minutes: z.number().int().min(0),
        note: z.string().max(2000).optional().or(z.literal("")),
      }),
    )
    .optional(),
  completeAction: z.boolean().optional().default(false),
  workflow: z.enum(SESSION_KINDS).nullable().optional(),
  todos: z
    .array(
      z.object({
        description: z.string().min(1).max(500),
        done: z.boolean(),
      }),
    )
    .optional(),
  // The hand-off (migration 0040). All optional: a session can be logged
  // with none of it, and nothing here is a journal the user has to keep.
  goal: z.string().max(500).optional().or(z.literal("")),
  goalAchieved: z.boolean().nullable().optional(),
  nextAction: z.string().max(MAX_NEXT_ACTION_LENGTH).optional().or(z.literal("")),
  hoursRemaining: hoursSchema.nullable().optional(),
});

/**
 * The hand-off columns a database without 0040 does not have. The goal used
 * to be pasted into the notes as a "**Goal:**" line for want of a column, so
 * that is what a pre-0040 database still gets: the session is saved, the
 * goal is readable in history, and nothing is lost for the migration being
 * late.
 */
function goalNoteLine(goal: string, achieved: boolean | null | undefined): string {
  return `**Goal:** ${goal}${
    achieved == null ? "" : achieved ? " — reached" : " — not reached"
  }`;
}

/**
 * Make the hand-off's "next action" the top of the track's open task list
 * (see `planNextAction`). Runs after the session row is saved and never
 * fails it: a session that was logged must not be reported as lost because
 * reordering a task list hiccupped. The failure is logged and returned as a
 * warning for the page to show.
 */
async function applyNextAction(
  supabase: ReturnType<typeof getServerSupabase>,
  trackId: string,
  text: string,
): Promise<string | null> {
  try {
    const ordered = await supabase
      .from("actions")
      .select("id, description")
      .eq("track_id", trackId)
      .is("completed_at", null)
      .order("sort_order", { ascending: true, nullsFirst: false })
      .order("created_at", { ascending: true });
    const open = isMissingColumn(ordered.error)
      ? await supabase
          .from("actions")
          .select("id, description")
          .eq("track_id", trackId)
          .is("completed_at", null)
          .order("created_at", { ascending: true })
      : ordered;
    if (open.error) throw open.error;

    const plan = planNextAction(open.data ?? [], text);
    if (plan.kind === "keep") return null;

    let orderedIds = plan.orderedIds;
    if (plan.kind === "create") {
      const { data: created, error } = await supabase
        .from("actions")
        .insert({ track_id: trackId, owner_id: OWNER_ID, description: plan.description })
        .select("id")
        .single();
      if (error) throw error;
      orderedIds = [created.id, ...plan.orderedIds];
    }
    const results = await Promise.all(
      orderedIds.map((id, index) =>
        supabase
          .from("actions")
          .update({ sort_order: index })
          .eq("track_id", trackId)
          .eq("id", id),
      ),
    );
    const failed = results.find((r) => r.error);
    if (failed?.error) throw failed.error;
    return null;
  } catch (e) {
    logSupabaseError("[completeSession] next action", e);
    return "The session was saved, but the next action could not be put at the top of the task list.";
  }
}

/** Append to the estimate log when the hand-off changed the figure. */
async function applyEstimate(
  supabase: ReturnType<typeof getServerSupabase>,
  trackId: string,
  sessionId: string,
  hours: number,
): Promise<string | null> {
  try {
    const latest = await supabase
      .from("track_estimates")
      .select("hours")
      .eq("track_id", trackId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (latest.error) throw latest.error;
    const next = roundHours(hours);
    if (!isNewEstimate(latest.data ? Number(latest.data.hours) : null, next)) {
      return null;
    }
    const { error } = await supabase
      .from("track_estimates")
      .insert({ track_id: trackId, hours: next, session_id: sessionId });
    if (error) throw error;
    return null;
  } catch (e) {
    if (isMissingTable(e)) {
      return "The session was saved, but the hours-remaining estimate needs supabase/migrations/0040_completion_foundation.sql applied first.";
    }
    logSupabaseError("[completeSession] estimate", e);
    return "The session was saved, but the hours-remaining estimate could not be recorded.";
  }
}

export async function completeSession(input: {
  starterRun?: StarterRun;
  workedSeconds?: number;
  trackId?: string | null;
  sessionTypeId?: string | null;
  actionId?: string | null;
  startedAt: string;
  endedAt: string;
  improved?: string;
  stillBroken?: string;
  notesMd?: string;
  energyRating?: number | null;
  enjoymentRating?: number | null;
  progressImpact?: number | null;
  activities?: Array<{
    key: (typeof PRODUCTION_ACTIVITY_KEYS)[number];
    minutes: number;
    note?: string;
  }>;
  completeAction?: boolean;
  todos?: Array<{ description: string; done: boolean }>;
  goal?: string;
  goalAchieved?: boolean | null;
  nextAction?: string;
  hoursRemaining?: number | null;
  /** What the session was for (`src/lib/session-kinds.ts`), when it was planned. */
  workflow?: SessionKind | null;
}): Promise<{ id: string; warnings: string[] }> {
  const parsed = completeSchema.parse(input);
  const supabase = getServerSupabase();

  const startMs = new Date(parsed.startedAt).getTime();
  const endMs = new Date(parsed.endedAt).getTime();
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) {
    throw new Error("Pick a valid start and end for the session.");
  }
  if (parsed.trackId) {
    const { data: track, error } = await supabase.from("tracks").select("id").eq("id", parsed.trackId).eq("owner_id", OWNER_ID).maybeSingle();
    if (error) throw error;
    if (!track) throw new Error("That track no longer exists. Choose another track before saving.");
  }
  await assertTrackSatisfiesType(supabase, parsed.sessionTypeId ?? null, parsed.trackId ?? null);

  // A session started from a plan is asked what it is for once — its kind —
  // and several of the places that start one (the planner widget, the
  // refinement workspace) have no type picker at all. Its type, the colour
  // it takes in the history, follows from the kind here, so every way of
  // starting one agrees.
  const sessionTypeId =
    parsed.sessionTypeId ??
    (await typeIdForKind(supabase, parsed.workflow ?? null, parsed.trackId != null));

  const payload = {
    track_id: parsed.trackId ?? null,
    session_type_id: sessionTypeId,
    action_id: parsed.actionId ?? null,
    started_at: parsed.startedAt,
    ended_at: parsed.endedAt,
    improved: parsed.improved || null,
    still_broken: parsed.stillBroken || null,
    notes_md: parsed.notesMd || null,
    energy_rating: parsed.energyRating ?? null,
    enjoyment_rating: parsed.enjoymentRating ?? null,
    progress_impact_rating: parsed.progressImpact ?? null,
    status: "completed" as const,
  };

  if (parsed.starterRun) {
    const run = parsed.starterRun;
    // Resolve ownership without reloading the live workflow: a template edited
    // during a run must not rewrite the instructions that were actually used.
    const { data: template, error: templateError } = await supabase.from("session_templates")
      .select("id,owner_id,starter_data").eq("id", run.template.id).eq("owner_id", OWNER_ID).maybeSingle();
    if (templateError) throw templateError;
    if (!template?.starter_data) throw new Error("The Session Starter for this run is unavailable. Your session is still saved in this tab.");
    // One atomic row stores the run and outputs. The unique run token makes a
    // retried request safe even if the first response was interrupted.
    const { data: saved, error } = await supabase.from("sessions").upsert({
      ...payload,
      template_id: template.id,
      starter_run_id: run.runId,
      starter_snapshot: { ...run.template, durationMinutes: run.durationMinutes, startedAt: run.startedAt } as unknown as Json,
      worked_seconds: parsed.workedSeconds ?? Math.round((endMs - startMs) / 1000),
      starter_output: {
        completedStepIds: run.completedStepIds,
        assetsCreated: run.assetsCreated,
        footageCaptured: run.footageCaptured,
        contentStatus: run.contentStatus,
        nextAction: run.nextAction,
      },
    }, { onConflict: "starter_run_id", ignoreDuplicates: true }).select("id").maybeSingle();
    if (error) throw error;
    let sessionId = saved?.id;
    if (!sessionId) {
      const existing = await supabase.from("sessions").select("id,template_id").eq("starter_run_id", run.runId).maybeSingle();
      if (existing.error) throw existing.error;
      if (existing.data?.template_id !== template.id) throw new Error("This session token is already in use. Your work has not been discarded.");
      sessionId = existing.data.id;
    }
    if (parsed.trackId) revalidateTrackSurfaces(parsed.trackId);
    revalidatePath("/session-starters");
    REVALIDATE();
    return { id: sessionId, warnings: [] };
  }

  const goal = (parsed.goal ?? "").trim();
  const nextAction = (parsed.nextAction ?? "").trim();
  const handoff = {
    goal: goal || null,
    goal_achieved: goal ? (parsed.goalAchieved ?? null) : null,
    // A snapshot for the history, never read back as the live next action.
    handoff_next: parsed.trackId && nextAction ? nextAction : null,
  };

  let insertRes = await supabase
    .from("sessions")
    .insert({ ...payload, ...handoff, workflow: parsed.workflow ?? null })
    .select("id")
    .single();
  if (isMissingColumn(insertRes.error) && parsed.workflow) {
    // Pre-0041 database: the session matters more than its kind. Save it
    // without one and say what to run.
    console.warn(
      "[sessions] sessions.workflow is missing — apply supabase/migrations/" +
        "0041_production_workflows.sql to record what each session was for.",
    );
    insertRes = await supabase
      .from("sessions")
      .insert({ ...payload, ...handoff })
      .select("id")
      .single();
  }
  if (isMissingColumn(insertRes.error)) {
    // Pre-0040 database: keep the session, and keep the goal where it used
    // to live — the first line of the notes.
    console.warn(
      "[sessions] hand-off columns are missing — apply supabase/migrations/" +
        "0040_completion_foundation.sql. Saving the goal into the notes instead.",
    );
    const notes = [goal ? goalNoteLine(goal, parsed.goalAchieved) : null, payload.notes_md]
      .filter(Boolean)
      .join("\n\n");
    insertRes = await supabase
      .from("sessions")
      .insert({ ...payload, notes_md: notes || null })
      .select("id")
      .single();
  }
  if (insertRes.error) throw insertRes.error;
  const resolvedSessionId = insertRes.data.id;

  // Per-activity time allocation. Only rows carrying signal are persisted —
  // minutes > 0 or a non-empty note.
  const activityRows = (parsed.activities ?? [])
    .filter((a) => a.minutes > 0 || (a.note ?? "").trim().length > 0)
    .map((a) => ({
      session_id: resolvedSessionId,
      activity_key: a.key,
      minutes: a.minutes,
      note: (a.note ?? "").trim() || null,
    }));
  if (activityRows.length > 0) {
    const { error: actErr } = await supabase
      .from("session_activities")
      .insert(activityRows);
    if (actErr) throw actErr;
  }

  const todoRows = (parsed.todos ?? []).map((t, i) => ({
    session_id: resolvedSessionId,
    description: t.description,
    done: t.done,
    done_at: t.done ? new Date().toISOString() : null,
    sort_order: i,
  }));
  if (todoRows.length > 0) {
    const { error: todoErr } = await supabase
      .from("session_todos")
      .insert(todoRows);
    if (todoErr) throw todoErr;
  }

  if (parsed.completeAction && parsed.actionId) {
    await completeAction(parsed.actionId, parsed.trackId ?? "");
  }

  // The rest of the hand-off, after the session itself is safely stored.
  const warnings: string[] = [];
  if (parsed.trackId) {
    if (nextAction) {
      const warning = await applyNextAction(supabase, parsed.trackId, nextAction);
      if (warning) warnings.push(warning);
    }
    if (parsed.hoursRemaining != null) {
      const warning = await applyEstimate(
        supabase,
        parsed.trackId,
        resolvedSessionId,
        parsed.hoursRemaining,
      );
      if (warning) warnings.push(warning);
    }
  }

  if (parsed.trackId) {
    revalidateTrackSurfaces(parsed.trackId);
  }
  REVALIDATE();
  return { id: resolvedSessionId, warnings };
}

/** Return actionable failures to the lightweight wrap-up without Next masking
 * thrown server-action messages in production. Uses the same session writer. */
export async function completeStarterSession(input: {
  starterRun: StarterRun;
  trackId: string | null;
  startedAt: string;
  endedAt: string;
  workedSeconds: number;
  notesMd: string;
}): Promise<{ id?: string; error?: string }> {
  try {
    return await completeSession(input);
  } catch (error) {
    console.error("[starter-session] save", error);
    if (isMissingColumn(error) || isMissingTable(error)) return { error: STARTER_MIGRATION_MESSAGE };
    if (error instanceof z.ZodError) return { error: error.issues[0]?.message ?? "Check your session details." };
    return { error: error instanceof Error ? error.message : "Could not save your session. Please try again; your work is still in this tab." };
  }
}

// ---------------------------------------------------------------------------
// Edit and delete a logged session.
//
// Every figure on the dashboard — the heatmap, the range stats, the streak —
// and every track's last-worked date are derived from these rows, so a
// mislogged session used to be permanently wrong. Both writers below go
// through the same three steps: change the row, put `tracks.last_worked_at`
// back in step for every track the change touched, then revalidate.
//
// Scoping note (single-user app): `sessions` has no `owner_id` column, so a
// session is reached by id. Where it has a track, the track's `owner_id` is
// checked — that is the only ownership fact these rows carry. A track-less
// session (allowed since migration 0009) has nothing to scope through and is
// accepted on its id alone; when this app grows a second user, `sessions`
// needs its own `owner_id` and both actions need a filter on it.
// ---------------------------------------------------------------------------

type Supabase = ReturnType<typeof getServerSupabase>;

/**
 * Put `tracks.last_worked_at` back in step with the sessions the track has
 * left. The `bump_track_last_worked` trigger only fires on insert and only
 * ever moves the value forward, so after an edit or a delete it can be stale —
 * pointing at a session that no longer ends then, or no longer exists. The
 * rule itself lives in `lastWorkedAtFrom`; see that file for why status is not
 * filtered and why `tracks.started_at` is left alone.
 */
async function syncTrackLastWorked(supabase: Supabase, trackId: string) {
  const { data, error } = await supabase
    .from("sessions")
    .select("ended_at")
    .eq("track_id", trackId);
  if (error) throw error;

  const { error: updateErr } = await supabase
    .from("tracks")
    .update({ last_worked_at: lastWorkedAtFrom(data ?? []) })
    .eq("id", trackId)
    .eq("owner_id", OWNER_ID);
  if (updateErr) throw updateErr;
}

/** Load the session being changed, with the owner of the track it is on. */
async function loadOwnedSession(supabase: Supabase, id: string) {
  const { data, error } = await supabase
    .from("sessions")
    .select("id, track_id, track:tracks!sessions_track_id_fkey(owner_id)")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("That session no longer exists.");

  const track = data.track as { owner_id: string } | null;
  if (track && track.owner_id !== OWNER_ID) {
    // Same message as a missing row: a session on someone else's track is not
    // a session this user can be told about.
    throw new Error("That session no longer exists.");
  }
  return data;
}

/**
 * A session type may insist on a track (`session_types.requires_track`, 0009).
 * Checked here rather than trusted from the form, since the form is not the
 * only caller a server action can have.
 */
async function assertTrackSatisfiesType(
  supabase: Supabase,
  sessionTypeId: string | null,
  trackId: string | null,
) {
  if (!sessionTypeId || trackId) return;
  const { data, error } = await supabase
    .from("session_types")
    .select("name, requires_track")
    .eq("id", sessionTypeId)
    .eq("owner_id", OWNER_ID)
    .maybeSingle();
  if (error) throw error;
  if (data?.requires_track) {
    throw new Error(`“${data.name}” sessions have to be attached to a track.`);
  }
}

/**
 * The user's session type for a kind (`sessionTypeForKind`), or null. The
 * lookup is a convenience: if it fails the session is saved untyped, as a
 * planned session always used to be, rather than not saved.
 */
async function typeIdForKind(
  supabase: Supabase,
  kind: SessionKind | null,
  hasTrack: boolean,
): Promise<string | null> {
  if (!kind) return null;
  const { data, error } = await supabase
    .from("session_types")
    .select("id, name, requires_track, is_archived")
    .eq("owner_id", OWNER_ID)
    .eq("is_archived", false)
    .order("sort_order", { ascending: true });
  if (error) {
    console.warn("[sessions] could not read session types to file this session under one:", error.message);
    return null;
  }
  return sessionTypeForKind(kind, data ?? [], { hasTrack })?.id ?? null;
}

const updateSchema = z.object({
  id: z.string().uuid(),
  startedAt: z.string(),
  endedAt: z.string(),
  trackId: z.string().uuid().nullable().optional(),
  sessionTypeId: z.string().uuid().nullable().optional(),
  notesMd: z.string().max(10000).nullable().optional(),
  progressImpactRating: z.number().int().min(1).max(5).nullable().optional(),
  enjoymentRating: z.number().int().min(1).max(5).nullable().optional(),
  activities: z
    .array(
      z.object({
        key: z.enum(PRODUCTION_ACTIVITY_KEYS),
        minutes: z.number().int().min(0),
        note: z.string().max(2000).optional().or(z.literal("")),
      }),
    )
    .optional(),
});

export async function updateSession(input: {
  id: string;
  startedAt: string;
  endedAt: string;
  trackId?: string | null;
  sessionTypeId?: string | null;
  notesMd?: string | null;
  progressImpactRating?: number | null;
  enjoymentRating?: number | null;
  activities?: Array<{
    key: (typeof PRODUCTION_ACTIVITY_KEYS)[number];
    minutes: number;
    note?: string;
  }>;
}) {
  const parsed = updateSchema.parse(input);

  const startMs = new Date(parsed.startedAt).getTime();
  const endMs = new Date(parsed.endedAt).getTime();
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
    throw new Error("Pick a valid start and end for the session.");
  }
  // The database carries the same check (`sessions_actual_time_order`, 0009),
  // but a constraint violation reaches the user as an opaque Postgres error.
  if (endMs < startMs) {
    throw new Error("A session cannot end before it starts.");
  }

  const supabase = getServerSupabase();
  const existing = await loadOwnedSession(supabase, parsed.id);
  const nextTrackId = parsed.trackId ?? null;
  const nextSessionTypeId = parsed.sessionTypeId ?? null;

  if (nextTrackId) {
    const { data: track, error: trackErr } = await supabase
      .from("tracks")
      .select("id")
      .eq("id", nextTrackId)
      .eq("owner_id", OWNER_ID)
      .maybeSingle();
    if (trackErr) throw trackErr;
    if (!track) throw new Error("That track no longer exists.");
  }
  await assertTrackSatisfiesType(supabase, nextSessionTypeId, nextTrackId);

  // `duration_seconds` is never written: it is generated from the two
  // timestamps (migration 0001) and Postgres rejects a value for it.
  const { error: updateErr } = await supabase
    .from("sessions")
    .update({
      track_id: nextTrackId,
      session_type_id: nextSessionTypeId,
      started_at: parsed.startedAt,
      ended_at: parsed.endedAt,
      notes_md: parsed.notesMd?.trim() ? parsed.notesMd : null,
      progress_impact_rating: parsed.progressImpactRating ?? null,
      enjoyment_rating: parsed.enjoymentRating ?? null,
    })
    .eq("id", parsed.id);
  if (updateErr) throw updateErr;

  // Activities are replaced wholesale when supplied and left alone when not,
  // so a caller with no activity editor cannot wipe the breakdown a session
  // was logged with.
  if (parsed.activities) {
    const { error: clearErr } = await supabase
      .from("session_activities")
      .delete()
      .eq("session_id", parsed.id);
    if (clearErr) throw clearErr;

    const rows = parsed.activities
      .filter((a) => a.minutes > 0 || (a.note ?? "").trim().length > 0)
      .map((a) => ({
        session_id: parsed.id,
        activity_key: a.key,
        minutes: a.minutes,
        note: (a.note ?? "").trim() || null,
      }));
    if (rows.length > 0) {
      const { error: insertErr } = await supabase
        .from("session_activities")
        .insert(rows);
      if (insertErr) throw insertErr;
    }
  }

  // Both ends of a move: the track the session left and the one it joined.
  const affected = new Set(
    [existing.track_id, nextTrackId].filter((id): id is string => !!id),
  );
  for (const trackId of affected) {
    await syncTrackLastWorked(supabase, trackId);
    revalidateTrackSurfaces(trackId);
  }
  // The dashboard draws every session, track or no track — this mirrors what
  // the manual-entry path revalidates for a track-less log.
  REVALIDATE();
  return { id: parsed.id };
}

const deleteSchema = z.object({ id: z.string().uuid() });

export async function deleteSession(input: { id: string }) {
  const parsed = deleteSchema.parse(input);
  const supabase = getServerSupabase();
  const existing = await loadOwnedSession(supabase, parsed.id);

  // `session_activities` and `session_todos` both cascade (0015, 0009).
  const { error } = await supabase.from("sessions").delete().eq("id", parsed.id);
  if (error) throw error;

  if (existing.track_id) {
    await syncTrackLastWorked(supabase, existing.track_id);
    revalidateTrackSurfaces(existing.track_id);
  }
  REVALIDATE();
  return { id: parsed.id };
}

/**
 * The hand-off card's prefill for one track, fetched from the browser once
 * the session-log page knows which track the stopped session was on. Returns
 * null rather than throwing: the card then simply starts blank, and logging
 * the session is never blocked on it.
 */
export async function loadHandoffContext(
  trackId: string,
): Promise<HandoffContext | null> {
  const id = z.string().uuid().safeParse(trackId);
  if (!id.success) return null;
  try {
    return await getHandoffContext(id.data);
  } catch (e) {
    logSupabaseError("[loadHandoffContext]", e);
    return null;
  }
}
