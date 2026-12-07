"use server";

import { z } from "zod";
import { getServerSupabase } from "@/lib/supabase/server";
import { logSupabaseError } from "@/lib/supabase/log-error";
import { OWNER_ID } from "@/lib/owner";
import {
  isCheckViolation,
  isMissingColumn,
  isMissingTable,
  MIGRATION_0040_MISSING_MESSAGE,
} from "@/lib/migration-errors";
import { revalidateTrackSurfaces } from "@/lib/revalidate-track";
import { MILESTONE_KEYS } from "@/lib/milestones";
import { hoursSchema, isNewEstimate, roundHours } from "@/lib/estimates";
import { importSectionsSchema, planSectionImport } from "@/lib/als-locators";
import {
  addSectionSchema,
  MAX_SECTIONS,
  reorderSectionsSchema,
  STARTER_SECTIONS,
  updateSectionSchema,
} from "@/lib/arrangement";

/**
 * Writes for the completion foundation (migration 0040): a track's
 * milestone, its hours-remaining estimate, and its arrangement sections.
 *
 * Every action returns `{ error }` rather than throwing, for the reason
 * `setTrackPinned` gives: React replaces the message of anything a server
 * action throws before it reaches the client, and each of these has something
 * specific to say — most of all "run 0040", since a deploy can land before
 * the migration does.
 */
export type CompletionResult = { error: string | null };

const OK: CompletionResult = { error: null };

function isMissing0040(error: unknown): boolean {
  return isMissingColumn(error) || isMissingTable(error);
}

function fail(context: string, error: unknown, fallback: string): CompletionResult {
  if (isMissing0040(error)) return { error: MIGRATION_0040_MISSING_MESSAGE };
  logSupabaseError(context, error);
  return { error: fallback };
}

function firstIssue(error: z.ZodError): string {
  return error.issues[0]?.message ?? "That value is not valid.";
}

/** Sections and estimates reach their owner through the track. */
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

const NOT_FOUND = "Track not found, or the update was blocked.";

// ------------------------------------------------------------ milestone ----

const milestoneSchema = z.object({
  trackId: z.string().uuid(),
  milestone: z.enum(MILESTONE_KEYS),
});

/**
 * Point a track at the kind of work it needs now. Any milestone to any
 * other: the pointer is the user's, and moving it backwards is not an error.
 */
export async function setTrackMilestone(
  trackId: string,
  milestone: string,
): Promise<CompletionResult> {
  const parsed = milestoneSchema.safeParse({ trackId, milestone });
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  const { data, error } = await getServerSupabase()
    .from("tracks")
    .update({ milestone: parsed.data.milestone })
    .eq("owner_id", OWNER_ID)
    .eq("id", parsed.data.trackId)
    .select("id")
    .maybeSingle();
  if (error) {
    if (isCheckViolation(error, "tracks_milestone_check")) {
      return { error: MIGRATION_0040_MISSING_MESSAGE };
    }
    return fail("[setTrackMilestone]", error, "Could not save the milestone. Please try again.");
  }
  if (!data) return { error: NOT_FOUND };

  revalidateTrackSurfaces(parsed.data.trackId);
  return OK;
}

// ------------------------------------------------------------- estimate ----

const estimateSchema = z.object({
  trackId: z.string().uuid(),
  hours: hoursSchema,
  sessionId: z.string().uuid().nullable().optional(),
});

/**
 * Record the user's estimate of hours left.
 *
 * Appends to the log only when the figure actually changed — carrying an
 * estimate forward is not a new opinion and must not draw a flat step on the
 * trend (`isNewEstimate`). The read-then-write is not atomic; with one writer
 * the worst case is a duplicate point.
 */
export async function recordEstimate(input: {
  trackId: string;
  hours: number;
  sessionId?: string | null;
}): Promise<CompletionResult> {
  const parsed = estimateSchema.safeParse(input);
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const { trackId, sessionId } = parsed.data;
  const hours = roundHours(parsed.data.hours);
  const supabase = getServerSupabase();

  try {
    if (!(await ownsTrack(trackId))) return { error: NOT_FOUND };
  } catch (e) {
    return fail("[recordEstimate] track read", e, "Could not read the track. Please try again.");
  }

  const latest = await supabase
    .from("track_estimates")
    .select("hours")
    .eq("track_id", trackId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (latest.error) {
    return fail("[recordEstimate] read", latest.error, "Could not read the current estimate. Please try again.");
  }
  const current = latest.data ? Number(latest.data.hours) : null;
  if (!isNewEstimate(current, hours)) return OK;

  const { error } = await supabase.from("track_estimates").insert({
    track_id: trackId,
    hours,
    session_id: sessionId ?? null,
  });
  if (error) {
    return fail("[recordEstimate]", error, "Could not save the estimate. Please try again.");
  }

  revalidateTrackSurfaces(trackId);
  return OK;
}

// ------------------------------------------------------------- sections ----

async function nextSortOrder(trackId: string): Promise<{ count: number; next: number }> {
  const { data, error } = await getServerSupabase()
    .from("track_sections")
    .select("sort_order")
    .eq("track_id", trackId);
  if (error) throw error;
  const rows = data ?? [];
  return {
    count: rows.length,
    next: rows.reduce((max, r) => Math.max(max, r.sort_order + 1), 0),
  };
}

const TOO_MANY_SECTIONS = `A song can have up to ${MAX_SECTIONS} sections.`;

export async function addSection(input: {
  trackId: string;
  name: string;
  bars?: number | null;
  status?: string;
}): Promise<CompletionResult> {
  const parsed = addSectionSchema.safeParse(input);
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const { trackId, name, bars, status } = parsed.data;

  try {
    if (!(await ownsTrack(trackId))) return { error: NOT_FOUND };
    const { count, next } = await nextSortOrder(trackId);
    if (count >= MAX_SECTIONS) return { error: TOO_MANY_SECTIONS };
    const { error } = await getServerSupabase().from("track_sections").insert({
      track_id: trackId,
      name,
      bars: bars ?? null,
      status: status ?? "not_arranged",
      sort_order: next,
    });
    if (error) throw error;
  } catch (e) {
    return fail("[addSection]", e, "Could not add the section. Please try again.");
  }

  revalidateTrackSurfaces(trackId);
  return OK;
}

/**
 * Lay down the usual six sections on an arrangement that has none, as a
 * starting point to rename and resize. Refused once any section exists, so it
 * can never land on top of a structure someone already entered.
 */
export async function addStarterSections(trackId: string): Promise<CompletionResult> {
  const id = z.string().uuid().safeParse(trackId);
  if (!id.success) return { error: "Invalid track id." };

  try {
    if (!(await ownsTrack(id.data))) return { error: NOT_FOUND };
    const { count } = await nextSortOrder(id.data);
    if (count > 0) return { error: "This track already has sections." };
    const { error } = await getServerSupabase()
      .from("track_sections")
      .insert(
        STARTER_SECTIONS.map((section, index) => ({
          track_id: id.data,
          name: section.name,
          bars: section.bars,
          sort_order: index,
        })),
      );
    if (error) throw error;
  } catch (e) {
    return fail("[addStarterSections]", e, "Could not add the sections. Please try again.");
  }

  revalidateTrackSurfaces(id.data);
  return OK;
}

export type ImportSectionsResult = CompletionResult & { added: number; filled: number };

/**
 * Bring in sections read from an Ableton project's locators
 * (`src/lib/als-locators.ts`). The file itself never reaches the server —
 * only the names and bar counts the browser read out of it.
 *
 * Additive by construction: `planSectionImport` keeps every existing section
 * as it is, adds the ones the song lacks as not-arranged placeholders in the
 * project's order, and fills a bar count only where there was none.
 */
export async function importSections(input: {
  trackId: string;
  sections: { name: string; bars: number | null }[];
}): Promise<ImportSectionsResult> {
  const parsed = importSectionsSchema.safeParse(input);
  if (!parsed.success) return { error: firstIssue(parsed.error), added: 0, filled: 0 };
  const { trackId, sections } = parsed.data;
  const supabase = getServerSupabase();

  try {
    if (!(await ownsTrack(trackId))) return { error: NOT_FOUND, added: 0, filled: 0 };
    const existing = await supabase
      .from("track_sections")
      .select("id, name, bars, sort_order, created_at")
      .eq("track_id", trackId)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true });
    if (existing.error) throw existing.error;

    const plan = planSectionImport(existing.data ?? [], sections);
    if (plan.added === 0 && plan.filled === 0) return { error: null, added: 0, filled: 0 };

    const inserts = plan.order.flatMap((slot, index) =>
      slot.kind === "new"
        ? [{ track_id: trackId, name: slot.name, bars: slot.bars, sort_order: index }]
        : [],
    );
    if (inserts.length > 0) {
      const inserted = await supabase.from("track_sections").insert(inserts);
      if (inserted.error) throw inserted.error;
    }
    const moved = await Promise.all(
      plan.order.flatMap((slot, index) =>
        slot.kind === "existing"
          ? [
              supabase
                .from("track_sections")
                .update(
                  slot.fillBars != null
                    ? { sort_order: index, bars: slot.fillBars }
                    : { sort_order: index },
                )
                .eq("track_id", trackId)
                .eq("id", slot.id),
            ]
          : [],
      ),
    );
    const failed = moved.find((r) => r.error);
    if (failed?.error) throw failed.error;

    revalidateTrackSurfaces(trackId);
    return { error: null, added: plan.added, filled: plan.filled };
  } catch (e) {
    return {
      ...fail("[importSections]", e, "Could not import the sections. Please try again."),
      added: 0,
      filled: 0,
    };
  }
}

/**
 * Change a section. Only the keys the caller passed are written, so renaming
 * a section cannot reset its status. A status change stamps
 * `status_changed_at`, which is what "established this week" is counted from.
 */
export async function updateSection(input: {
  trackId: string;
  sectionId: string;
  name?: string;
  bars?: number | null;
  status?: string;
  notes?: string;
}): Promise<CompletionResult> {
  const parsed = updateSectionSchema.safeParse(input);
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const { trackId, sectionId, name, bars, status, notes } = parsed.data;

  const patch: {
    name?: string;
    bars?: number | null;
    status?: string;
    notes?: string;
    status_changed_at?: string;
  } = {};
  if (name !== undefined) patch.name = name;
  if (bars !== undefined) patch.bars = bars;
  if (notes !== undefined) patch.notes = notes;
  if (status !== undefined) {
    patch.status = status;
    patch.status_changed_at = new Date().toISOString();
  }
  if (Object.keys(patch).length === 0) return OK;

  try {
    if (!(await ownsTrack(trackId))) return { error: NOT_FOUND };
    const { data, error } = await getServerSupabase()
      .from("track_sections")
      .update(patch)
      .eq("track_id", trackId)
      .eq("id", sectionId)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!data) return { error: "That section no longer exists." };
  } catch (e) {
    return fail("[updateSection]", e, "Could not save the section. Please try again.");
  }

  revalidateTrackSurfaces(trackId);
  return OK;
}

export async function deleteSection(
  trackId: string,
  sectionId: string,
): Promise<CompletionResult> {
  const parsed = z
    .object({ trackId: z.string().uuid(), sectionId: z.string().uuid() })
    .safeParse({ trackId, sectionId });
  if (!parsed.success) return { error: "Invalid section." };

  try {
    if (!(await ownsTrack(parsed.data.trackId))) return { error: NOT_FOUND };
    const { error } = await getServerSupabase()
      .from("track_sections")
      .delete()
      .eq("track_id", parsed.data.trackId)
      .eq("id", parsed.data.sectionId);
    if (error) throw error;
  } catch (e) {
    return fail("[deleteSection]", e, "Could not delete the section. Please try again.");
  }

  revalidateTrackSurfaces(parsed.data.trackId);
  return OK;
}

/** Writes an explicit 0..n-1, like `reorderTrackTodos`. */
export async function reorderSections(input: {
  trackId: string;
  orderedIds: string[];
}): Promise<CompletionResult> {
  const parsed = reorderSectionsSchema.safeParse(input);
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const { trackId, orderedIds } = parsed.data;

  try {
    if (!(await ownsTrack(trackId))) return { error: NOT_FOUND };
    const supabase = getServerSupabase();
    const results = await Promise.all(
      orderedIds.map((id, index) =>
        supabase
          .from("track_sections")
          .update({ sort_order: index })
          .eq("track_id", trackId)
          .eq("id", id),
      ),
    );
    const failed = results.find((r) => r.error);
    if (failed?.error) throw failed.error;
  } catch (e) {
    return fail("[reorderSections]", e, "Could not save the order. Please try again.");
  }

  revalidateTrackSurfaces(trackId);
  return OK;
}
