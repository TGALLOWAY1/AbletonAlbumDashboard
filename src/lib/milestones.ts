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
 * These six replaced five percentage bars (the `track_stages` table).
 * Migration 0046 wrote what those bars implied into `tracks.milestone`, so
 * the pointer is the whole story; the one place that still knows about the
 * bars is `milestoneFromLegacyStages` below, for a database that has not run
 * that migration yet.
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

/** Named to survive six columns across a phone, where the full labels overflow. */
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

/**
 * The five bars of the model migration 0040 replaced, in the order they were
 * worked through, each with the milestone it now means.
 */
const LEGACY_STAGES: ReadonlyArray<readonly [string, MilestoneKey]> = [
  ["idea", "ideation"],
  ["sound_design", "sound_design"],
  ["arrangement", "arrangement"],
  ["mixing", "mixing"],
  ["mastering", "finish"],
];

/** A row of the retired `track_stages` table — only what the rule below reads. */
export type LegacyStage = {
  stage_key: string;
  complete: boolean | null;
  percent: number | null;
};

/**
 * The milestone the old stage bars imply: the first stage not at 100%.
 *
 * **Only for a database without migration 0046**, which stores this once for
 * every track and makes the table unnecessary. `attachDetails` calls it for a
 * track that has no milestone and nothing else does; the SQL in that
 * migration is the same rule. It can never land on Refinement, which the old
 * model had no bar for. Delete this with the table.
 */
export function milestoneFromLegacyStages(stages: LegacyStage[]): MilestoneKey {
  for (const [key, milestone] of LEGACY_STAGES) {
    const stage = stages.find((s) => s.stage_key === key);
    const done = stage?.complete || (stage?.percent ?? 0) >= 100;
    if (!done) return milestone;
  }
  return "finish";
}

/**
 * A track's current milestone. A track nobody has pointed anywhere is at the
 * start — Ideation — which is also what a new track is given. The property
 * may be missing rather than null on a database without 0040; both read the
 * same way.
 */
export function trackMilestone(track: { milestone?: string | null }): MilestoneKey {
  return toMilestoneKey(track.milestone) ?? "ideation";
}

/** Position in the usual order — for sorting a list by stage, nothing else. */
export function milestoneIndex(key: MilestoneKey): number {
  return MILESTONE_KEYS.indexOf(key);
}
