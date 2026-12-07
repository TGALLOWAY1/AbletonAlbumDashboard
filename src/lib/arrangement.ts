import { z } from "zod";
import type { Database } from "@/lib/database.types";

/**
 * A song's own arrangement: its sections in order, how long each is, and
 * where each one stands (migration 0040, `track_sections`).
 *
 * This is the *track's* structure — what is in the project now — and never a
 * reference track's. A reference is a blueprint that lives in the arrangement
 * workspace; the map printed in the Current Track card is only ever these
 * rows.
 */
export type TrackSectionRow = Database["public"]["Tables"]["track_sections"]["Row"];

export const SECTION_STATUSES = [
  "not_arranged",
  "needs_work",
  "issue",
  "established",
] as const;
export type SectionStatus = (typeof SECTION_STATUSES)[number];

export const SECTION_STATUS_LABELS: Record<SectionStatus, string> = {
  not_arranged: "Not arranged",
  needs_work: "Needs work",
  issue: "Issue",
  established: "Established",
};

/** Lower-case, for the line under a section's name: "8 bars · needs work". */
export const SECTION_STATUS_PHRASES: Record<SectionStatus, string> = {
  not_arranged: "not arranged",
  needs_work: "needs work",
  issue: "issue",
  established: "established",
};

/**
 * Chip colours, as whole class strings (Tailwind only emits what it can read
 * entire). Green / amber / red / grey, each with its own text colour so the
 * status never rests on hue alone — the phrase is always printed too.
 */
export const SECTION_STATUS_CLASSES: Record<SectionStatus, string> = {
  established: "bg-primary/15 text-foreground border-primary/25",
  needs_work: "bg-warning/20 text-foreground border-warning/35",
  issue: "bg-danger/15 text-foreground border-danger/30",
  not_arranged: "bg-surface-2 text-muted-foreground border-border",
};

export const SECTION_STATUS_DOT_CLASSES: Record<SectionStatus, string> = {
  established: "bg-primary",
  needs_work: "bg-warning",
  issue: "bg-danger",
  not_arranged: "bg-muted-foreground/40",
};

export const MAX_SECTIONS = 32;
export const MAX_SECTION_NAME_LENGTH = 60;
export const MAX_SECTION_BARS = 999;

export function toSectionStatus(value: string | null | undefined): SectionStatus {
  return (SECTION_STATUSES as readonly string[]).includes(value ?? "")
    ? (value as SectionStatus)
    : "not_arranged";
}

/** One section as every surface draws it. */
export type TrackSection = {
  id: string;
  name: string;
  /** Null when the length is not known yet — never zero. */
  bars: number | null;
  status: SectionStatus;
  notes: string;
};

export function sectionFromRow(row: TrackSectionRow): TrackSection {
  return {
    id: row.id,
    name: row.name,
    bars: row.bars != null && row.bars > 0 ? row.bars : null,
    status: toSectionStatus(row.status),
    notes: row.notes ?? "",
  };
}

/** "8 bars · needs work", or just the status when the length is unknown. */
export function sectionCaption(section: Pick<TrackSection, "bars" | "status">): string {
  const phrase = SECTION_STATUS_PHRASES[section.status];
  if (section.bars == null) return phrase;
  return `${section.bars} ${section.bars === 1 ? "bar" : "bars"} · ${phrase}`;
}

/** Sections that still need something — everything not established. */
export function unsettledSections<T extends Pick<TrackSection, "status">>(sections: T[]): T[] {
  return sections.filter((s) => s.status !== "established");
}

export type ArrangementSummary = {
  total: number;
  established: number;
  needsWork: number;
  issues: number;
  notArranged: number;
  /** Sum of the known lengths; null when no section has one. */
  bars: number | null;
};

export function summarizeArrangement(
  sections: Pick<TrackSection, "status" | "bars">[],
): ArrangementSummary {
  const count = (status: SectionStatus) =>
    sections.filter((s) => s.status === status).length;
  const known = sections.filter((s) => s.bars != null);
  return {
    total: sections.length,
    established: count("established"),
    needsWork: count("needs_work"),
    issues: count("issue"),
    notArranged: count("not_arranged"),
    bars: known.length > 0 ? known.reduce((sum, s) => sum + (s.bars ?? 0), 0) : null,
  };
}

/**
 * Is there a playable intro-to-outro draft? That is the Arrangement
 * milestone's definition of done: every section exists in some form. A
 * section that "needs work" or has an "issue" is still arranged — those are
 * refinement's business.
 */
export function hasPlayableStructure(sections: Pick<TrackSection, "status">[]): boolean {
  return sections.length > 0 && sections.every((s) => s.status !== "not_arranged");
}

/** A starting structure offered on an empty arrangement — names only. */
export const STARTER_SECTIONS: readonly { name: string; bars: number }[] = [
  { name: "Intro", bars: 8 },
  { name: "Build", bars: 8 },
  { name: "A", bars: 16 },
  { name: "Break", bars: 8 },
  { name: "B", bars: 16 },
  { name: "Outro", bars: 8 },
];

// ------------------------------------------------------------- schemas ----
// Here rather than beside the actions because "use server" modules may only
// export async functions, and the tests import these directly.

const nameSchema = z
  .string()
  .trim()
  .min(1, "Give the section a name.")
  .max(MAX_SECTION_NAME_LENGTH, `Keep the name to ${MAX_SECTION_NAME_LENGTH} characters.`);

const barsSchema = z
  .number("Bars is a whole number.")
  .int("Bars is a whole number.")
  .min(1, "A section is at least one bar.")
  .max(MAX_SECTION_BARS, "That is longer than a section should be.")
  .nullable();

export const addSectionSchema = z.object({
  trackId: z.string().uuid(),
  name: nameSchema,
  bars: barsSchema.optional(),
  status: z.enum(SECTION_STATUSES).optional(),
});

export const updateSectionSchema = z.object({
  trackId: z.string().uuid(),
  sectionId: z.string().uuid(),
  name: nameSchema.optional(),
  bars: barsSchema.optional(),
  status: z.enum(SECTION_STATUSES).optional(),
  notes: z.string().max(2000, "Keep the note under 2000 characters.").optional(),
});

export const reorderSectionsSchema = z.object({
  trackId: z.string().uuid(),
  orderedIds: z.array(z.string().uuid()).min(1).max(MAX_SECTIONS),
});
