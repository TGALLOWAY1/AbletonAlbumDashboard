import { estimateTrend } from "@/lib/estimate-trend";
import { formatHoursNumber } from "@/lib/estimates";
import { listeningStatus } from "@/lib/listening";
import { MILESTONE_LABELS, milestoneIndex, type MilestoneKey } from "@/lib/milestones";
import { paletteReadiness } from "@/lib/palette";
import {
  kindForMilestone,
  SESSION_KIND_INFO,
  TRACK_SESSION_KINDS,
  type SessionKind,
} from "@/lib/session-kinds";
import { planSession, type PlannerTrack, type SessionPlan } from "@/lib/session-planner";

/**
 * Which session to run next: every kind of session this song could take,
 * planned, then ranked by **completion impact** and **fit**.
 *
 * `planSession` answers "what would a sound-design session be?". This answers
 * the question before it — "sound design, or something else?" — and it is
 * deliberately not a black box. Each candidate is scored from facts the track
 * already holds, every fact that moved the score is kept as a sentence, and
 * the surface prints those sentences. A recommendation the user cannot
 * question is one they cannot trust, so there is no weight here without words
 * attached.
 *
 * Two things it never does: pick at random, and invent work. A plan that is
 * only a prompt to set something up (`grounded: false`) can still be offered
 * — sometimes listing the sounds *is* the next step — but it ranks below
 * anything real.
 *
 * Pure. `now` is passed in; with `now` null (the server's render, before the
 * browser knows what day it is) the clock-dependent signals are skipped
 * rather than guessed.
 */
export const ENERGY_LEVELS = ["low", "medium", "high"] as const;
export type Energy = (typeof ENERGY_LEVELS)[number];
export const DEFAULT_ENERGY: Energy = "medium";

export const ENERGY_LABELS: Record<Energy, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
};

export function isEnergy(value: unknown): value is Energy {
  return typeof value === "string" && (ENERGY_LEVELS as readonly string[]).includes(value);
}

export type SessionRecommendation = {
  kind: SessionKind;
  plan: SessionPlan;
  /**
   * Roughly how long the plan's work is, when the track says: the tasks'
   * own estimates, or the planner's per-item figure for sounds and sections.
   * Null when nothing gives a length — never a guess.
   */
  workMinutes: number | null;
  score: number;
  /** Why this, most important first. Each line is a fact about the track. */
  why: string[];
  /** A reason to think twice — it does not fit the time or the energy. */
  caveat: string | null;
};

/** How much creative energy a kind of session asks for. */
const ENERGY_DEMAND: Record<SessionKind, Energy> = {
  listen: "low",
  refinement: "medium",
  mixing: "medium",
  completion: "medium",
  sound_design: "high",
  arrangement: "high",
  create: "high",
  build: "medium",
  perform: "high",
};

/** The shortest session a kind is worth opening for, in minutes. */
const MIN_USEFUL_MINUTES: Partial<Record<SessionKind, number>> = {
  sound_design: 30,
  arrangement: 30,
  mixing: 30,
};

const RANK: Record<Energy, number> = { low: 0, medium: 1, high: 2 };

/** The milestone a kind of session belongs to. Listening belongs to all. */
const MILESTONE_OF_KIND: Partial<Record<SessionKind, MilestoneKey>> = {
  sound_design: "sound_design",
  arrangement: "arrangement",
  refinement: "refinement",
  mixing: "mixing",
  completion: "finish",
};

type Signal = { weight: number; text: string | null };

function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** The length of a plan's work, when the track gives one. */
function workMinutesOf(plan: SessionPlan, track: PlannerTrack): number | null {
  if (plan.tasks.length > 0 && plan.tasks.every((t) => t.estimatedMinutes != null)) {
    return plan.tasks.reduce((sum, t) => sum + (t.estimatedMinutes ?? 0), 0);
  }
  if (!plan.grounded) return null;
  if (plan.kind === "sound_design") {
    const gaps = paletteReadiness(track.palette).gaps.length;
    return gaps > 0 ? Math.min(gaps, Math.max(1, Math.floor(plan.minutes / 15))) * 15 : null;
  }
  if (plan.kind === "arrangement") {
    const open = track.sections.filter((s) => s.status !== "established").length;
    return open > 0 ? Math.min(open, Math.max(1, Math.floor(plan.minutes / 20))) * 20 : null;
  }
  return null;
}

/**
 * Is deciding-about-observations what this refinement plan is? That is
 * low-energy work even though refinement in general is not.
 */
function isTriage(plan: SessionPlan, track: PlannerTrack): boolean {
  return plan.kind === "refinement" && plan.tasks.length === 0 && track.pendingObservations > 0;
}

function score(
  kind: SessionKind,
  plan: SessionPlan,
  track: PlannerTrack,
  minutes: number,
  energy: Energy,
  now: Date | null,
): SessionRecommendation {
  const signals: Signal[] = [];
  const add = (weight: number, text: string | null = null) => signals.push({ weight, text });

  // ---- impact: what moves this song toward finished ---------------------

  if (kind === kindForMilestone(track.milestone)) {
    add(30, `It is where the song is: ${MILESTONE_LABELS[track.milestone]}.`);
  }

  const requiredInPlan = plan.tasks.filter((t) => t.priority === "required").length;

  // Work that belongs to a later milestone is premature unless the song has
  // been put into completion mode or the plan holds required work. Going
  // *back* a milestone is normal and costs nothing.
  const home = MILESTONE_OF_KIND[kind];
  if (home && !track.completing && requiredInPlan === 0) {
    const ahead = milestoneIndex(home) - milestoneIndex(track.milestone);
    if (ahead > 0) add(-8 * ahead);
  }
  if (requiredInPlan > 0) {
    add(
      20 + Math.min(15, (requiredInPlan - 1) * 5),
      `${plural(requiredInPlan, "required task")} in this session.`,
    );
  }

  const readiness = paletteReadiness(track.palette);
  const unsettled = track.sections.filter((s) => s.status !== "established").length;
  const empty = track.sections.filter((s) => s.status === "not_arranged").length;

  switch (kind) {
    case "sound_design": {
      if (readiness.gaps.length > 0) {
        const waiting = readiness.gaps.filter((g) => g.sectionId != null).length;
        add(
          waiting > 0 ? 28 : 22,
          waiting > 0
            ? `${plural(readiness.gaps.length, "required sound")} missing — ${waiting === 1 ? "one section is" : `${waiting} sections are`} waiting on ${waiting === 1 ? "it" : "them"}.`
            : `${plural(readiness.gaps.length, "required sound")} still missing from the palette.`,
        );
      }
      break;
    }
    case "arrangement": {
      if (unsettled > 0) {
        add(
          empty > 0 ? 26 : 18,
          empty > 0
            ? `${plural(empty, "section")} still empty — the song does not play through yet.`
            : `${plural(unsettled, "section")} not established yet.`,
        );
      }
      // Arranging on top of missing sounds is allowed (that is what a
      // placeholder is for), but it is not the highest-leverage move.
      if (readiness.gaps.length > 0 && track.milestone === "sound_design") add(-6);
      break;
    }
    case "listen": {
      if (now) {
        const status = listeningStatus(track.listening, now);
        if (status.state === "new_bounce") {
          add(
            34,
            status.daysSince == null
              ? "There is a bounce you have not listened to here yet."
              : "There is a new bounce you have not heard.",
          );
        } else if (status.state === "overdue") {
          add(16, `You have not heard this song for ${status.daysSince} days.`);
        } else if (status.state === "due") {
          add(6, "You have not listened to it today.");
        } else if (status.state === "heard_today") {
          add(-30);
        }
        if (track.lastWorkedAt) {
          const days = Math.floor((now.getTime() - new Date(track.lastWorkedAt).getTime()) / 86_400_000);
          if (days >= 7 && status.state !== "no_bounce") {
            add(10, `Not worked on for ${days} days — listening is the quickest way back in.`);
          }
        }
      }
      // Listening with a pile of undecided observations adds to the pile.
      if (track.pendingObservations >= 5) add(-10);
      break;
    }
    case "refinement": {
      if (track.pendingObservations > 0) {
        add(
          14 + Math.min(12, track.pendingObservations * 2),
          `${plural(track.pendingObservations, "observation")} from listening ${track.pendingObservations === 1 ? "is" : "are"} waiting on a decision.`,
        );
      }
      break;
    }
    case "completion": {
      if (track.completing) add(26, "The song is in completion mode: required work comes first.");
      const required = track.tasks.filter((t) => t.priority === "required").length;
      if (required > 0 && requiredInPlan === 0) {
        add(12, `${plural(required, "required task")} open on this song.`);
      }
      break;
    }
    default:
      break;
  }

  // A plan with tasks of its own kind is more concrete than one borrowing
  // the top of the list.
  if (plan.grounded && plan.tasks.length > 0 && requiredInPlan === 0) add(8);

  // The estimate trend, as the user's own figures tell it.
  if (now) {
    const trend = estimateTrend(track.estimates, now);
    if (trend.state === "trend" && trend.direction === "growing") {
      const grew = `Your estimate has grown by ${formatHoursNumber(trend.delta)} h`;
      if (kind === "completion") add(10, `${grew} — required work first keeps the finish line still.`);
      if (isTriage(plan, track)) add(16, `${grew} — deciding what is in scope will settle it.`);
      if (kind === "sound_design" || kind === "arrangement") add(track.completing ? -12 : -4);
    }
  }

  // Completion mode narrows what is worth offering.
  if (track.completing) {
    if (kind === "sound_design" && readiness.gaps.length === 0) add(-25);
    if (kind === "arrangement" && unsettled === 0) add(-25);
  }

  if (!plan.grounded) add(-28);

  // ---- fit: does it suit the sitting -------------------------------------

  const workMinutes = workMinutesOf(plan, track);
  let caveat: string | null = null;

  const minimum = MIN_USEFUL_MINUTES[kind];
  if (minimum && minutes < minimum && plan.grounded) {
    add(-14);
    caveat = `${minutes} minutes is short for ${SESSION_KIND_INFO[kind].label.toLowerCase()} — you would start it, not finish it.`;
  } else if (workMinutes != null) {
    if (workMinutes <= minutes) {
      add(10, `It fits: about ${workMinutes} minutes of work in your ${minutes}.`);
    } else if (workMinutes > minutes * 1.5) {
      add(-12);
      caveat = `About ${workMinutes} minutes of work — more than the ${minutes} you have.`;
    }
  } else if (kind === "listen" || isTriage(plan, track)) {
    add(6, minutes <= 20 ? `It fits a short sitting.` : null);
  }

  const demand: Energy = isTriage(plan, track) ? "low" : ENERGY_DEMAND[kind];
  const gap = RANK[energy] - RANK[demand];
  if (gap === 0) {
    add(
      15,
      energy === "low"
        ? "Suits low energy: it asks for attention, not invention."
        : energy === "high"
          ? "A good use of high energy: this is the creative heavy lifting."
          : null,
    );
  } else if (gap === -2) {
    add(-22);
    caveat ??= "This is demanding work for a low-energy sitting.";
  } else if (gap === -1) {
    add(-8);
  } else if (gap === 2) {
    // High energy on a low-demand job is not wrong, only a waste of it.
    add(-10);
  }

  const total = signals.reduce((sum, s) => sum + s.weight, 0);
  const why = signals
    .filter((s): s is { weight: number; text: string } => s.weight > 0 && s.text != null)
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 3)
    .map((s) => s.text);

  return { kind, plan, workMinutes, score: total, why, caveat };
}

/**
 * Every session this song could take, best first. Ties keep the picker's
 * order, so the ranking is stable from one render to the next.
 */
export function recommendSessions(input: {
  track: PlannerTrack;
  minutes: number;
  energy: Energy;
  now: Date | null;
}): SessionRecommendation[] {
  const { track, energy, now } = input;
  const minutes = Math.max(5, Math.round(input.minutes));
  return TRACK_SESSION_KINDS.map((kind, index) => ({
    index,
    rec: score(kind, planSession({ track, minutes, kind }), track, minutes, energy, now),
  }))
    .sort((a, b) => b.rec.score - a.rec.score || a.index - b.index)
    .map(({ rec }) => rec);
}

/**
 * The recommendations worth showing: the grounded ones, or — for a song with
 * nothing to go on at all — the single best first step. Never an empty list
 * for a track, and never padded with prompts when real work exists.
 */
export function topRecommendations(
  ranked: readonly SessionRecommendation[],
  limit = 3,
): SessionRecommendation[] {
  const grounded = ranked.filter((r) => r.plan.grounded);
  if (grounded.length === 0) return ranked.slice(0, 1);
  // Two kinds can arrive at the same piece of work — a required refinement
  // task is also what a completion session would take first. Offering it
  // twice is not a choice, so the lower-ranked copy is dropped.
  const seen = new Set<string>();
  const distinct = grounded.filter((r) => {
    if (seen.has(r.plan.objective)) return false;
    seen.add(r.plan.objective);
    return true;
  });
  // Past the first, only what the ranking is actually in favour of.
  return distinct.filter((r, index) => index === 0 || r.score > 0).slice(0, limit);
}
