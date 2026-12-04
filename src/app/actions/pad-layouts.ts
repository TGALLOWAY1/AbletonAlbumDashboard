"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getServerSupabase } from "@/lib/supabase/server";
import { logSupabaseError } from "@/lib/supabase/log-error";
import { OWNER_ID } from "@/lib/owner";
import {
  MIGRATION_0039_MISSING_MESSAGE,
  isMissingTable,
} from "@/lib/migration-errors";
import type { Json } from "@/lib/database.types";
import {
  MAX_PAD_LAYOUTS,
  padLayoutNameSchema,
  readPadLayout,
} from "@/lib/pad-layout/layout";

/**
 * Writes for saved pad layouts (migration 0039).
 *
 * The same contract as the dashboard-layout actions: every action returns
 * `{ error }` instead of throwing (a thrown server-action error is redacted
 * in production), the document is sanitized by the same `readPadLayout` that
 * guards reads, and a save is conditional on the revision it was based on so
 * a stale tab cannot silently put back what another one changed.
 */

export type PadLayoutActionResult = {
  error?: string;
  id?: string;
  /** The row's new revision after a successful save. */
  updatedAt?: string;
  /** Refused because the layout changed since the caller read it. */
  conflict?: boolean;
};

const idSchema = z.string().uuid();
const PATH = "/pad-layouts";

function failure(label: string, error: unknown, fallback: string): PadLayoutActionResult {
  if (isMissingTable(error)) return { error: MIGRATION_0039_MISSING_MESSAGE };
  logSupabaseError(label, error);
  return { error: fallback };
}

/**
 * Save a layout. `id: null` is a layout that has no row yet (a new one, a
 * duplicate, an import): it is inserted. Otherwise the row is updated in
 * place, but only if it is still at `expectedUpdatedAt` — unless `force`,
 * which is the user's answer "save mine anyway".
 */
export async function savePadLayout(input: {
  id: string | null;
  name: string;
  layout: unknown;
  expectedUpdatedAt: string | null;
  force?: boolean;
}): Promise<PadLayoutActionResult> {
  const read = readPadLayout(input.layout);
  if (read.fallback) return { error: "That layout could not be read. Reload and try again." };
  const name = padLayoutNameSchema.safeParse(input.name);
  if (!name.success) return { error: name.error.issues[0].message };
  const layout = read.layout as unknown as Json;
  const updatedAt = new Date().toISOString();

  try {
    const supabase = getServerSupabase();

    if (input.id === null) {
      const existing = await supabase
        .from("pad_layouts")
        .select("id", { count: "exact", head: true })
        .eq("owner_id", OWNER_ID);
      if (existing.error) {
        return failure("savePadLayout", existing.error, "Could not save the layout. Try again.");
      }
      const count = existing.count ?? 0;
      if (count >= MAX_PAD_LAYOUTS) {
        return { error: `You can keep up to ${MAX_PAD_LAYOUTS} pad layouts. Delete one first.` };
      }
      const { data, error } = await supabase
        .from("pad_layouts")
        .insert({
          owner_id: OWNER_ID,
          name: name.data,
          layout,
          sort_order: count,
          updated_at: updatedAt,
        })
        .select("id, updated_at")
        .single();
      if (error) {
        return failure("savePadLayout", error, "Could not save the layout. Try again.");
      }
      revalidatePath(PATH);
      return { id: data.id, updatedAt: data.updated_at };
    }

    if (!idSchema.safeParse(input.id).success) return { error: "Unknown layout." };
    let update = supabase
      .from("pad_layouts")
      .update({ name: name.data, layout, updated_at: updatedAt })
      .eq("id", input.id)
      .eq("owner_id", OWNER_ID);
    if (!input.force && input.expectedUpdatedAt) {
      update = update.eq("updated_at", input.expectedUpdatedAt);
    }
    const { data, error } = await update.select("id, updated_at");
    if (error) {
      return failure("savePadLayout", error, "Could not save the layout. Try again.");
    }
    if (data && data.length > 0) {
      revalidatePath(PATH);
      return { id: input.id, updatedAt: data[0].updated_at };
    }

    // Nothing matched: the row is gone, or it moved on from the revision this
    // save was based on. Only the second can be retried.
    const current = await supabase
      .from("pad_layouts")
      .select("id")
      .eq("id", input.id)
      .eq("owner_id", OWNER_ID);
    if (current.error) {
      return failure("savePadLayout", current.error, "Could not save the layout. Try again.");
    }
    if (!current.data || current.data.length === 0) {
      return {
        error:
          "This layout was deleted somewhere else. Duplicate it to keep your changes as a new layout.",
      };
    }
    return {
      conflict: true,
      error:
        "This layout was changed somewhere else — another tab or another device — " +
        "since you opened it, so your changes were not saved.",
    };
  } catch (e) {
    return failure("savePadLayout", e, "Could not save the layout. Try again.");
  }
}

export async function deletePadLayout(input: {
  id: string;
}): Promise<PadLayoutActionResult> {
  if (!idSchema.safeParse(input.id).success) return { error: "Unknown layout." };
  try {
    const { error } = await getServerSupabase()
      .from("pad_layouts")
      .delete()
      .eq("id", input.id)
      .eq("owner_id", OWNER_ID);
    if (error) {
      return failure("deletePadLayout", error, "Could not delete the layout. Try again.");
    }
  } catch (e) {
    return failure("deletePadLayout", e, "Could not delete the layout. Try again.");
  }
  revalidatePath(PATH);
  return {};
}
