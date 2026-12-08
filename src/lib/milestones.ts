import { STAGE_KEYS, type StageKey, type StageRow } from "@/lib/types";

/**
 * Production milestones: the *kind of work* a song still needs.
 *
 * A milestone is not a percentage and not a rung on a ladder. It is one
 * pointer per track (`tracks.milestone`, migration 0040) that the user moves,
 * in either direction — going back to sound design from mixing is an ordinary
 * thing to do, and nothing here forbids or even remarks on it. Each milestone
 * names what "done with this kind of work" means, so the question it answers
 * is "what would have to be true to move on", never "how far through am I".
 *
 * These six replace the five percentage bars (`STAGE_KEYS`, `track_stages`)
 * as the thing every surface prints. The old rows are not dropped and are
 * read in exactly one place, `trackMilestone` below, to suggest a milestone
 * for a track that has never had one chosen.
 */
export const MILESTONE_KEYS = [
  "ideation",
  "sound_design",
  "arrangement",
  "refinement",
  "mixing",
  "finish",
] as const;
export type MilestoneKey = (typeof MILESTONE_KEYS)[number];

export const MILESTONE_LABELS: Record<MilestoneKey, string> = {
  ideation: "Ideation",
  sound_design: "Sound Design",
  arrangement: "Arrangement",
  refinement: "Refinement",
  mixing: "Mixing",
  finish: "Finish",
};

/** Named to survive six columns across a phone (see `STAGE_SHORT_LABELS`). */
export const MILESTONE_SHORT_LABELS: Record<MilestoneKey, string> = {
  ideation: "Idea",
  sound_design: "Sound",
  arrangement: "Arrange",
  refinement: "Refine",
  mixing: "Mix",
  finish: "Finish",
};

/** What has to be true before this kind of work is behind you. */
export const MILESTONE_DONE_WHEN: Record<MilestoneKey, string> = {
  ideation: "Core musical identity established",
  sound_design: "Sufficient sound palette available",
  arrangement: "Playable intro-to-outro structure",
  refinement: "Major creative issues resolved",
  mixing: "Technical and balance issues resolved",
  finish: "Final review and export completed",
};

export function isMilestoneKey(value: unknown): value is MilestoneKey {
  return (
    typeof value === "string" &&
    (MILESTONE_KEYS as readonly string[]).includes(value)
  );
}

/**
 * Values that meant a milestone before there were milestones: the two old
 * stage keys that were renamed. Task categories written before 0040 carry
 * them (`actions.category` has no check constraint), so reads go through
 * `toMilestoneKey` rather than being rewritten in place.
 */
const LEGACY_MILESTONE_ALIASES: Record<string, MilestoneKey> = {
  idea: "ideation",
  mastering: "finish",
};

/**
 * Read a stored value as a milestone, or as nothing. Anything unknown — null,
 * the Suno round-trip's `"suno"` task marker, a value from a future version —
 * comes back `null` rather than being cast.
 */
export function toMilestoneKey(value: string | null | undefined): MilestoneKey | null {
  if (isMilestoneKey(value)) return value;
  if (typeof value === "string" && Object.hasOwn(LEGACY_MILESTONE_ALIASES, value)) {
    return LEGACY_MILESTONE_ALIASES[value];
  }
  return null;
}

const STAGE_TO_MILESTONE: Record<StageKey, MilestoneKey> = {
  idea: "ideation",
  sound_design: "sound_design",
  arrangement: "arrangement",
  mixing: "mixing",
  mastering: "finish",
};

/**
 * The milestone the old stage bars imply: the first stage not at 100%.
 *
 * Only a suggestion for a track with no milestone of its own. It can never
 * land on Refinement, which the old model had no bar for — a track that needs
 * refinement says so when the user moves the pointer.
 */
export function milestoneFromStages(
  stages: Pick<StageRow, "stage_key" | "complete" | "percent">[],
): MilestoneKey {
  for (const key of STAGE_KEYS) {
    const stage = stages.find((s) => s.stage_key === key);
    const done = stage?.complete || (stage?.percent ?? 0) >= 100;
    if (!done) return STAGE_TO_MILESTONE[key];
  }
  return "finish";
}

/**
 * A track's current milestone: the one chosen, else the one its old stage
 * rows suggest. A database without 0040 has no `milestone` column at all, so
 * the property may be missing rather than null — both read as "not chosen".
 */
export function trackMilestone(track: {
  milestone?: string | null;
  stages: Pick<StageRow, "stage_key" | "complete" | "percent">[];
}): MilestoneKey {
  return toMilestoneKey(track.milestone) ?? milestoneFromStages(track.stages);
}

/** Position in the usual order — for sorting a list by stage, nothing else. */
export function milestoneIndex(key: MilestoneKey): number {
  return MILESTONE_KEYS.indexOf(key);
}
