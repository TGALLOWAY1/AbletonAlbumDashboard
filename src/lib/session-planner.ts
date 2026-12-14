import type { SectionStatus, TrackSection } from "@/lib/arrangement";
import { completionModeSince } from "@/lib/completion";
import type { EstimatePoint } from "@/lib/estimates";
import type { ListeningInput } from "@/lib/listening";
import type { MilestoneKey } from "@/lib/milestones";
import { toTaskPriority, type TaskPriority } from "@/lib/observations";
import { paletteReadiness, type PaletteItem } from "@/lib/palette";
import {
  kindForMilestone,
  SESSION_KIND_INFO,
  type SessionKind,
} from "@/lib/session-kinds";
import { toStageKey, type StageKey } from "@/lib/task-details";
import { trackMilestone } from "@/lib/milestones";
import { openExportChecks } from "@/lib/export-checks";
import type { ActionRow, TrackWithDetails } from "@/lib/types";
import {
  arrangementHref,
  paletteHref,
  referenceHref,
  finishHref,
  listenHref,
  refineHref,
  trackBouncesHref,
} from "@/lib/track-links";

/**
 * The session planner: given a track, the time available and the kind of
 * work, say what the session is for.
 *
 * Pure, and it only ever reads what the track already holds — its open
 * tasks, its palette, its sections, its export checklist. Where the track
 * has nothing to go on the plan says so and names the first step that would
 * give it something ("list the sounds this song needs"), rather than
 * inventing a target. `grounded` is false for those plans so a surface can
 * tell a recommendation from a prompt.
 *
 * The time available decides *how much* of the work goes in the plan, never
 * what kind: the two per-item figures below are the planner's only
 * assumptions, and they are deliberately round.
 */
export const PLANNER_MINUTES = [15, 30, 45, 60] as const;
export const DEFAULT_PLANNER_MINUTES = 30;

/** `?minutes=` as the planner accepts it: a whole number of minutes, 5 to 240. */
export function readPlannerMinutes(raw: string | null | undefined): number | null {
  if (!raw || !/^\d{1,3}$/.test(raw)) return null;
  const minutes = Number(raw);
  return minutes >= 5 && minutes <= 240 ? minutes : null;
}

/** Rough time to get one missing sound to "usable". */
const MINUTES_PER_SOUND = 15;
/** Rough time to rough in, fix or finish one section. */
const MINUTES_PER_SECTION = 20;

export type PlannerTask = {
  id: string;
  description: string;
  stage: StageKey | null;
  estimatedMinutes: number | null;
  sectionId: string | null;
  /** Required, optional, or null for "nobody said" (migration 0042). */
  priority: TaskPriority | null;
};

/** What the planner reads off a track. All of it is already on the page. */
export type PlannerTrack = {
  id: string;
  name: string;
  milestone: MilestoneKey;
  /** Open tasks in list order — the first is the track's next action. */
  tasks: PlannerTask[];
  sections: TrackSection[];
  palette: PaletteItem[];
  /** Labels of the export checks still unticked, in list order (migration 0044). */
  finishingOpen: string[];
  hasReference: boolean;
  /** Whether there is anything to listen to. Null when not known. */
  hasBounce: boolean | null;
  /**
   * Observations from listening that nobody has decided about yet
   * (migration 0042) — heard, but neither a task nor set aside.
   */
  pendingObservations: number;
  /**
   * Whether the user has put the song into completion mode (migration 0043):
   * the planner then puts required work first and stops offering optional
   * exploration.
   */
  completing: boolean;
  /** The user's hours-remaining log, oldest first — the trend. */
  estimates: EstimatePoint[];
  /** The newest bounce and the newest listen, for "is there a bounce unheard". */
  listening: ListeningInput;
  lastWorkedAt: string | null;
};

/**
 * The planner's view of a track. `tasks` is the open list in display order;
 * `section_id` is absent on a database without migration 0041, which reads
 * as "belongs to no section".
 */
export function toPlannerTrack(
  track: TrackWithDetails,
  tasks: ActionRow[],
  hasBounce: boolean | null,
  pendingObservations = 0,
  listening: ListeningInput = { latestBounceAt: null, lastListenedAt: null },
): PlannerTrack {
  return {
    id: track.id,
    name: track.name,
    milestone: trackMilestone(track),
    tasks: tasks.map((t) => ({
      id: t.id,
      description: t.description,
      stage: toStageKey(t.category),
      estimatedMinutes: t.estimated_minutes,
      sectionId: t.section_id ?? null,
      priority: toTaskPriority(t.priority),
    })),
    sections: track.sections,
    palette: track.palette,
    // The export checklist, not the seven workflow steps: those are how a
    // song gets made, and "Create Suno variations" is not what stands
    // between a mixed song and its export. The guard is for a track built
    // without the field (test fixtures cast partial tracks).
    finishingOpen: track.exportChecks ? openExportChecks(track.exportChecks) : [],
    hasReference: Boolean(track.reference_name?.trim()),
    hasBounce,
    pendingObservations,
    completing: completionModeSince(track) != null,
    estimates: track.estimates ?? [],
    listening,
    lastWorkedAt: track.last_worked_at ?? null,
  };
}

export type PlanLink = { label: string; href: string };

export type SessionPlan = {
  kind: SessionKind;
  minutes: number;
  /** The song the session attaches to; null for an open-ended one. */
  trackId: string | null;
  /** One sentence: what this session is for. Becomes the session's goal. */
  objective: string;
  /** Why this, in terms of what the track holds. */
  reason: string;
  /** What the session should leave behind (the kind's expected output). */
  output: string;
  definitionOfDone: string;
  /** The first physical thing to do, so starting takes no thought. */
  startingAction: string;
  /** The tasks this session takes on, in order. */
  tasks: PlannerTask[];
  resources: PlanLink[];
  /** The kind's constraint, when it has one. */
  rule: string | null;
  /** False when the plan is a prompt to set something up, not a recommendation. */
  grounded: boolean;
};

function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

function list(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/**
 * Tasks that fit the time, in list order. The first always goes in — a
 * session with nothing in it is not a plan — and more follow while their
 * known estimates still fit. An unestimated task ends the run: its length is
 * unknown, so nothing can be promised after it.
 */
export function tasksThatFit(tasks: PlannerTask[], minutes: number): PlannerTask[] {
  const chosen: PlannerTask[] = [];
  let used = 0;
  for (const task of tasks) {
    if (chosen.length === 0) {
      chosen.push(task);
      if (task.estimatedMinutes == null) break;
      used += task.estimatedMinutes;
      continue;
    }
    if (task.estimatedMinutes == null) break;
    if (used + task.estimatedMinutes > minutes) break;
    chosen.push(task);
    used += task.estimatedMinutes;
  }
  return chosen;
}

/** Which unsettled section to take first: get everything roughed in, then fix. */
const SECTION_PRIORITY: Record<SectionStatus, number> = {
  not_arranged: 0,
  issue: 1,
  needs_work: 2,
  established: 3,
};

const SECTION_VERB: Record<SectionStatus, string> = {
  not_arranged: "Rough in",
  issue: "Fix",
  needs_work: "Finish",
  established: "Review",
};

export function sectionsToWorkOn(sections: TrackSection[], minutes: number): TrackSection[] {
  const count = Math.max(1, Math.floor(minutes / MINUTES_PER_SECTION));
  return sections
    .map((section, index) => ({ section, index }))
    .filter(({ section }) => section.status !== "established")
    .sort(
      (a, b) =>
        SECTION_PRIORITY[a.section.status] - SECTION_PRIORITY[b.section.status] ||
        a.index - b.index,
    )
    .slice(0, count)
    .sort((a, b) => a.index - b.index)
    .map(({ section }) => section);
}

function base(
  kind: SessionKind,
  minutes: number,
  trackId: string | null,
): Pick<SessionPlan, "kind" | "minutes" | "trackId" | "output" | "definitionOfDone" | "rule"> {
  const info = SESSION_KIND_INFO[kind];
  return {
    kind,
    minutes,
    trackId,
    output: info.output,
    definitionOfDone: info.doneWhen,
    rule: info.rule ?? null,
  };
}

function stageTasks(track: PlannerTrack, stage: StageKey): PlannerTask[] {
  return track.tasks.filter((t) => t.stage === stage);
}

function planSoundDesign(track: PlannerTrack, minutes: number): SessionPlan {
  const readiness = paletteReadiness(track.palette);
  const palette: PlanLink = { label: "Sound palette", href: paletteHref(track.id) };
  const library: PlanLink = { label: "Preset library", href: "/library" };
  const own = stageTasks(track, "sound_design");

  if (readiness.total === 0) {
    return {
      ...base("sound_design", minutes, track.id),
      objective: `List the sounds ${track.name} needs`,
      reason: "This song has no sound palette yet, so there is no way to say which sounds are missing.",
      definitionOfDone: "Every sound the arrangement needs is listed and marked ready or missing.",
      startingAction: "Open the palette, add the starter set, and tick what you already have.",
      tasks: tasksThatFit(own, minutes),
      resources: [palette, library],
      grounded: false,
    };
  }

  if (readiness.gaps.length > 0) {
    const count = Math.max(1, Math.floor(minutes / MINUTES_PER_SOUND));
    const gaps = readiness.gaps.slice(0, count);
    const names = gaps.map((g) => `${g.name} (${g.category})`);
    return {
      ...base("sound_design", minutes, track.id),
      objective:
        gaps.length === 1 ? `Create the missing ${names[0]}` : `Create ${plural(gaps.length, "missing sound")}: ${list(names)}`,
      reason: `${plural(readiness.gaps.length, "required sound")} still missing from the palette.`,
      definitionOfDone:
        gaps.length === 1
          ? `${gaps[0].name} is saved and marked ready in the palette.`
          : `${list(gaps.map((g) => g.name))} are saved and marked ready in the palette.`,
      startingAction: `Start with ${gaps[0].name}: get a rough version saved before you polish anything.`,
      tasks: tasksThatFit(own, minutes),
      resources: [palette, library],
      grounded: true,
    };
  }

  if (own.length > 0) {
    const tasks = tasksThatFit(own, minutes);
    return {
      ...base("sound_design", minutes, track.id),
      objective: tasks[0].description,
      reason: "Every required sound is ready; this is the top sound-design task left.",
      startingAction: `Open the project and go straight to: ${tasks[0].description}.`,
      tasks,
      resources: [palette, library],
      grounded: true,
    };
  }

  return {
    ...base("sound_design", minutes, track.id),
    objective: "Improve one optional sound",
    reason: readiness.ready
      ? "Every required sound is ready — there is enough to arrange the whole song. Sound design is optional from here."
      : "No sound is marked required, so nothing here is holding the arrangement up.",
    startingAction: "Pick one optional sound from the palette, or switch to an arrangement session.",
    tasks: [],
    resources: [palette, { label: "Arrangement", href: arrangementHref(track.id) }],
    grounded: false,
  };
}

function planArrangement(track: PlannerTrack, minutes: number): SessionPlan {
  const arrangement: PlanLink = { label: "Arrangement", href: arrangementHref(track.id) };
  const reference: PlanLink = {
    label: track.hasReference ? "Reference structure" : "Map a reference",
    href: referenceHref(track.id),
  };
  const own = stageTasks(track, "arrangement");

  if (track.sections.length === 0) {
    return {
      ...base("arrangement", minutes, track.id),
      objective: `Lay out ${track.name}'s sections`,
      reason: "No sections are mapped yet, so the song has no structure to fill in.",
      definitionOfDone: "Every section of the song has a name, even the ones that are still empty.",
      startingAction: track.hasReference
        ? "Open the arrangement and add the sections from your reference as placeholders."
        : "Open the arrangement and add the starter shape, then rename it to fit the song.",
      tasks: tasksThatFit(own, minutes),
      resources: [arrangement, reference],
      grounded: false,
    };
  }

  const sections = sectionsToWorkOn(track.sections, minutes);
  if (sections.length === 0) {
    const tasks = tasksThatFit(own, minutes);
    return {
      ...base("arrangement", minutes, track.id),
      objective: tasks[0]?.description ?? "Play the arrangement through and confirm it holds",
      reason: "Every section is established.",
      startingAction: tasks[0]
        ? `Open the project and go straight to: ${tasks[0].description}.`
        : "Play the song from the top without stopping and note any section that drags.",
      tasks,
      resources: [arrangement, reference],
      grounded: tasks.length > 0,
    };
  }

  // Tasks for these sections: the ones filed on them, and any task that names
  // one ("Write the drum fill into Drop B") — the user's own words, so a task
  // written before sections existed still finds its session.
  const ids = new Set(sections.map((s) => s.id));
  const names = sections.map((s) => s.name.trim().toLowerCase()).filter((n) => n.length >= 3);
  const sectionTasks = track.tasks.filter(
    (t) =>
      (t.sectionId != null && ids.has(t.sectionId)) ||
      (t.sectionId == null &&
        (t.stage == null || t.stage === "arrangement") &&
        names.some((n) => t.description.toLowerCase().includes(n))),
  );
  const unsettled = track.sections.filter((s) => s.status !== "established").length;
  const first = sections[0];
  const phrases = sections.map((s) => `${SECTION_VERB[s.status].toLowerCase()} ${s.name}`);
  const sentence = phrases.length === 1 ? phrases[0] : `${phrases[0]}, then ${list(phrases.slice(1))}`;
  const objective = `${sentence[0].toUpperCase()}${sentence.slice(1)}`;

  return {
    ...base("arrangement", minutes, track.id),
    objective,
    reason: `${plural(unsettled, "section")} of ${track.sections.length} not established yet${
      first.status === "not_arranged" ? " — empty ones first, so the whole song plays through" : ""
    }.`,
    definitionOfDone:
      sections.length === 1
        ? `${first.name} plays through from start to end, even if roughly.`
        : `${list(sections.map((s) => s.name))} play through, even if roughly.`,
    startingAction:
      first.status === "not_arranged"
        ? `Loop the bars for ${first.name} and drop in the parts you already have.`
        : `Play ${first.name} once through and fix the first thing that stands out.`,
    tasks: sectionTasks.length > 0 ? sectionTasks : tasksThatFit(own, minutes),
    resources: [arrangement, reference],
    grounded: true,
  };
}

function planListen(track: PlannerTrack, minutes: number): SessionPlan {
  const review: PlanLink = { label: "Listen & Identify", href: listenHref(track.id) };
  if (track.hasBounce === false) {
    return {
      ...base("listen", minutes, track.id),
      objective: `Bounce ${track.name} so there is something to listen to`,
      reason: "This song has no bounce uploaded yet.",
      definitionOfDone: "A rough bounce of the whole song is uploaded to the track.",
      startingAction: "Export the song as it stands, rough edges and all, and upload it.",
      tasks: [],
      resources: [{ label: "Upload a bounce", href: trackBouncesHref(track.id) }, review],
      grounded: false,
    };
  }
  return {
    ...base("listen", minutes, track.id),
    objective: `Listen through ${track.name} and mark what stands out`,
    reason:
      track.pendingObservations > 0
        ? `Hearing the song start to finish is how you find out what it needs next. ${plural(track.pendingObservations, "observation")} from earlier listens ${track.pendingObservations === 1 ? "is" : "are"} still undecided.`
        : "Hearing the song start to finish is how you find out what it needs next.",
    startingAction:
      "Open Listen & Identify, play the latest bounce from the top, and press a tag the moment something stands out — hands off the project.",
    tasks: [],
    resources: [review],
    grounded: true,
  };
}

function planFromTasks(
  kind: "refinement" | "mixing",
  track: PlannerTrack,
  minutes: number,
): SessionPlan {
  const label = SESSION_KIND_INFO[kind].label.toLowerCase();
  const review: PlanLink = { label: "Listen & Identify", href: listenHref(track.id) };
  const workspace: PlanLink = { label: "Refinement workspace", href: refineHref(track.id) };
  // The refinement workspace is where refinement tasks carry their
  // timestamps; a mix pass only needs the way back to the audio.
  const links = kind === "refinement" ? [workspace, review] : [review];
  const own = stageTasks(track, kind);

  if (own.length > 0) {
    const tasks = tasksThatFit(own, minutes);
    return {
      ...base(kind, minutes, track.id),
      objective:
        tasks.length === 1 ? tasks[0].description : `Resolve ${plural(tasks.length, `${label} task`)}`,
      reason: `${plural(own.length, `open ${label} task`)} on this song.`,
      definitionOfDone:
        tasks.length === 1
          ? `"${tasks[0].description}" is ticked off.`
          : `All ${tasks.length} are ticked off.`,
      startingAction: `Open the project and go straight to: ${tasks[0].description}.`,
      tasks,
      resources: links,
      grounded: true,
    };
  }

  // Nothing is filed as refinement yet, but listening left things undecided:
  // deciding about them *is* the session, and it is where the tasks come from.
  if (kind === "refinement" && track.pendingObservations > 0) {
    const n = track.pendingObservations;
    return {
      ...base(kind, minutes, track.id),
      objective: `Decide what to do with ${plural(n, "observation")} from listening`,
      reason: `No refinement tasks yet, but ${plural(n, "thing")} you heard ${n === 1 ? "is" : "are"} waiting on a decision.`,
      definitionOfDone: "Every observation is a task, kept, deferred or dismissed.",
      startingAction:
        "Open the refinement workspace, group what belongs together into tasks, and set the rest aside.",
      tasks: [],
      resources: links,
      grounded: true,
    };
  }

  const next = track.tasks[0];
  if (next) {
    return {
      ...base(kind, minutes, track.id),
      objective: next.description,
      reason: `No task is marked ${label}; this is the top of the song's task list.`,
      startingAction: `Open the project and go straight to: ${next.description}.`,
      tasks: [next],
      resources: links,
      grounded: true,
    };
  }

  return {
    ...base(kind, minutes, track.id),
    objective: `Find the one thing in ${track.name} that most needs ${kind === "mixing" ? "a mix fix" : "refining"}`,
    reason: "This song has no open tasks, so there is nothing specific to recommend.",
    startingAction:
      kind === "refinement"
        ? "Open Listen & Identify, play the song from the top and capture the first things that bother you."
        : "Play the song from the top and write down the first thing that bothers you as a task.",
    tasks: [],
    resources: links,
    grounded: false,
  };
}

/**
 * The order a finishing session takes tasks in: required first, then the
 * ones nobody has judged, then optional — each group in the list's own
 * order. In completion mode optional work is left out altogether: it is, by
 * the user's own marking, not what stands between the song and finished.
 */
export function finishingOrder(tasks: PlannerTask[], completing: boolean): PlannerTask[] {
  const required = tasks.filter((t) => t.priority === "required");
  const undecided = tasks.filter((t) => t.priority == null);
  const optional = tasks.filter((t) => t.priority === "optional");
  return completing ? [...required, ...undecided] : [...required, ...undecided, ...optional];
}

function planCompletion(track: PlannerTrack, minutes: number): SessionPlan {
  const finish: PlanLink = { label: "Finish line", href: finishHref(track.id) };
  const ordered = finishingOrder(track.tasks, track.completing);
  const required = ordered.filter((t) => t.priority === "required");
  const tasks = tasksThatFit(ordered, minutes);

  if (ordered.length > 0) {
    const undecided = ordered.filter((t) => t.priority == null).length;
    return {
      ...base("completion", minutes, track.id),
      objective:
        tasks.length === 1 ? tasks[0].description : `Clear ${plural(tasks.length, "blocker")} from the list`,
      reason:
        required.length > 0
          ? `${plural(required.length, "required task")} between this song and finished${
              undecided > 0 ? `, and ${undecided} more nobody has marked` : ""
            }.`
          : `${plural(ordered.length, "open task")} on this song, none marked required yet — deciding which are is part of finishing.`,
      startingAction: `Open the project and go straight to: ${tasks[0].description}.`,
      tasks,
      resources: [finish],
      grounded: true,
    };
  }
  // With no tasks left, wrapping up is only a recommendation for a song that
  // is actually near the end. For one still being written it is a thing the
  // user can choose, not something the planner should put forward.
  const nearTheEnd = track.completing || track.milestone === "mixing" || track.milestone === "finish";
  if (track.finishingOpen.length > 0) {
    return {
      ...base("completion", minutes, track.id),
      objective: track.finishingOpen[0],
      reason: `Nothing required is open; ${plural(track.finishingOpen.length, "export check")} still unticked.`,
      definitionOfDone: `"${track.finishingOpen[0]}" is ticked on the export checklist.`,
      startingAction: `Open the finish line and start on: ${track.finishingOpen[0]}.`,
      tasks: [],
      resources: [finish],
      grounded: nearTheEnd,
    };
  }
  return {
    ...base("completion", minutes, track.id),
    objective: `Export the final version of ${track.name}`,
    reason: "Nothing required is open and the export checklist is ticked through.",
    definitionOfDone: "The final export exists and the song is marked finished.",
    startingAction: "Listen once more start to finish, then export and confirm it on the finish line.",
    tasks: [],
    resources: [finish],
    grounded: nearTheEnd,
  };
}

const OPEN_ENDED: Record<
  "create" | "build" | "perform",
  { objective: string; startingAction: string; resources: PlanLink[] }
> = {
  create: {
    objective: "Make something new inside one constraint",
    startingAction: "Pick a session starter, or set a single limit — one instrument, eight bars — and begin.",
    resources: [
      { label: "Session starters", href: "/session-starters" },
      { label: "Templates", href: "/templates" },
    ],
  },
  build: {
    objective: "Build one reusable asset",
    startingAction: "Name the preset, rack or template first, then build until it is worth saving.",
    resources: [
      { label: "Preset library", href: "/library" },
      { label: "Pad layouts", href: "/pad-layouts" },
    ],
  },
  perform: {
    objective: "Record one full take",
    startingAction: "Arm the recording before you play, so the take exists whatever happens.",
    resources: [{ label: "Pad layouts", href: "/pad-layouts" }],
  },
};

function planOpenEnded(
  kind: "create" | "build" | "perform",
  track: PlannerTrack | null,
  minutes: number,
): SessionPlan {
  const preset = OPEN_ENDED[kind];
  // On a song still at Ideation, "create" is about that song: its next task
  // is a better objective than a general prompt.
  const next = kind === "create" && track ? track.tasks[0] : undefined;
  return {
    ...base(kind, minutes, next && track ? track.id : null),
    objective: next ? next.description : preset.objective,
    reason: next
      ? `The top of ${track!.name}'s task list.`
      : "An open-ended session: the result is new material, not progress on a checklist.",
    startingAction: next ? `Open the project and go straight to: ${next.description}.` : preset.startingAction,
    tasks: next ? [next] : [],
    resources: preset.resources,
    grounded: Boolean(next),
  };
}

/** A track-bound kind with no track: say so instead of guessing a song. */
function planWithoutTrack(kind: SessionKind, minutes: number): SessionPlan {
  return {
    ...base(kind, minutes, null),
    objective: `Pick a song for this ${SESSION_KIND_INFO[kind].label.toLowerCase()} session`,
    reason: "No song is selected. Pin one to the pipeline and the plan will follow it.",
    startingAction: "Choose the song when the session opens.",
    tasks: [],
    resources: [{ label: "All tracks", href: "/tracks" }],
    grounded: false,
  };
}

export function planSession(input: {
  track: PlannerTrack | null;
  minutes: number;
  kind: SessionKind;
}): SessionPlan {
  const { track, kind } = input;
  const minutes = Math.max(5, Math.round(input.minutes));
  if (kind === "create" || kind === "build" || kind === "perform") {
    return planOpenEnded(kind, track, minutes);
  }
  if (!track) return planWithoutTrack(kind, minutes);
  switch (kind) {
    case "sound_design":
      return planSoundDesign(track, minutes);
    case "arrangement":
      return planArrangement(track, minutes);
    case "listen":
      return planListen(track, minutes);
    case "refinement":
    case "mixing":
      return planFromTasks(kind, track, minutes);
    case "completion":
      return planCompletion(track, minutes);
  }
}

/**
 * The kind to open the planner on. The milestone's, with one correction: a
 * song at Sound Design whose required sounds are all ready has what it needs
 * to be arranged, so the planner offers arrangement — it is only a default,
 * and the picker is right there.
 */
export function suggestKind(track: PlannerTrack | null): SessionKind {
  if (!track) return "create";
  const kind = kindForMilestone(track.milestone);
  if (kind === "sound_design" && paletteReadiness(track.palette).ready) return "arrangement";
  return kind;
}
