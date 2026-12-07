import { z } from "zod";
import type { Database } from "@/lib/database.types";
import { MAX_SECTIONS, type TrackSection } from "@/lib/arrangement";

/**
 * A reference track's structure, kept as a blueprint (migration 0041,
 * `track_reference_sections`).
 *
 * It answers "how is a song like this usually laid out" — how long the intro
 * runs, where the energy lifts — and is compared against the song's own
 * sections loosely: by name, and only to point out what is not there yet. A
 * section that is longer or shorter than the reference's is reported as a
 * fact, never as an error. The reference lives in the arrangement workspace
 * and nowhere else; it never appears in the dashboard's arrangement map.
 */
export type ReferenceSectionRow =
  Database["public"]["Tables"]["track_reference_sections"]["Row"];

export type ReferenceSection = {
  id: string;
  name: string;
  bars: number | null;
  /** 1 (sparse) to 5 (peak), or null when not noted. */
  energy: number | null;
  notes: string;
};

export function referenceSectionFromRow(row: ReferenceSectionRow): ReferenceSection {
  return {
    id: row.id,
    name: row.name,
    bars: row.bars != null && row.bars > 0 ? row.bars : null,
    energy: row.energy != null && row.energy >= 1 && row.energy <= 5 ? row.energy : null,
    notes: row.notes ?? "",
  };
}

export const ENERGY_LABELS: Record<number, string> = {
  1: "Sparse",
  2: "Low",
  3: "Medium",
  4: "High",
  5: "Peak",
};

function key(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

export type ReferenceComparison = {
  /**
   * One entry per reference section, in order: the index of the song section
   * it was matched to, or null when the song has no such section.
   */
  matches: (number | null)[];
  /** Reference sections the song has no section named for, in order. */
  missing: ReferenceSection[];
  /** Sections in both whose lengths are known and differ. */
  lengthDiffs: { name: string; bars: number; referenceBars: number }[];
  /** Sum of the reference's known lengths; null when none is known. */
  referenceBars: number | null;
};

/**
 * What the reference has that the song does not. Matching is by name only,
 * ignoring case and spacing; a repeated name ("Drop", "Drop") is matched as
 * many times as the song has it, so a song with one Drop against a reference
 * with two is missing one.
 */
export function compareToReference(
  sections: Pick<TrackSection, "name" | "bars">[],
  reference: ReferenceSection[],
): ReferenceComparison {
  const available = new Map<string, number[]>();
  sections.forEach((section, index) => {
    const k = key(section.name);
    if (!available.has(k)) available.set(k, []);
    available.get(k)!.push(index);
  });

  const matches: (number | null)[] = [];
  const missing: ReferenceSection[] = [];
  const lengthDiffs: ReferenceComparison["lengthDiffs"] = [];
  for (const ref of reference) {
    const index = available.get(key(ref.name))?.shift();
    if (index === undefined) {
      matches.push(null);
      missing.push(ref);
      continue;
    }
    matches.push(index);
    const match = sections[index];
    if (match.bars != null && ref.bars != null && match.bars !== ref.bars) {
      lengthDiffs.push({ name: match.name, bars: match.bars, referenceBars: ref.bars });
    }
  }

  const known = reference.filter((r) => r.bars != null);
  return {
    matches,
    missing,
    lengthDiffs,
    referenceBars: known.length > 0 ? known.reduce((sum, r) => sum + (r.bars ?? 0), 0) : null,
  };
}

/**
 * Where in the song a missing reference section belongs: straight after the
 * song section matched to the nearest earlier reference section, or at the
 * top when nothing before it matched. So a missing "Build" lands between the
 * song's Verse and Drop rather than at the end of the list.
 */
export function insertionIndex(matches: (number | null)[], referenceIndex: number): number {
  for (let i = referenceIndex - 1; i >= 0; i--) {
    const match = matches[i];
    if (match != null) return match + 1;
  }
  return 0;
}

// ------------------------------------------------------------- schemas ----

const barsSchema = z
  .number("Bars is a whole number.")
  .int("Bars is a whole number.")
  .min(1, "A section is at least one bar.")
  .max(999, "That is longer than a section should be.")
  .nullable();

export const addReferenceSectionSchema = z.object({
  trackId: z.string().uuid(),
  name: z.string().trim().min(1, "Give the section a name.").max(60, "Keep the name to 60 characters."),
  bars: barsSchema.optional(),
  energy: z.number().int().min(1).max(5).nullable().optional(),
});

export const updateReferenceSectionSchema = z.object({
  trackId: z.string().uuid(),
  sectionId: z.string().uuid(),
  name: z.string().trim().min(1, "Give the section a name.").max(60, "Keep the name to 60 characters.").optional(),
  bars: barsSchema.optional(),
  energy: z.number().int().min(1).max(5).nullable().optional(),
});

export const referenceNameSchema = z.object({
  trackId: z.string().uuid(),
  name: z.string().trim().max(120, "Keep the reference's name to 120 characters."),
});

export const MAX_REFERENCE_SECTIONS = MAX_SECTIONS;
