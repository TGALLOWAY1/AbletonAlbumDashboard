import type { ProductionActivityKey } from "@/lib/production-activities";
import { SESSION_KIND_INFO, SESSION_KINDS, type SessionKind } from "@/lib/session-kinds";

/**
 * One vocabulary for "what was this session".
 *
 * The app asks that question in three dialects: the nine session **kinds**
 * (`sessions.workflow` — fixed, each with an expected output), the user's own
 * session **types** (`session_types` — named and coloured by them, what the
 * history is drawn in) and the ten logging **activities** (the time split on
 * the wrap-up). A planned session used to be asked all three in turn, and
 * "Mixing / Mixing / Mixing" is three taps that say one thing.
 *
 * This file is the only place that knows how they line up. The kind is the
 * one the user picks; the other two follow from it and are only *asked* when
 * there is no kind to follow (the "No plan" runner, the backfill dialog).
 * Nothing here is stored and nothing in the database changes: a session still
 * has a type id, a workflow and its activity rows.
 *
 * Both mappings are allowed to say "nothing matches". A guess would be
 * written into the user's history as if they had said it.
 */

/**
 * Names a user's session type can carry and still mean a kind. Types are the
 * user's to rename, so there is no id to join on — the match is by name,
 * after `normalizeTypeName`. The kind's own label is always included.
 */
const KIND_TYPE_NAMES: Record<SessionKind, readonly string[]> = {
  sound_design: ["sound design", "sound designing"],
  arrangement: ["arrangement", "arranging", "arrange"],
  listen: ["listen", "listening", "listen and identify", "critical listening"],
  refinement: ["refinement", "refining", "refine", "polish"],
  mixing: ["mixing", "mix", "mixdown", "mix down"],
  completion: ["completion", "finishing", "finish", "mastering", "master", "export"],
  create: ["create", "creating", "writing", "ideation", "jam", "sketch", "sketching"],
  build: ["build", "building", "asset building"],
  perform: ["perform", "performance", "performing", "practice"],
};

/** Lowercase, "&" spelled out, punctuation and extra spaces dropped. */
export function normalizeTypeName(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const KIND_BY_TYPE_NAME: Map<string, SessionKind> = (() => {
  const map = new Map<string, SessionKind>();
  for (const kind of SESSION_KINDS) {
    const names = [SESSION_KIND_INFO[kind].label, ...KIND_TYPE_NAMES[kind]];
    for (const name of names) {
      const key = normalizeTypeName(name);
      // First writer wins, so a name can never mean two kinds.
      if (!map.has(key)) map.set(key, kind);
    }
  }
  return map;
})();

/**
 * The kind a session type's name means, or null when it means none of them
 * ("Drum & Bass Design", "Organization", "Other" — the user's own category,
 * with no fixed output to plan against).
 */
export function kindForSessionType(typeName: string | null | undefined): SessionKind | null {
  if (!typeName) return null;
  return KIND_BY_TYPE_NAME.get(normalizeTypeName(typeName)) ?? null;
}

export type VocabularyType = {
  id: string;
  name: string;
  requires_track: boolean;
  is_archived?: boolean;
};

/**
 * The user's session type for a kind: the first live type, in their own
 * order, whose name means that kind. Null when they have none — the session
 * is then saved without a type, exactly as an untyped one always was.
 *
 * A type that needs a track is never given to a session without one; the
 * save would be refused (`assertTrackSatisfiesType`).
 */
export function sessionTypeForKind<T extends VocabularyType>(
  kind: SessionKind | null | undefined,
  types: readonly T[],
  options: { hasTrack: boolean },
): T | null {
  if (!kind) return null;
  for (const type of types) {
    if (type.is_archived) continue;
    if (type.requires_track && !options.hasTrack) continue;
    if (kindForSessionType(type.name) === kind) return type;
  }
  return null;
}

/**
 * The session type a planned session is saved with: the one the user picked
 * if it already means this kind (they may have two that do), else the one
 * the kind maps to.
 */
export function sessionTypeIdForPlan<T extends VocabularyType>({
  kind,
  types,
  pickedTypeId,
  hasTrack,
}: {
  kind: SessionKind;
  types: readonly T[];
  pickedTypeId: string | null;
  hasTrack: boolean;
}): string | null {
  const picked = pickedTypeId ? (types.find((t) => t.id === pickedTypeId) ?? null) : null;
  if (
    picked &&
    !picked.is_archived &&
    (hasTrack || !picked.requires_track) &&
    kindForSessionType(picked.name) === kind
  ) {
    return picked.id;
  }
  return sessionTypeForKind(kind, types, { hasTrack })?.id ?? null;
}

/**
 * The logging activity a kind's time is filed under. Only the four that are
 * the same thing by another name: a refinement or completion session is
 * spread over whatever the song needed, and Create, Build and Perform have no
 * activity that means them — those stay unfilled rather than being filed
 * under "Other" on the user's behalf.
 */
const ACTIVITY_FOR_KIND: Record<SessionKind, ProductionActivityKey | null> = {
  sound_design: "sound_design",
  arrangement: "arrangement",
  listen: "reference_listening",
  refinement: null,
  mixing: "mixing",
  completion: null,
  create: null,
  build: null,
  perform: null,
};

export function activityForKind(kind: SessionKind | null | undefined): ProductionActivityKey | null {
  return kind ? ACTIVITY_FOR_KIND[kind] : null;
}

/**
 * The wrap-up's time split as it stands before anyone touches it: the whole
 * session under the kind's activity, or nothing. Minutes are floored at one
 * so a session stopped inside its first minute still files somewhere — the
 * one-tap preset does the same.
 */
export function activityPrefill(
  kind: SessionKind | null | undefined,
  sessionMinutes: number,
): { key: ProductionActivityKey; minutes: number } | null {
  const key = activityForKind(kind);
  if (!key) return null;
  return { key, minutes: Math.max(1, Math.round(sessionMinutes)) };
}

type PlanTask = { id: string; description: string };

/**
 * Which of a plan's parts are worth printing under its objective.
 *
 * Two of them used to repeat it. "Done when: "Fix the bass" is ticked off"
 * under an objective of "Fix the bass" says nothing the objective did not,
 * and the task list under that printed the same sentence a third time. So:
 * a definition of done that is only "the task is ticked" is dropped, and the
 * task list leaves out the task that *is* the objective — what remains is
 * what comes after it. A definition that says something of its own (a sound
 * saved and marked ready, a section that plays through) is kept.
 */
export function planDetailRows<T extends PlanTask>(plan: {
  objective: string;
  definitionOfDone: string;
  tasks: readonly T[];
}): { doneWhen: string | null; tasks: T[]; tasksLabel: "Then" | "Task" | "Tasks" } {
  const objective = plan.objective.trim();
  const objectiveIsTask = plan.tasks.some((t) => t.description.trim() === objective);
  const tasks = plan.tasks.filter((t) => t.description.trim() !== objective);
  const restates = objectiveIsTask || /\bticked off\.?$/.test(plan.definitionOfDone.trim());
  return {
    doneWhen: restates ? null : plan.definitionOfDone,
    tasks,
    tasksLabel: objectiveIsTask ? "Then" : tasks.length === 1 ? "Task" : "Tasks",
  };
}
