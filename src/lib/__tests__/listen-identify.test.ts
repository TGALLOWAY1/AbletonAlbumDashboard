import { describe, expect, it } from "vitest";
import type { TrackSection } from "@/lib/arrangement";
import {
  buildImprovements,
  effortBucket,
  filterImprovements,
  groupImprovements,
  NO_FILTER,
  selectionText,
  sessionGoalFor,
  sessionMinutesFor,
  summarizeSelection,
} from "@/lib/improvements";
import {
  byListeningNeed,
  listeningStatus,
  listeningText,
  summarizeListening,
} from "@/lib/listening";
import {
  DEFAULT_QUICK_TAGS,
  formatTimestamp,
  groupObservations,
  isPending,
  MAX_QUICK_TAGS,
  observationFromRow,
  quickTagsSchema,
  readQuickTags,
  sectionAt,
  sectionTimeline,
  sharedSectionId,
  stageForObservations,
  suggestTaskDescription,
  toObservationCategory,
  toTaskPriority,
  type Observation,
} from "@/lib/observations";
import { quickActionTarget } from "@/lib/quick-actions";
import { planSession, type PlannerTrack } from "@/lib/session-planner";
import { listenHref, refineHref } from "@/lib/track-links";
import type { ActionRow } from "@/lib/types";

const TRACK = "b0000000-0000-4000-8000-000000000001";

function obs(over: Partial<Observation> = {}): Observation {
  return {
    id: over.id ?? `o-${Math.random()}`,
    trackId: TRACK,
    versionId: "v1",
    versionLabel: "Bounce v2",
    timeSeconds: 24,
    sectionId: null,
    sectionName: "",
    category: "fills",
    label: "Add fill",
    note: "",
    status: "open",
    actionId: null,
    createdAt: "2026-12-01T10:00:00Z",
    ...over,
  };
}

function task(id: string, over: Partial<ActionRow> = {}): ActionRow {
  return {
    id,
    track_id: TRACK,
    owner_id: null,
    description: id,
    category: "refinement",
    estimated_minutes: null,
    sort_order: null,
    section_id: null,
    priority: null,
    completed_at: null,
    created_at: "2026-12-01T10:00:00Z",
    ...over,
  } as ActionRow;
}

function section(name: string, bars: number | null): TrackSection {
  return { id: name, name, bars, status: "needs_work", notes: "" };
}

describe("observation vocabulary", () => {
  it("reads an unknown stored category as a plain note rather than failing", () => {
    expect(toObservationCategory("fills")).toBe("fills");
    expect(toObservationCategory("something-new")).toBe("note");
    expect(toObservationCategory(null)).toBe("note");
  });

  it("offers a small default capture row that includes a positive tag", () => {
    expect(DEFAULT_QUICK_TAGS.length).toBeLessThanOrEqual(MAX_QUICK_TAGS);
    expect(DEFAULT_QUICK_TAGS.some((t) => t.category === "positive")).toBe(true);
  });

  it("falls back to the defaults with no stored tags, and dedupes and caps stored ones", () => {
    expect(readQuickTags([])).toEqual([...DEFAULT_QUICK_TAGS]);
    expect(readQuickTags(null)).toEqual([...DEFAULT_QUICK_TAGS]);
    const many = Array.from({ length: 12 }, (_, i) => ({ category: "fills", label: `Tag ${i}` }));
    expect(readQuickTags(many)).toHaveLength(MAX_QUICK_TAGS);
    expect(
      readQuickTags([
        { category: "fills", label: "Add fill" },
        { category: "groove", label: "add FILL" },
      ]),
    ).toEqual([{ category: "fills", label: "Add fill" }]);
  });

  it("refuses an empty capture row and a tag filed under the note category", () => {
    expect(quickTagsSchema.safeParse([]).success).toBe(false);
    expect(quickTagsSchema.safeParse([{ category: "note", label: "X" }]).success).toBe(false);
    expect(quickTagsSchema.safeParse([{ category: "mixing", label: "Too loud" }]).success).toBe(true);
  });

  it("reads only required and optional as a task priority", () => {
    expect(toTaskPriority("required")).toBe("required");
    expect(toTaskPriority("optional")).toBe("optional");
    expect(toTaskPriority("deferred")).toBeNull();
    expect(toTaskPriority(null)).toBeNull();
  });
});

describe("observation rows", () => {
  it("narrows a stored row and keeps the snapshots", () => {
    const o = observationFromRow({
      id: "1",
      track_id: TRACK,
      version_id: null,
      version_label: "March bounce",
      time_seconds: "84.25" as unknown as number,
      section_id: null,
      section_name: "Drop A",
      category: "transitions",
      label: "Add riser",
      note: "",
      status: "weird",
      action_id: null,
      status_changed_at: null,
      created_at: "2026-12-01T10:00:00Z",
    });
    expect(o.timeSeconds).toBe(84.25);
    expect(o.status).toBe("open");
    expect(o.versionLabel).toBe("March bounce");
    expect(o.sectionName).toBe("Drop A");
  });

  it("counts as pending only while open and not part of a task", () => {
    expect(isPending(obs())).toBe(true);
    expect(isPending(obs({ actionId: "t1" }))).toBe(false);
    expect(isPending(obs({ status: "kept" }))).toBe(false);
    expect(isPending(obs({ status: "deferred" }))).toBe(false);
  });

  it("formats a moment as minutes and seconds", () => {
    expect(formatTimestamp(84.9)).toBe("1:24");
    expect(formatTimestamp(0)).toBe("0:00");
    expect(formatTimestamp(3725)).toBe("1:02:05");
    expect(formatTimestamp(null)).toBe("—");
  });
});

describe("sections along a bounce", () => {
  const sections = [section("Intro", 8), section("Drop", 16), section("Outro", 8)];

  it("places sections by tempo when the track has a BPM", () => {
    // 120 BPM: a bar is 2 seconds.
    const timeline = sectionTimeline(sections, 80, 120);
    expect(timeline?.basis).toBe("tempo");
    expect(timeline?.spans.map((s) => [s.start, s.end])).toEqual([
      [0, 16],
      [16, 48],
      [48, 64],
    ]);
    expect(sectionAt(timeline, 20)?.name).toBe("Drop");
    // Past the last section is a tail, not the outro.
    expect(sectionAt(timeline, 70)).toBeNull();
  });

  it("shares the length out by bar count when there is no BPM", () => {
    const timeline = sectionTimeline(sections, 64, null);
    expect(timeline?.basis).toBe("proportional");
    expect(sectionAt(timeline, 63)?.name).toBe("Outro");
  });

  it("clips sections that run past the end of the bounce", () => {
    const timeline = sectionTimeline(sections, 30, 120);
    expect(timeline?.spans.map((s) => s.name)).toEqual(["Intro", "Drop"]);
    expect(timeline?.spans[1].end).toBe(30);
  });

  it("refuses to guess when a section has no length, or there is nothing to place", () => {
    expect(sectionTimeline([section("Intro", 8), section("Drop", null)], 60, 120)).toBeNull();
    expect(sectionTimeline([], 60, 120)).toBeNull();
    expect(sectionTimeline(sections, null, 120)).toBeNull();
    expect(sectionAt(null, 10)).toBeNull();
  });
});

describe("observations into a task", () => {
  it("describes one observation as itself, with its note and place", () => {
    expect(
      suggestTaskDescription([
        obs({ note: "snare roll", timeSeconds: 84, sectionName: "Drop A" }),
      ]),
    ).toBe("Add fill — snare roll (1:24, Drop A)");
    expect(
      suggestTaskDescription([
        obs({ category: "note", label: "Note", note: "vocal too loud", timeSeconds: 34 }),
      ]),
    ).toBe("vocal too loud (0:34)");
  });

  it("names several by their shared tag, then category, then nothing", () => {
    expect(suggestTaskDescription([obs({ timeSeconds: 96 }), obs({ timeSeconds: 24 })])).toBe(
      "Add fill at 0:24, 1:36",
    );
    expect(
      suggestTaskDescription([
        obs({ category: "transitions", label: "Add riser", timeSeconds: 47 }),
        obs({ category: "transitions", label: "Add impact", timeSeconds: 128 }),
      ]),
    ).toBe("Transitions at 0:47, 2:08");
    expect(
      suggestTaskDescription([obs({ timeSeconds: 10 }), obs({ category: "mixing", label: "Level balance", timeSeconds: 20 })]),
    ).toBe("Improvements at 0:10, 0:20");
  });

  it("files the task under the stage its observations agree on", () => {
    expect(stageForObservations([obs({ category: "mixing" })])).toBe("mixing");
    expect(stageForObservations([obs({ category: "sound_design" })])).toBe("sound_design");
    expect(stageForObservations([obs({ category: "mixing" }), obs({ category: "fills" })])).toBe(
      "refinement",
    );
  });

  it("carries a section onto the task only when they all share it", () => {
    expect(sharedSectionId([obs({ sectionId: "s1" }), obs({ sectionId: "s1" })])).toBe("s1");
    expect(sharedSectionId([obs({ sectionId: "s1" }), obs({ sectionId: "s2" })])).toBeNull();
    expect(sharedSectionId([obs({ sectionId: "s1" }), obs()])).toBeNull();
  });

  it("groups for review by category in vocabulary order, and by section with none last", () => {
    const list = [
      obs({ id: "a", category: "mixing", label: "Level balance", timeSeconds: 5, sectionName: "" }),
      obs({ id: "b", category: "fills", timeSeconds: 50, sectionName: "Drop" }),
      obs({ id: "c", category: "fills", timeSeconds: 10, sectionName: "Intro" }),
    ];
    const byCategory = groupObservations(list, "category");
    expect(byCategory.map((g) => g.label)).toEqual(["Fills", "Mixing"]);
    expect(byCategory[0].observations.map((o) => o.id)).toEqual(["c", "b"]);
    expect(groupObservations(list, "section").map((g) => g.label)).toEqual([
      "Intro",
      "Drop",
      "No section",
    ]);
  });
});

describe("the refinement list", () => {
  const observations = [
    obs({ id: "o1", actionId: "t1", timeSeconds: 24, sectionName: "Intro" }),
    obs({ id: "o2", actionId: "t1", timeSeconds: 96, sectionName: "Drop" }),
    obs({ id: "o3", category: "transitions", label: "Add riser", timeSeconds: 47, sectionName: "Drop" }),
    obs({ id: "o4", category: "positive", label: "Great moment", status: "kept" }),
    obs({ id: "o5", actionId: "gone" }),
  ];
  const tasks = [
    task("t1", { description: "Drum fills", priority: "required", estimated_minutes: 15 }),
    task("t2", { description: "Unrelated task" }),
  ];
  const list = buildImprovements({ tasks, observations });

  it("holds tasks made from listening and observations still undecided — nothing else", () => {
    expect(list.map((i) => i.key)).toEqual(["task:t1", "obs:o3"]);
    expect(list[0]).toMatchObject({
      title: "Drum fills",
      priority: "required",
      estimatedMinutes: 15,
      observationIds: ["o1", "o2"],
      // Its two sources are in different sections, so it claims neither.
      sectionName: "",
    });
    expect(list[0].moments.map((m) => m.seconds)).toEqual([24, 96]);
    expect(list[1]).toMatchObject({ kind: "observation", priority: null, sectionName: "Drop" });
  });

  it("groups without counting anything twice", () => {
    for (const by of ["type", "section", "priority", "effort"] as const) {
      const groups = groupImprovements(list, by);
      expect(groups.reduce((n, g) => n + g.items.length, 0)).toBe(list.length);
    }
    expect(groupImprovements(list, "priority").map((g) => g.key)).toEqual(["required", "unset"]);
    expect(groupImprovements(list, "effort").map((g) => g.key)).toEqual(["quick", "unestimated"]);
  });

  it("filters by type, section and priority", () => {
    expect(filterImprovements(list, NO_FILTER)).toHaveLength(2);
    expect(filterImprovements(list, { ...NO_FILTER, category: "fills" }).map((i) => i.key)).toEqual(["task:t1"]);
    expect(filterImprovements(list, { ...NO_FILTER, section: "drop" }).map((i) => i.key)).toEqual(["obs:o3"]);
    expect(filterImprovements(list, { ...NO_FILTER, priority: "unset" }).map((i) => i.key)).toEqual(["obs:o3"]);
  });

  it("buckets effort and treats no estimate as its own answer", () => {
    expect(effortBucket(15)).toBe("quick");
    expect(effortBucket(30)).toBe("medium");
    expect(effortBucket(31)).toBe("long");
    expect(effortBucket(null)).toBe("unestimated");
  });

  it("totals a selection and says how much of it is unestimated", () => {
    const summary = summarizeSelection(list);
    expect(summary).toEqual({ count: 2, minutes: 15, unestimated: 1 });
    expect(selectionText(summary)).toBe("2 selected · 15m + 1 unestimated");
    expect(sessionMinutesFor(summary)).toBe(15);
    expect(sessionMinutesFor(summarizeSelection([list[1]]))).toBeNull();
    expect(sessionMinutesFor({ count: 2, minutes: 35, unestimated: 0 })).toBe(45);
  });

  it("names a session after what the selection has in common, and no more", () => {
    expect(sessionGoalFor([list[0]])).toBe("Drum fills");
    // One item has no single section, so the goal must not claim "in Drop".
    expect(sessionGoalFor(list)).toBe("Resolve 2 improvements");
    const drop = buildImprovements({
      tasks: [],
      observations: [
        obs({ id: "a", sectionName: "Drop", timeSeconds: 1 }),
        obs({ id: "b", sectionName: "Drop", timeSeconds: 2 }),
      ],
    });
    expect(sessionGoalFor(drop)).toBe("Resolve 2 fills improvements in Drop");
  });
});

describe("listening status", () => {
  const now = new Date(2026, 11, 7, 9, 0);
  const at = (daysAgo: number, hour = 20) =>
    new Date(2026, 11, 7 - daysAgo, hour, 0).toISOString();

  it("has nothing to hear without a bounce", () => {
    expect(listeningStatus({ latestBounceAt: null, lastListenedAt: null }, now).state).toBe("no_bounce");
  });

  it("flags a bounce never heard, or newer than the last listen", () => {
    const never = listeningStatus({ latestBounceAt: at(3), lastListenedAt: null }, now);
    expect(never.state).toBe("new_bounce");
    expect(listeningText(never)).toBe("Not listened to yet");
    const newer = listeningStatus({ latestBounceAt: at(1), lastListenedAt: at(2) }, now);
    expect(newer.state).toBe("new_bounce");
    expect(listeningText(newer)).toBe("New bounce to hear");
  });

  it("goes by calendar days: last night is yesterday, not today", () => {
    const lastNight = listeningStatus({ latestBounceAt: at(5), lastListenedAt: at(1, 23) }, now);
    expect(lastNight.state).toBe("due");
    expect(listeningText(lastNight)).toBe("Heard yesterday");
    const today = listeningStatus(
      { latestBounceAt: at(5), lastListenedAt: new Date(2026, 11, 7, 7, 0).toISOString() },
      now,
    );
    expect(today.state).toBe("heard_today");
  });

  it("is overdue after three days", () => {
    expect(listeningStatus({ latestBounceAt: at(9), lastListenedAt: at(2) }, now).state).toBe("due");
    const overdue = listeningStatus({ latestBounceAt: at(9), lastListenedAt: at(3) }, now);
    expect(overdue.state).toBe("overdue");
    expect(listeningText(overdue)).toBe("Not heard for 3 days");
  });

  it("summarizes over the songs that can be heard and orders by need", () => {
    const statuses = [
      listeningStatus({ latestBounceAt: at(5), lastListenedAt: new Date(2026, 11, 7, 7).toISOString() }, now),
      listeningStatus({ latestBounceAt: null, lastListenedAt: null }, now),
      listeningStatus({ latestBounceAt: at(9), lastListenedAt: at(4) }, now),
      listeningStatus({ latestBounceAt: at(1), lastListenedAt: at(2) }, now),
    ];
    expect(summarizeListening(statuses)).toEqual({ listenable: 3, heardToday: 1, overdue: 1 });
    expect(
      byListeningNeed(statuses.map((status, id) => ({ id, status }))).map((r) => r.id),
    ).toEqual([3, 2, 0, 1]);
  });
});

describe("listening in the planner and the shortcuts", () => {
  const base: PlannerTrack = {
    id: TRACK,
    name: "Glass Harbor",
    milestone: "refinement",
    tasks: [],
    sections: [],
    palette: [],
    finishingOpen: [],
    hasReference: false,
    hasBounce: true,
    pendingObservations: 0,
    completing: false,
    estimates: [],
    listening: { latestBounceAt: null, lastListenedAt: null },
    lastWorkedAt: null,
  };

  it("sends a listening session to the Listen & Identify page", () => {
    const plan = planSession({ track: base, minutes: 30, kind: "listen" });
    expect(plan.resources.map((r) => r.href)).toContain(listenHref(TRACK));
    expect(plan.grounded).toBe(true);
  });

  it("plans deciding about observations when nothing is a refinement task yet", () => {
    const plan = planSession({ track: { ...base, pendingObservations: 4 }, minutes: 30, kind: "refinement" });
    expect(plan.objective).toBe("Decide what to do with 4 observations from listening");
    expect(plan.grounded).toBe(true);
    expect(plan.resources[0].href).toBe(refineHref(TRACK));
  });

  it("still prefers real refinement tasks over undecided observations", () => {
    const plan = planSession({
      track: {
        ...base,
        pendingObservations: 4,
        tasks: [{ id: "t", description: "Fix the fill", stage: "refinement", estimatedMinutes: 15, sectionId: null, priority: null }],
      },
      minutes: 30,
      kind: "refinement",
    });
    expect(plan.objective).toBe("Fix the fill");
  });

  it("opens the review page from the Listen shortcut when a song is selected", () => {
    expect(quickActionTarget("listen", TRACK)).toEqual({ type: "link", href: listenHref(TRACK) });
    const none = quickActionTarget("listen", null);
    expect(none.type === "link" && none.href.includes("kind=listen")).toBe(true);
  });

  it("builds listen links that carry the bounce and the moment", () => {
    expect(listenHref(TRACK)).toBe(`/tracks/${TRACK}/listen`);
    expect(listenHref(TRACK, { versionId: "v1", t: 84.7 })).toBe(
      `/tracks/${TRACK}/listen?version=v1&t=84`,
    );
  });
});
