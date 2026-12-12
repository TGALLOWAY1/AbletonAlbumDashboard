import type { MilestoneKey } from "@/lib/milestones";

/**
 * Session kinds: what a session is *for*, and so what it should leave behind.
 *
 * Separate from the user's own session types (`session_types`), which colour
 * the history and can be renamed or archived. A kind is a fixed vocabulary of
 * nine (`sessions.workflow`, migration 0041), and the point of each is its
 * expected output: a sound-design session that ends with no new sound did not
 * do its job, however long it ran. Keeping the kinds apart is what lets sound
 * design and arrangement be two different sittings — the arrangement kind
 * carries a rule saying so.
 */
export const SESSION_KINDS = [
  "sound_design",
  "arrangement",
  "listen",
  "refinement",
  "mixing",
  "completion",
  "create",
  "build",
  "perform",
] as const;
export type SessionKind = (typeof SESSION_KINDS)[number];

export type SessionKindInfo = {
  label: string;
  /** What the session should have produced by the time it stops. */
  output: string;
  /** How to tell it is done — phrased so it can be answered yes or no. */
  doneWhen: string;
  /** A constraint that keeps the session what it is, when it has one. */
  rule?: string;
  /** Whether it is about one song. Create, Build and Perform are not. */
  needsTrack: boolean;
};

export const SESSION_KIND_INFO: Record<SessionKind, SessionKindInfo> = {
  sound_design: {
    label: "Sound Design",
    output: "Missing sounds created; usable palette expanded",
    doneWhen: "The sounds you set out to make are saved and marked ready in the palette.",
    rule: "Make ingredients, not a song: save each sound and move on rather than arranging with it.",
    needsTrack: true,
  },
  arrangement: {
    label: "Arrangement",
    output: "Playable song structure or completed sections",
    doneWhen: "The section plays through from start to end, even if roughly.",
    rule: "Use the sounds you have. If one is missing, note it as a placeholder and keep arranging.",
    needsTrack: true,
  },
  listen: {
    label: "Listen & Identify",
    output: "Timestamped improvement observations",
    doneWhen: "You have listened to the whole bounce and captured what stood out.",
    rule: "Listen, don't fix: capture the observation and keep the song playing.",
    needsTrack: true,
  },
  refinement: {
    label: "Refinement",
    output: "Specific creative issues resolved",
    doneWhen: "The issues you picked are fixed, or you know exactly why not.",
    needsTrack: true,
  },
  mixing: {
    label: "Mixing",
    output: "Technical and balance issues improved",
    doneWhen: "The mix problems you picked no longer stand out on a fresh listen.",
    needsTrack: true,
  },
  completion: {
    label: "Completion",
    output: "Mandatory blockers resolved; finished export",
    doneWhen: "Nothing required is left open, or the final export exists.",
    rule: "Required work only. Park every new idea instead of starting it.",
    needsTrack: true,
  },
  create: {
    label: "Create",
    output: "New musical material or constrained exploration",
    doneWhen: "There is something new you could come back to: a loop, a sketch, a recording.",
    needsTrack: false,
  },
  build: {
    label: "Build",
    output: "Reusable production assets",
    doneWhen: "A preset, rack, template or sample is saved where you will find it again.",
    needsTrack: false,
  },
  perform: {
    label: "Perform",
    output: "Recorded performance or practice outcome",
    doneWhen: "You have a take recorded, or a note of what the practice changed.",
    needsTrack: false,
  },
};

export function isSessionKind(value: unknown): value is SessionKind {
  return typeof value === "string" && (SESSION_KINDS as readonly string[]).includes(value);
}

export function toSessionKind(value: unknown): SessionKind | null {
  return isSessionKind(value) ? value : null;
}

/** The kinds that are about one song, in the order a picker lists them. */
export const TRACK_SESSION_KINDS = SESSION_KINDS.filter(
  (k) => SESSION_KIND_INFO[k].needsTrack,
);

/**
 * The kind of session a milestone most naturally calls for. A starting
 * suggestion for the planner's picker, never a restriction: a song at Mixing
 * can still take a sound-design session.
 */
const KIND_FOR_MILESTONE: Record<MilestoneKey, SessionKind> = {
  ideation: "create",
  sound_design: "sound_design",
  arrangement: "arrangement",
  refinement: "refinement",
  mixing: "mixing",
  finish: "completion",
};

export function kindForMilestone(milestone: MilestoneKey): SessionKind {
  return KIND_FOR_MILESTONE[milestone];
}

/** `?kind=` on the focus runner. */
export const SESSION_KIND_PARAM = "kind";

/**
 * `?start=1` on the focus runner: begin the session on arrival instead of
 * waiting for Start. The runner uses it once and takes it out of the URL, so
 * neither Back nor a reload can start a second session.
 */
export const FOCUS_START_PARAM = "start";

export function focusHref(
  trackId: string | null,
  options: {
    kind?: SessionKind | null;
    minutes?: number | null;
    start?: boolean;
  } = {},
): string {
  const params = new URLSearchParams();
  if (options.kind) params.set(SESSION_KIND_PARAM, options.kind);
  if (options.minutes && options.minutes > 0) params.set("minutes", String(options.minutes));
  if (options.start) params.set(FOCUS_START_PARAM, "1");
  const qs = params.toString();
  return `${trackId ? `/focus/${trackId}` : "/focus/new"}${qs ? `?${qs}` : ""}`;
}
