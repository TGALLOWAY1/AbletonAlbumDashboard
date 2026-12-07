"use server";

import { z } from "zod";
import { getServerSupabase } from "@/lib/supabase/server";
import { logSupabaseError } from "@/lib/supabase/log-error";
import { OWNER_ID } from "@/lib/owner";
import {
  isMissingColumn,
  isMissingTable,
  MIGRATION_0041_MISSING_MESSAGE,
} from "@/lib/migration-errors";
import { revalidateTrackSurfaces } from "@/lib/revalidate-track";
import { MAX_SECTIONS } from "@/lib/arrangement";
import {
  addPaletteItemSchema,
  gapTaskDescription,
  MAX_PALETTE_ITEMS,
  STARTER_PALETTE,
  updatePaletteItemSchema,
} from "@/lib/palette";
import {
  addReferenceSectionSchema,
  compareToReference,
  insertionIndex,
  MAX_REFERENCE_SECTIONS,
  referenceNameSchema,
  referenceSectionFromRow,
  updateReferenceSectionSchema,
} from "@/lib/reference";

/**
 * Writes for the production workflows (migration 0041): a track's sound
 * palette, its reference structure, and the tasks and placeholders that hang
 * off an arrangement section.
 *
 * Same contract as `actions/completion.ts`: every action returns `{ error }`
 * instead of throwing, so the message — most of all "run 0041" — survives
 * the trip to the client.
 */
export type WorkflowResult = { error: string | null };

const OK: WorkflowResult = { error: null };
const NOT_FOUND = "Track not found, or the update was blocked.";

function fail(context: string, error: unknown, fallback: string): WorkflowResult {
  if (isMissingColumn(error) || isMissingTable(error)) {
    return { error: MIGRATION_0041_MISSING_MESSAGE };
  }
  logSupabaseError(context, error);
  return { error: fallback };
}

function firstIssue(error: z.ZodError): string {
  return error.issues[0]?.message ?? "That value is not valid.";
}

/** Palette items and reference sections reach their owner through the track. */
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

const idPair = z.object({ trackId: z.string().uuid(), id: z.string().uuid() });

// -------------------------------------------------------------- palette ----

async function paletteOrder(trackId: string): Promise<{ count: number; next: number }> {
  const { data, error } = await getServerSupabase()
    .from("track_palette_items")
    .select("sort_order")
    .eq("track_id", trackId);
  if (error) throw error;
  const rows = data ?? [];
  return {
    count: rows.length,
    next: rows.reduce((max, r) => Math.max(max, r.sort_order + 1), 0),
  };
}

const TOO_MANY_SOUNDS = `A palette can list up to ${MAX_PALETTE_ITEMS} sounds.`;

export async function addPaletteItem(input: {
  trackId: string;
  category: string;
  name: string;
  required?: boolean;
  status?: string;
}): Promise<WorkflowResult> {
  const parsed = addPaletteItemSchema.safeParse(input);
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const { trackId, category, name, required, status } = parsed.data;

  try {
    if (!(await ownsTrack(trackId))) return { error: NOT_FOUND };
    const { count, next } = await paletteOrder(trackId);
    if (count >= MAX_PALETTE_ITEMS) return { error: TOO_MANY_SOUNDS };
    const { error } = await getServerSupabase().from("track_palette_items").insert({
      track_id: trackId,
      category,
      name,
      required: required ?? true,
      status: status ?? "missing",
      sort_order: next,
    });
    if (error) throw error;
  } catch (e) {
    return fail("[addPaletteItem]", e, "Could not add the sound. Please try again.");
  }

  revalidateTrackSurfaces(trackId);
  return OK;
}

/**
 * Lay down the usual sixteen elements on an empty palette — every one of
 * them missing, because the starter knows what a song tends to need and
 * nothing about what this one has. Refused once anything is listed.
 */
export async function addStarterPalette(trackId: string): Promise<WorkflowResult> {
  const id = z.string().uuid().safeParse(trackId);
  if (!id.success) return { error: "Invalid track id." };

  try {
    if (!(await ownsTrack(id.data))) return { error: NOT_FOUND };
    const { count } = await paletteOrder(id.data);
    if (count > 0) return { error: "This track already has a palette." };
    const { error } = await getServerSupabase()
      .from("track_palette_items")
      .insert(
        STARTER_PALETTE.map((item, index) => ({
          track_id: id.data,
          category: item.category,
          name: item.name,
          required: item.required,
          sort_order: index,
        })),
      );
    if (error) throw error;
  } catch (e) {
    return fail("[addStarterPalette]", e, "Could not add the palette. Please try again.");
  }

  revalidateTrackSurfaces(id.data);
  return OK;
}

/** Only the keys the caller passed are written. */
export async function updatePaletteItem(input: {
  trackId: string;
  itemId: string;
  name?: string;
  category?: string;
  required?: boolean;
  status?: string;
  source?: string;
}): Promise<WorkflowResult> {
  const parsed = updatePaletteItemSchema.safeParse(input);
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const { trackId, itemId, ...fields } = parsed.data;

  const patch: {
    name?: string;
    category?: string;
    required?: boolean;
    status?: string;
    source?: string;
  } = {};
  if (fields.name !== undefined) patch.name = fields.name;
  if (fields.category !== undefined) patch.category = fields.category;
  if (fields.required !== undefined) patch.required = fields.required;
  if (fields.status !== undefined) patch.status = fields.status;
  if (fields.source !== undefined) patch.source = fields.source;
  if (Object.keys(patch).length === 0) return OK;

  try {
    if (!(await ownsTrack(trackId))) return { error: NOT_FOUND };
    const { data, error } = await getServerSupabase()
      .from("track_palette_items")
      .update(patch)
      .eq("track_id", trackId)
      .eq("id", itemId)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!data) return { error: "That sound is no longer in the palette." };
  } catch (e) {
    return fail("[updatePaletteItem]", e, "Could not save the sound. Please try again.");
  }

  revalidateTrackSurfaces(trackId);
  return OK;
}

export async function deletePaletteItem(trackId: string, itemId: string): Promise<WorkflowResult> {
  const parsed = idPair.safeParse({ trackId, id: itemId });
  if (!parsed.success) return { error: "Invalid sound." };

  try {
    if (!(await ownsTrack(parsed.data.trackId))) return { error: NOT_FOUND };
    const { error } = await getServerSupabase()
      .from("track_palette_items")
      .delete()
      .eq("track_id", parsed.data.trackId)
      .eq("id", parsed.data.id);
    if (error) throw error;
  } catch (e) {
    return fail("[deletePaletteItem]", e, "Could not remove the sound. Please try again.");
  }

  revalidateTrackSurfaces(parsed.data.trackId);
  return OK;
}

/**
 * Insert a task unless an open one with the same wording is already on the
 * track. Pressing "make this a task" twice must not queue the work twice.
 * Returns whether a row was written.
 */
async function addTaskOnce(task: {
  trackId: string;
  description: string;
  category: "sound_design" | "arrangement";
  sectionId: string | null;
}): Promise<boolean> {
  const supabase = getServerSupabase();
  const existing = await supabase
    .from("actions")
    .select("id")
    .eq("track_id", task.trackId)
    .eq("description", task.description)
    .is("completed_at", null)
    .limit(1);
  if (existing.error) throw existing.error;
  if ((existing.data ?? []).length > 0) return false;

  const { error } = await supabase.from("actions").insert({
    track_id: task.trackId,
    owner_id: OWNER_ID,
    description: task.description,
    category: task.category,
    section_id: task.sectionId,
  });
  if (error) throw error;
  return true;
}

export type GapTaskResult = WorkflowResult & { created: boolean };

/** Turn a missing sound into a sound-design task at the bottom of the list. */
export async function createGapTask(trackId: string, itemId: string): Promise<GapTaskResult> {
  const parsed = idPair.safeParse({ trackId, id: itemId });
  if (!parsed.success) return { error: "Invalid sound.", created: false };

  try {
    if (!(await ownsTrack(parsed.data.trackId))) return { error: NOT_FOUND, created: false };
    const { data, error } = await getServerSupabase()
      .from("track_palette_items")
      .select("name, category, section_id")
      .eq("track_id", parsed.data.trackId)
      .eq("id", parsed.data.id)
      .maybeSingle();
    if (error) throw error;
    if (!data) return { error: "That sound is no longer in the palette.", created: false };
    const created = await addTaskOnce({
      trackId: parsed.data.trackId,
      description: gapTaskDescription(data),
      category: "sound_design",
      sectionId: data.section_id ?? null,
    });
    revalidateTrackSurfaces(parsed.data.trackId);
    return { error: null, created };
  } catch (e) {
    return {
      ...fail("[createGapTask]", e, "Could not create the task. Please try again."),
      created: false,
    };
  }
}

// ------------------------------------------------- section tasks & gaps ----

const sectionTaskSchema = z.object({
  trackId: z.string().uuid(),
  sectionId: z.string().uuid(),
  description: z.string().trim().min(1, "Say what needs doing.").max(300, "Keep the task to 300 characters."),
});

async function sectionExists(trackId: string, sectionId: string): Promise<boolean> {
  const { data, error } = await getServerSupabase()
    .from("track_sections")
    .select("id")
    .eq("track_id", trackId)
    .eq("id", sectionId)
    .maybeSingle();
  if (error) throw error;
  return data != null;
}

/** A task that belongs to one section of the arrangement. */
export async function addSectionTask(input: {
  trackId: string;
  sectionId: string;
  description: string;
}): Promise<WorkflowResult> {
  const parsed = sectionTaskSchema.safeParse(input);
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const { trackId, sectionId, description } = parsed.data;

  try {
    if (!(await ownsTrack(trackId))) return { error: NOT_FOUND };
    if (!(await sectionExists(trackId, sectionId))) return { error: "That section no longer exists." };
    await addTaskOnce({ trackId, description, category: "arrangement", sectionId });
  } catch (e) {
    return fail("[addSectionTask]", e, "Could not add the task. Please try again.");
  }

  revalidateTrackSurfaces(trackId);
  return OK;
}

const placeholderSchema = z.object({
  trackId: z.string().uuid(),
  sectionId: z.string().uuid(),
  category: addPaletteItemSchema.shape.category,
  name: addPaletteItemSchema.shape.name,
});

/**
 * "This section needs a sound I do not have." Records the gap in the palette
 * (tied to the section) and queues the sound-design task for it — so the
 * arranging can carry on with a placeholder instead of turning into a
 * sound-design session.
 */
export async function addSoundPlaceholder(input: {
  trackId: string;
  sectionId: string;
  category: string;
  name: string;
}): Promise<WorkflowResult> {
  const parsed = placeholderSchema.safeParse(input);
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const { trackId, sectionId, category, name } = parsed.data;

  try {
    if (!(await ownsTrack(trackId))) return { error: NOT_FOUND };
    if (!(await sectionExists(trackId, sectionId))) return { error: "That section no longer exists." };
    const { count, next } = await paletteOrder(trackId);
    if (count >= MAX_PALETTE_ITEMS) return { error: TOO_MANY_SOUNDS };
    const { error } = await getServerSupabase().from("track_palette_items").insert({
      track_id: trackId,
      category,
      name,
      required: true,
      status: "missing",
      section_id: sectionId,
      sort_order: next,
    });
    if (error) throw error;
    await addTaskOnce({
      trackId,
      description: gapTaskDescription({ name, category }),
      category: "sound_design",
      sectionId,
    });
  } catch (e) {
    return fail("[addSoundPlaceholder]", e, "Could not save the placeholder. Please try again.");
  }

  revalidateTrackSurfaces(trackId);
  return OK;
}

// ------------------------------------------------------------ reference ----

export async function setReferenceName(trackId: string, name: string): Promise<WorkflowResult> {
  const parsed = referenceNameSchema.safeParse({ trackId, name });
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  const { data, error } = await getServerSupabase()
    .from("tracks")
    .update({ reference_name: parsed.data.name || null })
    .eq("owner_id", OWNER_ID)
    .eq("id", parsed.data.trackId)
    .select("id")
    .maybeSingle();
  if (error) return fail("[setReferenceName]", error, "Could not save the reference. Please try again.");
  if (!data) return { error: NOT_FOUND };

  revalidateTrackSurfaces(parsed.data.trackId);
  return OK;
}

async function referenceOrder(trackId: string): Promise<{ count: number; next: number }> {
  const { data, error } = await getServerSupabase()
    .from("track_reference_sections")
    .select("sort_order")
    .eq("track_id", trackId);
  if (error) throw error;
  const rows = data ?? [];
  return {
    count: rows.length,
    next: rows.reduce((max, r) => Math.max(max, r.sort_order + 1), 0),
  };
}

export async function addReferenceSection(input: {
  trackId: string;
  name: string;
  bars?: number | null;
  energy?: number | null;
}): Promise<WorkflowResult> {
  const parsed = addReferenceSectionSchema.safeParse(input);
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const { trackId, name, bars, energy } = parsed.data;

  try {
    if (!(await ownsTrack(trackId))) return { error: NOT_FOUND };
    const { count, next } = await referenceOrder(trackId);
    if (count >= MAX_REFERENCE_SECTIONS) {
      return { error: `A reference can have up to ${MAX_REFERENCE_SECTIONS} sections.` };
    }
    const { error } = await getServerSupabase().from("track_reference_sections").insert({
      track_id: trackId,
      name,
      bars: bars ?? null,
      energy: energy ?? null,
      sort_order: next,
    });
    if (error) throw error;
  } catch (e) {
    return fail("[addReferenceSection]", e, "Could not add the section. Please try again.");
  }

  revalidateTrackSurfaces(trackId);
  return OK;
}

export async function updateReferenceSection(input: {
  trackId: string;
  sectionId: string;
  name?: string;
  bars?: number | null;
  energy?: number | null;
}): Promise<WorkflowResult> {
  const parsed = updateReferenceSectionSchema.safeParse(input);
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const { trackId, sectionId, name, bars, energy } = parsed.data;

  const patch: { name?: string; bars?: number | null; energy?: number | null } = {};
  if (name !== undefined) patch.name = name;
  if (bars !== undefined) patch.bars = bars;
  if (energy !== undefined) patch.energy = energy;
  if (Object.keys(patch).length === 0) return OK;

  try {
    if (!(await ownsTrack(trackId))) return { error: NOT_FOUND };
    const { data, error } = await getServerSupabase()
      .from("track_reference_sections")
      .update(patch)
      .eq("track_id", trackId)
      .eq("id", sectionId)
      .select("id")
      .maybeSingle();
    if (error) throw error;
    if (!data) return { error: "That section no longer exists." };
  } catch (e) {
    return fail("[updateReferenceSection]", e, "Could not save the section. Please try again.");
  }

  revalidateTrackSurfaces(trackId);
  return OK;
}

export async function deleteReferenceSection(
  trackId: string,
  sectionId: string,
): Promise<WorkflowResult> {
  const parsed = idPair.safeParse({ trackId, id: sectionId });
  if (!parsed.success) return { error: "Invalid section." };

  try {
    if (!(await ownsTrack(parsed.data.trackId))) return { error: NOT_FOUND };
    const { error } = await getServerSupabase()
      .from("track_reference_sections")
      .delete()
      .eq("track_id", parsed.data.trackId)
      .eq("id", parsed.data.id);
    if (error) throw error;
  } catch (e) {
    return fail("[deleteReferenceSection]", e, "Could not delete the section. Please try again.");
  }

  revalidateTrackSurfaces(parsed.data.trackId);
  return OK;
}

export type AddMissingResult = WorkflowResult & { added: number };

/**
 * Add the reference's sections the song does not have yet, as **not
 * arranged** placeholders, each slotted in where the reference has it. Pass
 * one reference section's id to add just that one.
 *
 * This is what lets a whole structure exist before any of it is written: the
 * placeholders are honest about being empty, and every one of them is a
 * section a later session can fill.
 */
export async function addMissingSections(
  trackId: string,
  referenceSectionId?: string,
): Promise<AddMissingResult> {
  const parsed = z
    .object({ trackId: z.string().uuid(), referenceSectionId: z.string().uuid().optional() })
    .safeParse({ trackId, referenceSectionId });
  if (!parsed.success) return { error: "Invalid section.", added: 0 };
  const supabase = getServerSupabase();

  try {
    if (!(await ownsTrack(parsed.data.trackId))) return { error: NOT_FOUND, added: 0 };
    const [songRes, refRes] = await Promise.all([
      supabase
        .from("track_sections")
        .select("id, name, bars, sort_order, created_at")
        .eq("track_id", parsed.data.trackId)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true }),
      supabase
        .from("track_reference_sections")
        .select("*")
        .eq("track_id", parsed.data.trackId)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true }),
    ]);
    if (songRes.error) throw songRes.error;
    if (refRes.error) throw refRes.error;

    // The running order: existing sections by id, new ones as rows to insert.
    type Slot = { id: string } | { name: string; bars: number | null };
    const order: Slot[] = (songRes.data ?? []).map((s) => ({ id: s.id }));
    const song = (songRes.data ?? []).map((s) => ({ name: s.name, bars: s.bars }));
    const reference = (refRes.data ?? []).map(referenceSectionFromRow);
    const { matches } = compareToReference(song, reference);

    // Positions are tracked in `order`, which grows as placeholders go in, so
    // each reference section remembers where its counterpart now sits.
    const position: (number | null)[] = [...matches];
    let added = 0;
    for (let i = 0; i < reference.length; i++) {
      if (position[i] != null) continue;
      if (parsed.data.referenceSectionId && reference[i].id !== parsed.data.referenceSectionId) {
        continue;
      }
      if (order.length >= MAX_SECTIONS) break;
      const at = insertionIndex(position, i);
      order.splice(at, 0, { name: reference[i].name, bars: reference[i].bars });
      for (let j = 0; j < position.length; j++) {
        const p = position[j];
        if (p != null && p >= at) position[j] = p + 1;
      }
      position[i] = at;
      added++;
    }
    if (added === 0) return { error: null, added: 0 };

    const inserts = order.flatMap((slot, index) =>
      "id" in slot
        ? []
        : [{ track_id: parsed.data.trackId, name: slot.name, bars: slot.bars, sort_order: index }],
    );
    const inserted = await supabase.from("track_sections").insert(inserts);
    if (inserted.error) throw inserted.error;
    const moved = await Promise.all(
      order.flatMap((slot, index) =>
        "id" in slot
          ? [
              supabase
                .from("track_sections")
                .update({ sort_order: index })
                .eq("track_id", parsed.data.trackId)
                .eq("id", slot.id),
            ]
          : [],
      ),
    );
    const failed = moved.find((r) => r.error);
    if (failed?.error) throw failed.error;

    revalidateTrackSurfaces(parsed.data.trackId);
    return { error: null, added };
  } catch (e) {
    return {
      ...fail("[addMissingSections]", e, "Could not add the sections. Please try again."),
      added: 0,
    };
  }
}
