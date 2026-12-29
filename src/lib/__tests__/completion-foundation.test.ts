import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  STARTER_SECTIONS,
  addSectionSchema,
  hasPlayableStructure,
  sectionCaption,
  sectionFromRow,
  summarizeArrangement,
  toSectionStatus,
  unsettledSections,
  type TrackSectionRow,
} from "@/lib/arrangement";
import {
  carouselNeighbours,
  readSelectedTrackParam,
  resolveSelectedTrack,
  selectedTrackHref,
} from "@/lib/dashboard/selection";
import {
  currentEstimate,
  formatHoursRemaining,
  isNewEstimate,
  parseHours,
  remainingSortValue,
  roundHours,
} from "@/lib/estimates";
import { goalLabel, goalProgress } from "@/lib/goals";
import { hasHandoffContent, parseGoalNote } from "@/lib/handoff";
import {
  MILESTONE_DONE_WHEN,
  MILESTONE_KEYS,
  MILESTONE_LABELS,
  milestoneFromLegacyStages,
  toMilestoneKey,
  trackMilestone,
} from "@/lib/milestones";
import { planNextAction } from "@/lib/next-action";
import { countOutcomes, type OutcomeEvent } from "@/lib/outcomes";
import { PIPELINE_SORTS, sortPipeline } from "@/lib/pipeline";

describe("milestones", () => {
  it("has the six from the roadmap, each with a definition of done", () => {
    expect(MILESTONE_KEYS).toEqual([
      "ideation",
      "sound_design",
      "arrangement",
      "refinement",
      "mixing",
      "finish",
    ]);
    for (const key of MILESTONE_KEYS) {
      expect(MILESTONE_LABELS[key]).toBeTruthy();
      expect(MILESTONE_DONE_WHEN[key]).toBeTruthy();
    }
  });

  it("reads the two renamed stages and refuses anything unknown", () => {
    expect(toMilestoneKey("idea")).toBe("ideation");
    expect(toMilestoneKey("mastering")).toBe("finish");
    expect(toMilestoneKey("refinement")).toBe("refinement");
    expect(toMilestoneKey("suno")).toBeNull();
    expect(toMilestoneKey(null)).toBeNull();
    // Not fooled by inherited property names.
    expect(toMilestoneKey("constructor")).toBeNull();
  });

  it("reads a track nobody has pointed anywhere as the start", () => {
    expect(trackMilestone({ milestone: "mixing" })).toBe("mixing");
    expect(trackMilestone({ milestone: null })).toBe("ideation");
    // A database without 0040 has no column: undefined reads as "not chosen".
    expect(trackMilestone({})).toBe("ideation");
    expect(trackMilestone({ milestone: "nonsense" })).toBe("ideation");
  });
});

// The five percentage bars are retired. Migration 0046 stores what they
// implied in `tracks.milestone`; until a database has run it, the loader asks
// the same question of the old rows for a track with no milestone. Two
// spellings of one rule — SQL and TypeScript — so they are checked against
// each other.
describe("the milestone the retired stage bars imply", () => {
  const stage = (stage_key: string, percent: number | null, complete = false) => ({
    stage_key,
    complete,
    percent,
  });

  it("is the first stage that is missing or not finished", () => {
    expect(
      milestoneFromLegacyStages([
        stage("idea", 100, true),
        stage("sound_design", 100),
        stage("arrangement", 40),
      ]),
    ).toBe("arrangement");
    expect(milestoneFromLegacyStages([])).toBe("ideation");
    // A later stage being finished does not skip an earlier one that is not.
    expect(milestoneFromLegacyStages([stage("mixing", 100, true)])).toBe("ideation");
  });

  it("is Finish once all five are done, and never Refinement", () => {
    const keys = ["idea", "sound_design", "arrangement", "mixing", "mastering"];
    expect(milestoneFromLegacyStages(keys.map((k) => stage(k, null, true)))).toBe("finish");
    for (let done = 0; done <= keys.length; done++) {
      const rows = keys.map((k, i) => stage(k, i < done ? 100 : 0));
      expect(milestoneFromLegacyStages(rows)).not.toBe("refinement");
    }
  });

  it("is the mapping migration 0046 writes", () => {
    const sql = readFileSync(
      path.resolve(__dirname, "../../../supabase/migrations/0046_milestone_from_stages.sql"),
      "utf8",
    );
    const rows = [...sql.matchAll(/\((\d),\s*'([a-z_]+)',\s*'([a-z_]+)'\)/g)].map((m) => ({
      pos: Number(m[1]),
      stage: m[2],
      milestone: m[3],
    }));
    expect(rows.map((r) => r.pos)).toEqual([1, 2, 3, 4, 5]);
    rows.forEach((row, index) => {
      // Everything before this stage finished, this one and the rest not.
      const stages = rows.map((r, i) => stage(r.stage, i < index ? 100 : 0));
      expect(milestoneFromLegacyStages(stages)).toBe(row.milestone);
    });
    // All five finished falls through to the SQL's coalesce.
    expect(sql).toMatch(/\),\s*'finish'\s*\)\s*where t\.milestone is null/);
  });

  it("is read only for tracks with no milestone, and tolerates the table being gone", () => {
    const loader = readFileSync(path.resolve(__dirname, "../data/tracks.ts"), "utf8");
    const fn = loader.slice(
      loader.indexOf("async function suggestLegacyMilestones"),
      loader.indexOf("async function attachDetails"),
    );
    expect(fn).toContain("toMilestoneKey(t.milestone) == null");
    expect(fn).toContain("if (unset.length === 0) return suggested;");
    expect(fn).toContain("if (isMissingTable(error)) return suggested;");
    // Nothing else in the app reads the table.
    expect(loader.match(/from\("track_stages"\)/g)).toHaveLength(1);
  });
});

describe("hours remaining", () => {
  it("never prints an unestimated track as zero", () => {
    expect(formatHoursRemaining(null)).toBe("Unestimated");
    expect(formatHoursRemaining(undefined)).toBe("Unestimated");
    expect(formatHoursRemaining(0)).toBe("~0 h");
    expect(formatHoursRemaining(3.5)).toBe("~3.5 h");
  });

  it("reads what a person types, and an empty field as no estimate", () => {
    expect(parseHours("3.5")).toBe(3.5);
    expect(parseHours("3,5")).toBe(3.5);
    expect(parseHours(" 4h ")).toBe(4);
    expect(parseHours("2 hours")).toBe(2);
    expect(parseHours("")).toBeNull();
    expect(parseHours("soon")).toBeNull();
    expect(parseHours("-1")).toBeNull();
    expect(parseHours("1000")).toBeNull();
  });

  it("keeps estimates to a quarter hour", () => {
    expect(roundHours(3.1)).toBe(3);
    expect(roundHours(3.13)).toBe(3.25);
  });

  it("only logs an estimate that changed", () => {
    expect(isNewEstimate(null, 4)).toBe(true);
    expect(isNewEstimate(4, 4)).toBe(false);
    expect(isNewEstimate(4, 4.05)).toBe(false);
    expect(isNewEstimate(4, 6)).toBe(true);
    expect(isNewEstimate(4, null)).toBe(false);
  });

  it("takes the newest entry as current, and sorts the unknown last", () => {
    const points = [
      { hours: 8, at: "2026-01-01T00:00:00Z", sessionId: null },
      { hours: 10, at: "2026-01-03T00:00:00Z", sessionId: "s" },
    ];
    expect(currentEstimate(points)?.hours).toBe(10);
    expect(currentEstimate([])).toBeNull();
    expect(remainingSortValue(null)).toBeGreaterThan(remainingSortValue(999));
  });
});

describe("arrangement", () => {
  const row = (over: Partial<TrackSectionRow>): TrackSectionRow =>
    ({
      id: "s1",
      track_id: "t1",
      name: "Intro",
      bars: 8,
      status: "established",
      notes: null,
      sort_order: 0,
      status_changed_at: null,
      created_at: "2026-01-01T00:00:00Z",
      ...over,
    }) as TrackSectionRow;

  it("reads rows defensively: unknown status and a zero length are not facts", () => {
    expect(sectionFromRow(row({ status: "perfect", bars: 0 }))).toMatchObject({
      status: "not_arranged",
      bars: null,
      notes: "",
    });
    expect(toSectionStatus("issue")).toBe("issue");
  });

  it("captions a section the way the reference does", () => {
    expect(sectionCaption({ bars: 8, status: "needs_work" })).toBe("8 bars · needs work");
    expect(sectionCaption({ bars: 1, status: "established" })).toBe("1 bar · established");
    expect(sectionCaption({ bars: null, status: "not_arranged" })).toBe("not arranged");
  });

  it("summarizes and decides whether there is a playable structure", () => {
    const sections = [
      { status: "established" as const, bars: 8 },
      { status: "needs_work" as const, bars: 16 },
      { status: "issue" as const, bars: null },
    ];
    expect(summarizeArrangement(sections)).toEqual({
      total: 3,
      established: 1,
      needsWork: 1,
      issues: 1,
      notArranged: 0,
      bars: 24,
    });
    expect(summarizeArrangement([]).bars).toBeNull();
    // Needs-work and issue sections exist in some form: still playable.
    expect(hasPlayableStructure(sections)).toBe(true);
    expect(hasPlayableStructure([...sections, { status: "not_arranged" as const }])).toBe(false);
    expect(hasPlayableStructure([])).toBe(false);
    expect(unsettledSections(sections)).toHaveLength(2);
  });

  it("offers a starter shape that passes its own schema", () => {
    for (const s of STARTER_SECTIONS) {
      expect(
        addSectionSchema.safeParse({
          trackId: "11111111-1111-4111-8111-111111111111",
          ...s,
        }).success,
      ).toBe(true);
    }
  });
});

describe("planNextAction — the hand-off writes into the task list's order", () => {
  const tasks = [
    { id: "a", description: "Tighten the drop" },
    { id: "b", description: "Rewrite  the bridge" },
    { id: "c", description: "Bounce a draft" },
  ];

  it("does nothing for an empty note or what is already on top", () => {
    expect(planNextAction(tasks, "  ")).toEqual({ kind: "keep" });
    expect(planNextAction(tasks, "tighten the DROP")).toEqual({ kind: "keep" });
  });

  it("promotes an existing task rather than duplicating it", () => {
    expect(planNextAction(tasks, "rewrite the bridge")).toEqual({
      kind: "promote",
      taskId: "b",
      orderedIds: ["b", "a", "c"],
    });
  });

  it("creates a task when the note names something new", () => {
    expect(planNextAction(tasks, " Automate the  filter ")).toEqual({
      kind: "create",
      description: "Automate the filter",
      orderedIds: ["a", "b", "c"],
    });
    expect(planNextAction([], "First thing")).toMatchObject({ kind: "create" });
  });
});

describe("hand-offs", () => {
  it("reads the goal line sessions wrote before the columns existed", () => {
    expect(parseGoalNote("**Goal:** Finish the bassline — reached\nKept take 3")).toEqual({
      goal: "Finish the bassline",
      goalAchieved: true,
      rest: "Kept take 3",
    });
    expect(parseGoalNote("**Goal:** Sketch a bridge — not reached").goalAchieved).toBe(false);
    expect(parseGoalNote("**Goal:** Sketch a bridge").goalAchieved).toBeNull();
  });

  it("treats only the first line as a goal", () => {
    const note = "Good session\n**Goal:** not really";
    expect(parseGoalNote(note)).toEqual({ goal: null, goalAchieved: null, rest: note });
    expect(parseGoalNote(null).goal).toBeNull();
  });

  it("knows a session that handed nothing on", () => {
    expect(hasHandoffContent({ whatChanged: null, goal: null, next: null })).toBe(false);
    expect(hasHandoffContent({ whatChanged: null, goal: null, next: "Mix the drums" })).toBe(true);
  });
});

describe("selected track", () => {
  const pinned = [{ id: "a" }, { id: "b" }, { id: "c" }];

  it("falls back to the top of the shortlist", () => {
    expect(resolveSelectedTrack(pinned, "b")).toEqual({ track: { id: "b" }, index: 1 });
    expect(resolveSelectedTrack(pinned, null)?.index).toBe(0);
    // Unpinned since the link was made: not an error, just the default.
    expect(resolveSelectedTrack(pinned, "gone")?.index).toBe(0);
    expect(resolveSelectedTrack([], "a")).toBeNull();
  });

  it("keeps the URL bare for the default and preserves other params", () => {
    expect(selectedTrackHref("", "b", false)).toBe("/?track=b");
    expect(selectedTrackHref("track=b", "a", true)).toBe("/");
    expect(selectedTrackHref("layout=x&track=b", "c", false)).toBe("/?layout=x&track=c");
    expect(selectedTrackHref("layout=x&track=b", "a", true)).toBe("/?layout=x");
  });

  it("reads the param defensively", () => {
    expect(readSelectedTrackParam(["a", "b"])).toBe("a");
    expect(readSelectedTrackParam("")).toBeNull();
    expect(readSelectedTrackParam("x".repeat(65))).toBeNull();
    expect(readSelectedTrackParam(undefined)).toBeNull();
  });

  it("wraps the carousel, and has none for a single track", () => {
    expect(carouselNeighbours(pinned, 0)).toEqual({ previous: { id: "c" }, next: { id: "b" } });
    expect(carouselNeighbours(pinned, 2)?.next).toEqual({ id: "a" });
    expect(carouselNeighbours([{ id: "a" }], 0)).toBeNull();
  });
});

describe("pipeline sorts", () => {
  const items = [
    { id: "a", hoursRemaining: 12, lastWorkedAt: "2026-01-02T00:00:00Z", milestone: "mixing" as const },
    { id: "b", hoursRemaining: null, lastWorkedAt: null, milestone: "ideation" as const },
    { id: "c", hoursRemaining: 2, lastWorkedAt: "2026-01-05T00:00:00Z", milestone: "finish" as const },
    { id: "d", hoursRemaining: null, lastWorkedAt: "2026-01-01T00:00:00Z", milestone: "mixing" as const },
  ];
  const ids = (sort: (typeof PIPELINE_SORTS)[number]) => sortPipeline(items, sort).map((i) => i.id);

  it("keeps the hand-set order for priority", () => {
    expect(ids("priority")).toEqual(["a", "b", "c", "d"]);
  });

  it("puts least remaining first and the unestimated last, in priority order", () => {
    expect(ids("remaining")).toEqual(["c", "a", "b", "d"]);
  });

  it("puts the most recently worked first and never-worked last", () => {
    expect(ids("recent")).toEqual(["c", "a", "d", "b"]);
  });

  it("puts the closest to finish first, ties in priority order", () => {
    expect(ids("stage")).toEqual(["c", "a", "d", "b"]);
  });
});

describe("outcomes", () => {
  const NOW = new Date(2026, 0, 15, 12); // a Thursday
  const at = (day: number) => new Date(2026, 0, day, 10).toISOString();
  const events: OutcomeEvent[] = [
    { kind: "goal", at: at(13), trackId: "t" },
    { kind: "goal", at: at(14), trackId: "t" },
    { kind: "goal", at: at(5), trackId: "t" }, // last week
    { kind: "section", at: at(12), trackId: "t" },
    { kind: "bounce", at: at(20), trackId: "t" }, // the future is not "so far"
  ];

  it("counts one kind inside a window", () => {
    expect(countOutcomes(events, "goal", new Date(2026, 0, 12), NOW)).toBe(2);
    expect(countOutcomes(events, "bounce", new Date(2026, 0, 12), NOW)).toBe(0);
  });

  it("measures outcome goals from events, over the same week as every other goal", () => {
    const progress = goalProgress({
      goal: { metric: "goals_reached", target: 3, period: "week" },
      sessions: [],
      tasks: [],
      outcomes: events,
      now: NOW,
    });
    expect(progress).toMatchObject({ value: 2, done: false, valueText: "2 / 3" });
    expect(
      goalProgress({
        goal: { metric: "sections", target: 1, period: "week" },
        sessions: [],
        tasks: [],
        outcomes: events,
        now: NOW,
      }).done,
    ).toBe(true);
  });

  it("reads as none, not as an error, when no outcome series is passed", () => {
    const goal = { metric: "bounces" as const, target: 1, period: "month" as const };
    expect(goalProgress({ goal, sessions: [], tasks: [], now: NOW }).value).toBe(0);
    expect(goalLabel(goal)).toBe("1 bounce exported this month");
  });
});
