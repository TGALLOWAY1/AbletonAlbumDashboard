import { z } from "zod";
import type { Database } from "@/lib/database.types";

/**
 * A track's sound palette: the musical elements it needs in order to be
 * arranged, and whether each one exists yet (migration 0041,
 * `track_palette_items`).
 *
 * The point is sufficiency, not completeness. A palette is "ready" when every
 * *required* element is there — enough material to arrange the whole song —
 * and optional enhancements never hold that up. A required element still
 * missing is a gap, and a gap is what a sound-design session is for.
 *
 * Categories are free text. Drums, Bass, Melodic and FX are the suggestions
 * the starter set uses; a song that needs "Foley" just has an item filed
 * under it.
 */
export type PaletteItemRow = Database["public"]["Tables"]["track_palette_items"]["Row"];

export const PALETTE_STATUSES = ["missing", "ready"] as const;
export type PaletteStatus = (typeof PALETTE_STATUSES)[number];

export const MAX_PALETTE_ITEMS = 64;
export const MAX_PALETTE_NAME_LENGTH = 60;
export const MAX_PALETTE_CATEGORY_LENGTH = 40;
export const MAX_PALETTE_SOURCE_LENGTH = 200;

export type PaletteItem = {
  id: string;
  category: string;
  name: string;
  required: boolean;
  status: PaletteStatus;
  /** Where it lives — "Serum · Glass Pad", a rack name, a sample folder. */
  source: string;
  /** The section it was found missing in, when it is an arranging placeholder. */
  sectionId: string | null;
};

export function paletteItemFromRow(row: PaletteItemRow): PaletteItem {
  return {
    id: row.id,
    category: row.category.trim() || "Other",
    name: row.name,
    required: row.required !== false,
    status: row.status === "ready" ? "ready" : "missing",
    source: row.source ?? "",
    sectionId: row.section_id ?? null,
  };
}

export const SUGGESTED_PALETTE_CATEGORIES = ["Drums", "Bass", "Melodic", "FX"] as const;

/**
 * A common shape to start from. Every element starts **missing** — the
 * starter says what a song like this usually needs, and claims nothing about
 * what this one already has.
 */
export const STARTER_PALETTE: readonly { category: string; name: string; required: boolean }[] = [
  { category: "Drums", name: "Kick", required: true },
  { category: "Drums", name: "Snare", required: true },
  { category: "Drums", name: "Percussion", required: true },
  { category: "Drums", name: "Fills", required: false },
  { category: "Bass", name: "Main", required: true },
  { category: "Bass", name: "Sub", required: true },
  { category: "Bass", name: "Response", required: false },
  { category: "Bass", name: "Sustain", required: false },
  { category: "Melodic", name: "Hook", required: true },
  { category: "Melodic", name: "Chords", required: true },
  { category: "Melodic", name: "Texture", required: false },
  { category: "Melodic", name: "Vocal", required: false },
  { category: "FX", name: "Riser", required: false },
  { category: "FX", name: "Impact", required: false },
  { category: "FX", name: "Sweep", required: false },
  { category: "FX", name: "Transition", required: false },
];

export type PaletteGroup = { category: string; items: PaletteItem[] };

/**
 * Items grouped by category, the suggested categories first in their usual
 * order and any others after them in the order they first appear. Category
 * names match case-insensitively so "drums" and "Drums" are one group.
 */
export function groupPalette(items: PaletteItem[]): PaletteGroup[] {
  const groups = new Map<string, PaletteGroup>();
  for (const item of items) {
    const key = item.category.toLowerCase();
    if (!groups.has(key)) groups.set(key, { category: item.category, items: [] });
    groups.get(key)!.items.push(item);
  }
  const rank = (category: string) => {
    const i = SUGGESTED_PALETTE_CATEGORIES.findIndex(
      (c) => c.toLowerCase() === category.toLowerCase(),
    );
    return i < 0 ? SUGGESTED_PALETTE_CATEGORIES.length : i;
  };
  return [...groups.values()]
    .map((group, index) => ({ group, index }))
    .sort((a, b) => rank(a.group.category) - rank(b.group.category) || a.index - b.index)
    .map(({ group }) => group);
}

export type PaletteReadiness = {
  total: number;
  required: number;
  requiredReady: number;
  optional: number;
  optionalReady: number;
  /** Required elements still missing, in palette order. */
  gaps: PaletteItem[];
  /** Every required element is there. False for an empty palette. */
  ready: boolean;
};

export function paletteReadiness(items: PaletteItem[]): PaletteReadiness {
  const required = items.filter((i) => i.required);
  const optional = items.filter((i) => !i.required);
  const gaps = required.filter((i) => i.status === "missing");
  return {
    total: items.length,
    required: required.length,
    requiredReady: required.length - gaps.length,
    optional: optional.length,
    optionalReady: optional.filter((i) => i.status === "ready").length,
    gaps,
    ready: required.length > 0 && gaps.length === 0,
  };
}

/** "5 of 7 required sounds ready", or what to say when there is nothing to count. */
export function readinessText(readiness: PaletteReadiness): string {
  if (readiness.total === 0) return "No palette yet";
  if (readiness.required === 0) return "No required sounds listed";
  return `${readiness.requiredReady} of ${readiness.required} required ${
    readiness.required === 1 ? "sound" : "sounds"
  } ready`;
}

/** The task a gap becomes: "Create kick (Drums)". */
export function gapTaskDescription(item: Pick<PaletteItem, "name" | "category">): string {
  return `Create ${item.name} (${item.category})`;
}

// ------------------------------------------------------------- schemas ----

const nameSchema = z
  .string()
  .trim()
  .min(1, "Name the sound.")
  .max(MAX_PALETTE_NAME_LENGTH, `Keep the name to ${MAX_PALETTE_NAME_LENGTH} characters.`);

const categorySchema = z
  .string()
  .trim()
  .min(1, "Give it a category.")
  .max(MAX_PALETTE_CATEGORY_LENGTH, `Keep the category to ${MAX_PALETTE_CATEGORY_LENGTH} characters.`);

export const addPaletteItemSchema = z.object({
  trackId: z.string().uuid(),
  category: categorySchema,
  name: nameSchema,
  required: z.boolean().optional(),
  status: z.enum(PALETTE_STATUSES).optional(),
  sectionId: z.string().uuid().nullable().optional(),
});

export const updatePaletteItemSchema = z.object({
  trackId: z.string().uuid(),
  itemId: z.string().uuid(),
  name: nameSchema.optional(),
  category: categorySchema.optional(),
  required: z.boolean().optional(),
  status: z.enum(PALETTE_STATUSES).optional(),
  source: z
    .string()
    .trim()
    .max(MAX_PALETTE_SOURCE_LENGTH, `Keep the note to ${MAX_PALETTE_SOURCE_LENGTH} characters.`)
    .optional(),
});
