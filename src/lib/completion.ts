import { z } from "zod";
import type { Database } from "@/lib/database.types";
import { remainingSortValue } from "@/lib/estimates";
import type { ListeningInput } from "@/lib/listening";
import { toTaskPriority, type TaskPriority } from "@/lib/observations";
import { formatMinutes, taskDetails, toStageKey, type StageKey } from "@/lib/task-details";
import { isPinnableStatus, type ActionRow, type TrackRow } from "@/lib/types";

/**
 * Completion mode, the parking lot and the finish line (roadmap stage 4).
 * Pure, like `task-order.ts`: everything here is a reading of what the track
 * already holds.
 *
 * A song is in one of two frames of mind and only the user moves it between
 * them. **Exploring** is open-ended: new ideas are welcome. **Completing** is
 * the opposite question — what is the least this song still needs? — and the
 * three things this file models are the tools for answering it:
 *
 *   - **Scope**: the open tasks split by `actions.priority` into required,
 *     optional and not decided. Only required work stands between the song
 *     and finished; "not decided" is called out because nobody can say the
 *     list is short while it holds tasks nobody has judged.
 *   - **The parking lot**: an idea that does not need to go into *this* song
 *     leaves the task list and is kept, so saying "not now" costs nothing.
 *   - **The finish line**: four steps, each read off existing data. None is
 *     ticked by hand and none is a percentage.
 */

type Track = Pick<TrackRow, "status"> & {
  // Absent on a database without migration 0043 — reads as "not set".
  completion_mode_at?: string | null;
  finished_at?: string | null;
};

/** When the song entered completion mode, or null while it is exploring. */
export function completionModeSince(track: Track): string | null {
  return track.completion_mode_at ?? null;
}

export function isCompleting(track: Track): boolean {
  return completionModeSince(track) != null;
}

export function isFinished(track: Pick<TrackRow, "status">): boolean {
  return track.status === "completed";
}

/** What changes when a song moves from exploring to completing. */
export const COMPLETION_SHIFTS: readonly { from: string; to: string }[] = [
  { from: "Discover new ideas", to: "Define the remaining scope" },
  { from: "Experiment with sounds", to: "Resolve what is required" },
  { from: "Explore arrangements", to: "Work with the structure you have" },
  { from: "Expand the possibilities", to: "Park optional experiments" },
  { from: "Open-ended development", to: "Produce a finished export" },
];

// ------------------------------------------------------------------ scope ----

export type ScopeTask = {
  id: string;
  description: string;
  priority: TaskPriority | null;
  estimatedMinutes: number | null;
  stage: StageKey | null;
  createdAt: string;
};

export type Scope = {
  required: ScopeTask[];
  optional: ScopeTask[];
  /** Tasks nobody has marked. Not the same as required — or as optional. */
  undecided: ScopeTask[];
  /** Minutes of the required tasks that carry an estimate. */
  requiredMinutes: number;
  /** How many required tasks that figure leaves out. */
  requiredUnestimated: number;
};

function toScopeTask(row: ActionRow): ScopeTask {
  const details = taskDetails(row);
  return {
    id: row.id,
    description: row.description,
    priority: toTaskPriority(row.priority),
    estimatedMinutes: details.estimatedMinutes,
    stage: toStageKey(row.category),
    createdAt: row.created_at,
  };
}

/** The open task list as scope, each group in the list's own order. */
export function scopeOf(openTasks: readonly ActionRow[]): Scope {
  const tasks = openTasks.filter((t) => t.completed_at == null).map(toScopeTask);
  const required = tasks.filter((t) => t.priority === "required");
  return {
    required,
    optional: tasks.filter((t) => t.priority === "optional"),
    undecided: tasks.filter((t) => t.priority == null),
    requiredMinutes: required.reduce((sum, t) => sum + (t.estimatedMinutes ?? 0), 0),
    requiredUnestimated: required.filter((t) => t.estimatedMinutes == null).length,
  };
}

function count(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** "3 required · ~1h 15m", saying so when part of that is unestimated. */
export function requiredText(scope: Scope): string {
  if (scope.required.length === 0) return "Nothing required is open";
  const parts = [count(scope.required.length, "required task")];
  if (scope.requiredMinutes > 0) {
    parts.push(
      scope.requiredUnestimated > 0
        ? `${formatMinutes(scope.requiredMinutes)} + ${scope.requiredUnestimated} unestimated`
        : formatMinutes(scope.requiredMinutes),
    );
  }
  return parts.join(" · ");
}

/**
 * What happened to the list since the song entered completion mode: how many
 * tasks were finished, and how many were added. Counted from the rows' own
 * timestamps each time — there is no stored tally, so parking or deleting a
 * task simply takes it out of "added".
 *
 * `null` while the song is exploring: there is no moment to count from.
 */
export type ScopeChange = { finished: number; added: number; parked: number };

export function scopeChange(input: {
  since: string | null;
  open: readonly Pick<ActionRow, "created_at">[];
  completed: readonly Pick<ActionRow, "created_at" | "completed_at">[];
  parked: readonly { createdAt: string }[];
}): ScopeChange | null {
  if (!input.since) return null;
  const from = new Date(input.since).getTime();
  const after = (iso: string | null) => iso != null && new Date(iso).getTime() > from;
  return {
    finished: input.completed.filter((t) => after(t.completed_at)).length,
    added: [...input.open, ...input.completed].filter((t) => after(t.created_at)).length,
    parked: input.parked.filter((p) => after(p.createdAt)).length,
  };
}

/** The sentence under the scope heading. Describes; does not scold. */
export function scopeChangeText(change: ScopeChange): string {
  const parts = [
    `${count(change.finished, "task")} finished`,
    `${change.added} added`,
    ...(change.parked > 0 ? [`${change.parked} parked`] : []),
  ];
  const line = `Since you started finishing: ${parts.join(", ")}.`;
  if (change.added > change.finished && change.added > 0) {
    return `${line} The list is growing faster than it is shrinking — park what this song does not need.`;
  }
  return line;
}

// ----------------------------------------------------------- parking lot ----

export type ParkedIdeaRow = Database["public"]["Tables"]["track_parked_ideas"]["Row"];

export const MAX_PARKED_BODY_LENGTH = 500;

export type ParkedIdea = {
  id: string;
  body: string;
  estimatedMinutes: number | null;
  stage: StageKey | null;
  createdAt: string;
};

export function parkedIdeaFromRow(row: ParkedIdeaRow): ParkedIdea {
  return {
    id: row.id,
    body: row.body,
    estimatedMinutes:
      typeof row.estimated_minutes === "number" && row.estimated_minutes > 0
        ? row.estimated_minutes
        : null,
    stage: toStageKey(row.category),
    createdAt: row.created_at,
  };
}

export const parkIdeaSchema = z.object({
  trackId: z.string().uuid("That track could not be found."),
  body: z
    .string()
    .trim()
    .min(1, "Type the idea first.")
    .max(MAX_PARKED_BODY_LENGTH, `Keep an idea under ${MAX_PARKED_BODY_LENGTH} characters.`),
});

// ----------------------------------------------------------- finish line ----

export const FINISH_STEP_KEYS = ["resolve", "review", "checks", "export"] as const;
export type FinishStepKey = (typeof FINISH_STEP_KEYS)[number];

export const FINISH_STEP_LABELS: Record<FinishStepKey, string> = {
  resolve: "Resolve what is required",
  review: "Final creative review",
  checks: "Technical checks",
  export: "Export the finished audio",
};

export type FinishStep = {
  key: FinishStepKey;
  label: string;
  done: boolean;
  /** What is left, or what was found — in terms of the track's own data. */
  detail: string;
};

export type FinishLineInput = {
  scope: Scope;
  /** Listening observations nobody has decided about (migration 0042). */
  pendingObservations: number;
  listening: ListeningInput;
  /** Export checks still unticked, and how many there are (migration 0044). */
  checksOpen: number;
  checksTotal: number;
  finished: boolean;
};

export type FinishLine = {
  steps: FinishStep[];
  /** How many of the steps before the export are done. */
  doneBeforeExport: number;
  /**
   * What is still open, as short phrases — shown when the user marks the
   * song finished anyway. Finishing is theirs to call; this only makes sure
   * they call it knowingly.
   */
  outstanding: string[];
};

/**
 * The finish line as it stands. Each step is *read*, never ticked:
 *
 *   resolve  no required task is open and none is undecided
 *   review   the newest bounce has been heard since it was uploaded, and
 *            nothing from listening is waiting on a decision
 *   checks   the export checklist is ticked through (migration 0044 — the
 *            user's own list, not the seven workflow steps)
 *   export   the song is marked finished — which the app only does once the
 *            user confirms the finished audio exists
 */
export function finishLine(input: FinishLineInput): FinishLine {
  const { scope, pendingObservations, listening } = input;

  const blockers = scope.required.length;
  const undecided = scope.undecided.length;
  const resolveDone = blockers === 0 && undecided === 0;
  const resolveDetail = resolveDone
    ? scope.optional.length > 0
      ? `Nothing required is open. ${count(scope.optional.length, "optional task")} can stay, or be parked.`
      : "Nothing required is open."
    : [
        blockers > 0 ? `${count(blockers, "required task")} open` : null,
        undecided > 0
          ? `${count(undecided, "task")} not decided — mark ${undecided === 1 ? "it" : "each"} required or optional, or park ${undecided === 1 ? "it" : "them"}`
          : null,
      ]
        .filter(Boolean)
        .join(" · ");

  const bounce = listening.latestBounceAt ? new Date(listening.latestBounceAt).getTime() : null;
  const heard = listening.lastListenedAt ? new Date(listening.lastListenedAt).getTime() : null;
  const heardNewest = bounce != null && heard != null && heard >= bounce;
  const reviewDone = heardNewest && pendingObservations === 0;
  const reviewDetail =
    bounce == null
      ? "No bounce uploaded yet — bounce the song and listen to it start to finish."
      : !heardNewest
        ? "The newest bounce has not been listened to yet."
        : pendingObservations > 0
          ? `${count(pendingObservations, "observation")} from listening still to decide.`
          : "The newest bounce has been heard and nothing from it is undecided.";

  const checksDone = input.checksTotal > 0 && input.checksOpen === 0;
  const checksDetail = checksDone
    ? "Every export check is ticked."
    : `${input.checksTotal - input.checksOpen} of ${input.checksTotal} export checks ticked.`;

  const steps: FinishStep[] = [
    { key: "resolve", label: FINISH_STEP_LABELS.resolve, done: resolveDone, detail: resolveDetail },
    { key: "review", label: FINISH_STEP_LABELS.review, done: reviewDone, detail: reviewDetail },
    { key: "checks", label: FINISH_STEP_LABELS.checks, done: checksDone, detail: checksDetail },
    {
      key: "export",
      label: FINISH_STEP_LABELS.export,
      done: input.finished,
      detail: input.finished
        ? "Exported and marked finished."
        : "Export the final audio from Ableton, then confirm it here.",
    },
  ];

  const outstanding = [
    blockers > 0 ? `${count(blockers, "required task")} still open` : null,
    undecided > 0 ? `${count(undecided, "task")} not decided` : null,
    bounce != null && !heardNewest ? "the newest bounce has not been heard" : null,
    pendingObservations > 0 ? `${count(pendingObservations, "observation")} undecided` : null,
    !checksDone && input.checksTotal > 0
      ? `${count(input.checksOpen, "export check")} unticked`
      : null,
  ].filter((s): s is string => s != null);

  return {
    steps,
    doneBeforeExport: steps.slice(0, 3).filter((s) => s.done).length,
    outstanding,
  };
}

// ------------------------------------------------------------- next song ----

export type PinCandidate = {
  id: string;
  name: string;
  hoursRemaining: number | null;
  lastWorkedAt: string | null;
};

/**
 * Songs that could take the slot a finished one just left: unpinned, still in
 * progress, least work left first. An unestimated song sorts last — not
 * knowing is not the same as nearly done — and ties go to the one touched
 * most recently.
 */
export function nextPinCandidates(
  tracks: readonly (Pick<TrackRow, "id" | "name" | "status" | "pinned_at" | "last_worked_at"> & {
    hoursRemaining: number | null;
  })[],
  limit = 5,
): PinCandidate[] {
  return tracks
    .filter((t) => t.pinned_at == null && isPinnableStatus(t.status))
    .sort(
      (a, b) =>
        remainingSortValue(a.hoursRemaining) - remainingSortValue(b.hoursRemaining) ||
        (b.last_worked_at ?? "").localeCompare(a.last_worked_at ?? ""),
    )
    .slice(0, limit)
    .map((t) => ({
      id: t.id,
      name: t.name,
      hoursRemaining: t.hoursRemaining,
      lastWorkedAt: t.last_worked_at,
    }));
}
