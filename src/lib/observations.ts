import { z } from "zod";
import type { Database } from "@/lib/database.types";
import type { TrackSection } from "@/lib/arrangement";
import type { MilestoneKey } from "@/lib/milestones";

/**
 * Listening observations (migration 0042, `track_observations`): one thing
 * noticed while a bounce was playing — a moment, a tag, an optional note —
 * and everything that follows from one being pure: what the tags are, which
 * section a moment falls in, how several observations become one task.
 *
 * An observation is not a task. It is the raw note of having heard
 * something, and most of the point of this file is the step in between:
 * the user reviews what they captured and decides, one or several at a time,
 * what is worth doing. Nothing here turns an observation into work by
 * itself.
 */
export type ObservationRow = Database["public"]["Tables"]["track_observations"]["Row"];

// ------------------------------------------------------------ vocabulary ----

export const OBSERVATION_CATEGORIES = [
  "fills",
  "transitions",
  "flow",
  "variation",
  "energy",
  "layering",
  "groove",
  "arrangement",
  "sound_design",
  "mixing",
  "positive",
  "note",
] as const;
export type ObservationCategory = (typeof OBSERVATION_CATEGORIES)[number];

type CategoryInfo = {
  label: string;
  /** The capture buttons this category offers, most common first. */
  tags: readonly string[];
  /** The milestone a task made from it is filed under. */
  stage: MilestoneKey;
  /** Whole class strings: a dot for the marker pin, a tint for the chip. */
  dot: string;
  chip: string;
};

/**
 * The eleven kinds of thing a listener notices, plus `note` for one typed
 * freehand with no tag. `positive` is deliberately among them: a moment that
 * works is worth marking as much as one that does not, or the review of a
 * song reads as nothing but faults.
 *
 * `category` is free text in the database (no check constraint), so a value
 * this list does not know reads as `note` rather than failing — see
 * `toObservationCategory`.
 */
export const OBSERVATION_CATEGORY_INFO: Record<ObservationCategory, CategoryInfo> = {
  fills: {
    label: "Fills",
    tags: ["Add fill", "Drum fill", "Bass fill", "Rhythmic fill"],
    stage: "refinement",
    dot: "bg-sky-500",
    chip: "border-sky-200 bg-sky-50",
  },
  transitions: {
    label: "Transitions",
    tags: ["Improve transition", "Add riser", "Add impact", "Add sweep", "Add silence", "Add buildup"],
    stage: "refinement",
    dot: "bg-violet-500",
    chip: "border-violet-200 bg-violet-50",
  },
  flow: {
    label: "Flow",
    tags: ["Improve flow", "Awkward transition", "Abrupt change", "Section drags"],
    stage: "refinement",
    dot: "bg-indigo-500",
    chip: "border-indigo-200 bg-indigo-50",
  },
  variation: {
    label: "Variation",
    tags: ["Add variation", "Change rhythm", "Alternate bass", "Add modulation", "Reduce repetition"],
    stage: "refinement",
    dot: "bg-amber-500",
    chip: "border-amber-200 bg-amber-50",
  },
  energy: {
    label: "Energy",
    tags: ["More energy", "Add contrast", "Add tension", "Add release"],
    stage: "refinement",
    dot: "bg-orange-500",
    chip: "border-orange-200 bg-orange-50",
  },
  layering: {
    label: "Layering",
    tags: ["Add percussion", "Add texture", "Add harmony", "Remove a layer"],
    stage: "refinement",
    dot: "bg-teal-500",
    chip: "border-teal-200 bg-teal-50",
  },
  groove: {
    label: "Groove",
    tags: ["Improve swing", "Add syncopation", "Fix drum pattern", "Adjust accents"],
    stage: "refinement",
    dot: "bg-cyan-500",
    chip: "border-cyan-200 bg-cyan-50",
  },
  arrangement: {
    label: "Arrangement",
    tags: ["Shorten", "Extend", "Introduce element", "Remove element"],
    stage: "arrangement",
    dot: "bg-fuchsia-500",
    chip: "border-fuchsia-200 bg-fuchsia-50",
  },
  sound_design: {
    label: "Sound design",
    tags: ["Replace sound", "Add transient", "Create variation"],
    stage: "sound_design",
    dot: "bg-pink-500",
    chip: "border-pink-200 bg-pink-50",
  },
  mixing: {
    label: "Mixing",
    tags: ["Frequency conflict", "Fix dynamics", "Stereo issue", "Level balance"],
    stage: "mixing",
    dot: "bg-rose-500",
    chip: "border-rose-200 bg-rose-50",
  },
  positive: {
    label: "Positive",
    tags: ["Great moment", "Preserve this", "Reuse this pattern"],
    stage: "refinement",
    dot: "bg-emerald-500",
    chip: "border-emerald-200 bg-emerald-50",
  },
  note: {
    label: "Note",
    tags: [],
    stage: "refinement",
    dot: "bg-slate-400",
    chip: "border-border bg-surface-2",
  },
};

/** The categories a capture button can belong to — every one but `note`. */
export const TAG_CATEGORIES = OBSERVATION_CATEGORIES.filter(
  (c): c is Exclude<ObservationCategory, "note"> => c !== "note",
);

export function toObservationCategory(value: string | null | undefined): ObservationCategory {
  return (OBSERVATION_CATEGORIES as readonly string[]).includes(value ?? "")
    ? (value as ObservationCategory)
    : "note";
}

export type QuickTag = { category: ObservationCategory; label: string };

/**
 * The capture row a new user gets: one button from each of the five things
 * most often heard, and one for what is already good. Everything else is a
 * tap away under "More" — the primary row has to stay small enough to hit
 * without looking, because the song is still playing.
 */
export const DEFAULT_QUICK_TAGS: readonly QuickTag[] = [
  { category: "fills", label: "Add fill" },
  { category: "transitions", label: "Improve transition" },
  { category: "flow", label: "Improve flow" },
  { category: "variation", label: "Add variation" },
  { category: "energy", label: "More energy" },
  { category: "positive", label: "Great moment" },
];

export const MAX_QUICK_TAGS = 8;
export const MAX_TAG_LABEL_LENGTH = 60;
export const MAX_OBSERVATION_NOTE_LENGTH = 500;

/** Stored quick tags as the capture row uses them; none stored is the defaults. */
export function readQuickTags(
  rows: readonly { category: string; label: string }[] | null | undefined,
): QuickTag[] {
  const seen = new Set<string>();
  const tags: QuickTag[] = [];
  for (const row of rows ?? []) {
    const label = row.label.trim();
    const key = label.toLowerCase();
    if (!label || seen.has(key)) continue;
    seen.add(key);
    tags.push({ category: toObservationCategory(row.category), label });
    if (tags.length >= MAX_QUICK_TAGS) break;
  }
  return tags.length > 0 ? tags : [...DEFAULT_QUICK_TAGS];
}

export function sameQuickTags(a: readonly QuickTag[], b: readonly QuickTag[]): boolean {
  return (
    a.length === b.length &&
    a.every((tag, i) => tag.category === b[i].category && tag.label === b[i].label)
  );
}

// ---------------------------------------------------------- observations ----

export const OBSERVATION_STATUSES = ["open", "kept", "deferred", "dismissed", "done"] as const;
export type ObservationStatus = (typeof OBSERVATION_STATUSES)[number];

export const OBSERVATION_STATUS_LABELS: Record<ObservationStatus, string> = {
  open: "Open",
  kept: "Kept",
  deferred: "Deferred",
  dismissed: "Dismissed",
  done: "Done",
};

export function toObservationStatus(value: string | null | undefined): ObservationStatus {
  return (OBSERVATION_STATUSES as readonly string[]).includes(value ?? "")
    ? (value as ObservationStatus)
    : "open";
}

/** One observation as every surface draws it. */
export type Observation = {
  id: string;
  trackId: string;
  versionId: string | null;
  /** The bounce's name when this was captured — survives the bounce. */
  versionLabel: string;
  /** Seconds into that bounce. Null for a note not tied to a moment. */
  timeSeconds: number | null;
  sectionId: string | null;
  /** The section's name at capture — survives a rename or a removal. */
  sectionName: string;
  category: ObservationCategory;
  label: string;
  note: string;
  status: ObservationStatus;
  /** The task this was folded into, if any. */
  actionId: string | null;
  createdAt: string;
};

export function observationFromRow(row: ObservationRow): Observation {
  const time = row.time_seconds == null ? null : Number(row.time_seconds);
  return {
    id: row.id,
    trackId: row.track_id,
    versionId: row.version_id,
    versionLabel: row.version_label ?? "",
    timeSeconds: time != null && Number.isFinite(time) && time >= 0 ? time : null,
    sectionId: row.section_id,
    sectionName: row.section_name ?? "",
    category: toObservationCategory(row.category),
    label: row.label,
    note: row.note ?? "",
    status: toObservationStatus(row.status),
    actionId: row.action_id,
    createdAt: row.created_at,
  };
}

/**
 * Still waiting on a decision: open, and not yet part of a task. This is the
 * number every "outstanding observations" figure counts — an observation
 * that became a task is the task list's business from then on.
 */
export function isPending(o: Pick<Observation, "status" | "actionId">): boolean {
  return o.status === "open" && o.actionId == null;
}

export function pendingObservations<T extends Pick<Observation, "status" | "actionId">>(
  list: readonly T[],
): T[] {
  return list.filter(isPending);
}

/** "1:24" — and "—" for an observation with no moment. */
export function formatTimestamp(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return "—";
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = s.toString().padStart(2, "0");
  return h > 0 ? `${h}:${m.toString().padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** By moment, then by when it was written; notes with no moment last. */
export function sortByTime<T extends Pick<Observation, "timeSeconds" | "createdAt">>(
  list: readonly T[],
): T[] {
  return [...list].sort((a, b) => {
    if (a.timeSeconds == null && b.timeSeconds == null) {
      return a.createdAt.localeCompare(b.createdAt);
    }
    if (a.timeSeconds == null) return 1;
    if (b.timeSeconds == null) return -1;
    return a.timeSeconds - b.timeSeconds || a.createdAt.localeCompare(b.createdAt);
  });
}

// ------------------------------------------------- sections on a timeline ----

export type SectionSpan = {
  sectionId: string;
  name: string;
  status: TrackSection["status"];
  start: number;
  end: number;
};

export type SectionTimeline = {
  spans: SectionSpan[];
  /**
   * How the bars were turned into seconds. `tempo`: from the track's BPM,
   * assuming four beats to the bar. `proportional`: no BPM, so the bounce's
   * length was shared out by bar count — right when the bounce is the whole
   * arrangement at one tempo, and the page says that it is an estimate.
   */
  basis: "tempo" | "proportional";
};

/**
 * Lay a song's sections along its bounce, so a moment can be named by the
 * section it falls in.
 *
 * Returns null whenever that cannot be done honestly: no sections, a section
 * whose length is not known, or no duration to place them in. A guess here
 * would be worse than nothing — it would attach "Drop A" to an observation
 * that was really about the break — so with no timeline the user picks the
 * section, or leaves it off.
 */
export function sectionTimeline(
  sections: readonly TrackSection[],
  durationSeconds: number | null | undefined,
  bpm: number | null | undefined,
): SectionTimeline | null {
  if (sections.length === 0) return null;
  if (durationSeconds == null || !Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    return null;
  }
  if (sections.some((s) => s.bars == null || s.bars <= 0)) return null;
  const totalBars = sections.reduce((sum, s) => sum + (s.bars ?? 0), 0);
  if (totalBars <= 0) return null;

  const tempo = bpm != null && Number.isFinite(bpm) && bpm >= 20 && bpm <= 400;
  const secondsPerBar = tempo ? 240 / bpm : durationSeconds / totalBars;

  const spans: SectionSpan[] = [];
  let at = 0;
  for (const section of sections) {
    const start = at;
    at += (section.bars ?? 0) * secondsPerBar;
    if (start >= durationSeconds) break;
    spans.push({
      sectionId: section.id,
      name: section.name,
      status: section.status,
      start,
      end: Math.min(at, durationSeconds),
    });
  }
  return spans.length > 0 ? { spans, basis: tempo ? "tempo" : "proportional" } : null;
}

/** The section playing at `seconds`, or null past the last one (a tail). */
export function sectionAt(
  timeline: SectionTimeline | null,
  seconds: number | null | undefined,
): SectionSpan | null {
  if (!timeline || seconds == null || !Number.isFinite(seconds)) return null;
  return timeline.spans.find((s) => seconds >= s.start && seconds < s.end) ?? null;
}

// -------------------------------------------------------------- grouping ----

export type ObservationGroup = {
  key: string;
  label: string;
  observations: Observation[];
};

/**
 * Observations gathered for review. By `category` in the vocabulary's own
 * order; by `section` in the order the sections first appear in time, with
 * the ones that fall in no section last. Within a group, by moment.
 */
export function groupObservations(
  list: readonly Observation[],
  by: "category" | "section",
): ObservationGroup[] {
  const sorted = sortByTime(list);
  const groups = new Map<string, ObservationGroup>();
  for (const o of sorted) {
    const key = by === "category" ? o.category : o.sectionName.trim().toLowerCase() || "";
    const label =
      by === "category"
        ? OBSERVATION_CATEGORY_INFO[o.category].label
        : o.sectionName.trim() || "No section";
    const group = groups.get(key) ?? { key, label, observations: [] };
    group.observations.push(o);
    groups.set(key, group);
  }
  const all = [...groups.values()];
  if (by === "category") {
    return all.sort(
      (a, b) =>
        OBSERVATION_CATEGORIES.indexOf(a.key as ObservationCategory) -
        OBSERVATION_CATEGORIES.indexOf(b.key as ObservationCategory),
    );
  }
  return [...all.filter((g) => g.key !== ""), ...all.filter((g) => g.key === "")];
}

// ----------------------------------------------------- observations → task ----

export const MAX_TASK_DESCRIPTION_LENGTH = 300;
const MAX_TIMES_IN_DESCRIPTION = 4;

function timesText(observations: readonly Observation[]): string {
  const times = observations
    .map((o) => o.timeSeconds)
    .filter((t): t is number => t != null)
    .sort((a, b) => a - b)
    .map(formatTimestamp);
  if (times.length === 0) return "";
  const shown = times.slice(0, MAX_TIMES_IN_DESCRIPTION).join(", ");
  const extra = times.length - MAX_TIMES_IN_DESCRIPTION;
  return extra > 0 ? `${shown} +${extra} more` : shown;
}

/**
 * The description offered for a task made from these observations — a
 * suggestion the user edits before saving, not something written for them.
 *
 * One observation reads as itself ("Add fill — snare roll into the drop
 * (1:24, Drop A)"). Several under one tag keep the tag ("Add fill at 0:24,
 * 1:36"); several in one category use the category ("Transitions at 0:47,
 * 2:08"); a mixed bag says only that ("Improvements at …"). The timestamps
 * in the text are a convenience: the links back to the moments are the
 * observations themselves, which stay attached to the task.
 */
export function suggestTaskDescription(observations: readonly Observation[]): string {
  if (observations.length === 0) return "";
  const times = timesText(observations);
  let text: string;

  if (observations.length === 1) {
    const [o] = observations;
    const head = o.category === "note" && o.note.trim() ? o.note.trim() : o.label;
    const tail = o.category !== "note" && o.note.trim() ? ` — ${o.note.trim()}` : "";
    const where = [times, o.sectionName.trim()].filter(Boolean).join(", ");
    text = `${head}${tail}${where ? ` (${where})` : ""}`;
  } else {
    const labels = new Set(observations.map((o) => o.label.toLowerCase()));
    const categories = new Set(observations.map((o) => o.category));
    const head =
      labels.size === 1
        ? observations[0].label
        : categories.size === 1
          ? OBSERVATION_CATEGORY_INFO[observations[0].category].label
          : "Improvements";
    text = times ? `${head} at ${times}` : `${head} (${observations.length} notes)`;
  }
  return text.length > MAX_TASK_DESCRIPTION_LENGTH
    ? `${text.slice(0, MAX_TASK_DESCRIPTION_LENGTH - 1).trimEnd()}…`
    : text;
}

/**
 * The stage a task made from these is filed under: the category's own when
 * they all agree (a mixing note makes a mixing task), refinement otherwise.
 */
export function stageForObservations(observations: readonly Observation[]): MilestoneKey {
  const stages = new Set(observations.map((o) => OBSERVATION_CATEGORY_INFO[o.category].stage));
  return stages.size === 1 ? [...stages][0] : "refinement";
}

/** The one section they all fall in, when they do. */
export function sharedSectionId(observations: readonly Observation[]): string | null {
  const ids = new Set(observations.map((o) => o.sectionId));
  if (ids.size !== 1) return null;
  return [...ids][0] ?? null;
}

// ------------------------------------------------------------- priority ----

export const TASK_PRIORITIES = ["required", "optional"] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const TASK_PRIORITY_LABELS: Record<TaskPriority, string> = {
  required: "Required",
  optional: "Optional",
};

/** Null when nobody said — which is not the same as required. */
export function toTaskPriority(value: string | null | undefined): TaskPriority | null {
  return (TASK_PRIORITIES as readonly string[]).includes(value ?? "")
    ? (value as TaskPriority)
    : null;
}

// --------------------------------------------------------------- schemas ----

const noteSchema = z
  .string()
  .trim()
  .max(MAX_OBSERVATION_NOTE_LENGTH, `Keep a note under ${MAX_OBSERVATION_NOTE_LENGTH} characters.`);

export const captureObservationSchema = z.object({
  trackId: z.string().uuid(),
  versionId: z.string().uuid().nullable(),
  timeSeconds: z.number().min(0).max(86_400).nullable(),
  sectionId: z.string().uuid().nullable(),
  category: z.enum(OBSERVATION_CATEGORIES),
  label: z
    .string()
    .trim()
    .min(1, "Give the observation a tag.")
    .max(MAX_TAG_LABEL_LENGTH, `Keep a tag under ${MAX_TAG_LABEL_LENGTH} characters.`),
  note: noteSchema.default(""),
});

export const updateObservationSchema = z.object({
  trackId: z.string().uuid(),
  observationId: z.string().uuid(),
  note: noteSchema.optional(),
  /** Null clears the section. */
  sectionId: z.string().uuid().nullable().optional(),
  status: z.enum(OBSERVATION_STATUSES).optional(),
});

export const convertObservationsSchema = z.object({
  trackId: z.string().uuid(),
  observationIds: z
    .array(z.string().uuid())
    .min(1, "Pick at least one observation.")
    .max(50, "That is too many observations for one task."),
  description: z
    .string()
    .trim()
    .min(1, "Say what the task is.")
    .max(MAX_TASK_DESCRIPTION_LENGTH, `Keep a task under ${MAX_TASK_DESCRIPTION_LENGTH} characters.`),
  priority: z.enum(TASK_PRIORITIES).nullable(),
  estimatedMinutes: z
    .number("An estimate is a number of minutes.")
    .int("An estimate is a whole number of minutes.")
    .min(1, "An estimate is at least a minute.")
    .max(600, "An estimate is at most 10 hours.")
    .nullable(),
});

export const quickTagsSchema = z
  .array(
    z.object({
      category: z.enum(TAG_CATEGORIES as [ObservationCategory, ...ObservationCategory[]]),
      label: z
        .string()
        .trim()
        .min(1, "A capture button needs a name.")
        .max(MAX_TAG_LABEL_LENGTH, `Keep a button under ${MAX_TAG_LABEL_LENGTH} characters.`),
    }),
  )
  .min(1, "Keep at least one capture button.")
  .max(MAX_QUICK_TAGS, `The capture row holds up to ${MAX_QUICK_TAGS} buttons.`);
