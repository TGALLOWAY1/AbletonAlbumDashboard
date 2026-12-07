import { describe, expect, it } from "vitest";
import {
  createLocatorScanner,
  decodeXml,
  locatorsToSections,
  planSectionImport,
  scanLocators,
  scanTempo,
} from "@/lib/als-locators";
import {
  finishLine,
  nextPinCandidates,
  requiredText,
  scopeChange,
  scopeChangeText,
  scopeOf,
} from "@/lib/completion";
import {
  estimateTrend,
  niceCeiling,
  pipelineTrend,
  pipelineTrendText,
  trendChart,
  trendText,
} from "@/lib/estimate-trend";
import type { EstimatePoint } from "@/lib/estimates";
import { GOAL_METRICS } from "@/lib/dashboard/widgets";
import { matchExportToTrack, sessionForExport } from "@/lib/exports";
import { goalLabel, measureGoalMetric } from "@/lib/goals";
import type { OutcomeEvent } from "@/lib/outcomes";
import { quickActionTarget } from "@/lib/quick-actions";
import type { PaletteItem } from "@/lib/palette";
import { recommendSessions, topRecommendations } from "@/lib/recommendations";
import { finishingOrder, planSession, type PlannerTask, type PlannerTrack } from "@/lib/session-planner";
import {
  assetsForNeed,
  assetsForSession,
  matchScore,
  type StudioAsset,
} from "@/lib/studio-assets";
import type { ActionRow } from "@/lib/types";

const NOW = new Date("2026-12-07T12:00:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString();

function point(hours: number, days: number): EstimatePoint {
  return { hours, at: daysAgo(days), sessionId: null };
}

function task(description: string, over: Partial<PlannerTask> = {}): PlannerTask {
  return {
    id: description,
    description,
    stage: null,
    estimatedMinutes: null,
    sectionId: null,
    priority: null,
    ...over,
  };
}

function track(over: Partial<PlannerTrack> = {}): PlannerTrack {
  return {
    id: "b0000000-0000-4000-8000-000000000001",
    name: "Glass Harbor",
    milestone: "arrangement",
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
    ...over,
  };
}

function gap(name: string, category: string, over: Partial<PaletteItem> = {}): PaletteItem {
  return { id: name, name, category, required: true, status: "missing", source: "", sectionId: null, ...over };
}

function action(over: Partial<ActionRow>): ActionRow {
  return {
    id: "a",
    description: "Task",
    completed_at: null,
    created_at: daysAgo(10),
    priority: null,
    estimated_minutes: null,
    category: null,
    ...over,
  } as ActionRow;
}

describe("estimate trend", () => {
  it("has nothing to say about a song nobody has estimated, or estimated once", () => {
    expect(estimateTrend([], NOW)).toEqual({ state: "none" });
    expect(estimateTrend([point(6, 3)], NOW).state).toBe("single");
    expect(trendText(estimateTrend([point(6, 3)], NOW), NOW)).toBeNull();
  });

  it("calls a falling estimate converging and says by how much", () => {
    const trend = estimateTrend([point(10, 20), point(8, 10), point(6, 2)], NOW);
    expect(trend).toMatchObject({ state: "trend", direction: "converging", delta: -4, peak: 10 });
    expect(trendText(trend, NOW)).toBe("Down 4 h in 3 weeks");
  });

  it("calls a rising estimate growing, without treating it as the peak being wrong", () => {
    const trend = estimateTrend([point(4, 9), point(7, 1)], NOW);
    expect(trend).toMatchObject({ direction: "growing", delta: 3 });
    expect(trendText(trend, NOW)).toBe("Up 3 h in 9 days");
  });

  it("compares with the estimate in force four weeks ago, not the first ever", () => {
    // 20h last spring is history; the question is the last few weeks.
    const trend = estimateTrend([point(20, 200), point(8, 40), point(7.75, 5)], NOW);
    expect(trend).toMatchObject({ direction: "flat", baseline: 8 });
  });

  it("reads an estimate untouched for longer than the window as holding since it was set", () => {
    const trend = estimateTrend([point(9, 90), point(6, 50)], NOW);
    expect(trend).toMatchObject({ direction: "flat", current: 6 });
    expect(trendText(trend, NOW)).toBe("Holding at ~6 h for 7 weeks");
  });

  it("adds up only the songs that have a trend of their own", () => {
    const trend = pipelineTrend(
      [
        { estimates: [point(10, 20), point(6, 2)] },
        { estimates: [point(3, 20), point(5, 2)] },
        { estimates: [point(40, 1)] },
        { estimates: [] },
      ],
      NOW,
    );
    expect(trend).toEqual({ compared: 2, delta: -2, converging: 1, flat: 0, growing: 1 });
    expect(pipelineTrendText(trend)).toBe("Down 2 h across 2 songs");
    expect(pipelineTrendText(pipelineTrend([{ estimates: [point(4, 1)] }], NOW))).toBeNull();
  });

  it("draws the log from zero so half the hours looks like half", () => {
    const chart = trendChart([point(8, 10), point(4, 5)], NOW)!;
    expect(chart.max).toBe(8);
    expect(chart.points.map((p) => p.y)).toEqual([1, 0.5]);
    expect(chart.points[0].x).toBe(0);
    expect(chart.points[1].x).toBeCloseTo(0.5);
    expect(niceCeiling(7)).toBe(8);
    expect(niceCeiling(13)).toBe(20);
    expect(trendChart([], NOW)).toBeNull();
  });
});

describe("scope and the finish line", () => {
  const open = [
    action({ id: "r1", priority: "required", estimated_minutes: 30 }),
    action({ id: "r2", priority: "required" }),
    action({ id: "o1", priority: "optional" }),
    action({ id: "u1" }),
  ];

  it("splits the open list into required, optional and not decided", () => {
    const scope = scopeOf(open);
    expect(scope.required.map((t) => t.id)).toEqual(["r1", "r2"]);
    expect(scope.optional.map((t) => t.id)).toEqual(["o1"]);
    expect(scope.undecided.map((t) => t.id)).toEqual(["u1"]);
    // The total never stands for a task it leaves out.
    expect(requiredText(scope)).toBe("2 required tasks · 30m + 1 unestimated");
    expect(requiredText(scopeOf([]))).toBe("Nothing required is open");
  });

  it("counts what was finished and added since completion mode, from the rows", () => {
    expect(scopeChange({ since: null, open: [], completed: [], parked: [] })).toBeNull();
    const change = scopeChange({
      since: daysAgo(7),
      open: [action({ created_at: daysAgo(2) }), action({ created_at: daysAgo(30) })],
      completed: [
        action({ created_at: daysAgo(30), completed_at: daysAgo(3) }),
        action({ created_at: daysAgo(30), completed_at: daysAgo(20) }),
      ],
      parked: [{ createdAt: daysAgo(1) }],
    })!;
    expect(change).toEqual({ finished: 1, added: 1, parked: 1 });
    expect(scopeChangeText(change)).toBe("Since you started finishing: 1 task finished, 1 added, 1 parked.");
    expect(scopeChangeText({ finished: 0, added: 3, parked: 0 })).toMatch(/growing faster/);
  });

  const heard = { latestBounceAt: daysAgo(3), lastListenedAt: daysAgo(1) };

  it("reads every step off the track and ticks none by hand", () => {
    const line = finishLine({
      scope: scopeOf(open),
      pendingObservations: 2,
      listening: { latestBounceAt: daysAgo(1), lastListenedAt: daysAgo(3) },
      checksOpen: 2,
      checksTotal: 7,
      finished: false,
    });
    expect(line.steps.map((s) => s.done)).toEqual([false, false, false, false]);
    expect(line.steps[0].detail).toMatch(/2 required tasks open · 1 task not decided/);
    expect(line.steps[1].detail).toBe("The newest bounce has not been listened to yet.");
    expect(line.outstanding).toEqual([
      "2 required tasks still open",
      "1 task not decided",
      "the newest bounce has not been heard",
      "2 observations undecided",
      "2 finishing steps unticked",
    ]);
  });

  it("is clear once nothing required is open and the newest bounce has been heard", () => {
    const line = finishLine({
      scope: scopeOf([action({ priority: "optional" })]),
      pendingObservations: 0,
      listening: heard,
      checksOpen: 0,
      checksTotal: 7,
      finished: false,
    });
    expect(line.doneBeforeExport).toBe(3);
    expect(line.outstanding).toEqual([]);
    // Optional work never blocks; the export is only done by finishing.
    expect(line.steps[0].detail).toMatch(/optional task can stay/);
    expect(line.steps[3].done).toBe(false);
  });

  it("does not call a song with no bounce reviewed", () => {
    const line = finishLine({
      scope: scopeOf([]),
      pendingObservations: 0,
      listening: { latestBounceAt: null, lastListenedAt: null },
      checksOpen: 0,
      checksTotal: 7,
      finished: false,
    });
    expect(line.steps[1].done).toBe(false);
    expect(line.steps[1].detail).toMatch(/No bounce uploaded yet/);
  });

  it("offers the unpinned songs closest to done for the freed slot, unestimated last", () => {
    const base = { status: "active", pinned_at: null, last_worked_at: null };
    const picks = nextPinCandidates([
      { ...base, id: "a", name: "A", hoursRemaining: null },
      { ...base, id: "b", name: "B", hoursRemaining: 12 },
      { ...base, id: "c", name: "C", hoursRemaining: 3 },
      { ...base, id: "d", name: "D", hoursRemaining: 1, pinned_at: daysAgo(1) },
      { ...base, id: "e", name: "E", hoursRemaining: 2, status: "completed" },
    ]);
    expect(picks.map((p) => p.id)).toEqual(["c", "b", "a"]);
  });
});

describe("planning in completion mode", () => {
  const tasks = [
    task("Optional shimmer", { priority: "optional" }),
    task("Undecided idea"),
    task("Fix the drop bass", { priority: "required", estimatedMinutes: 20 }),
  ];

  it("takes required work first, whatever the list order", () => {
    expect(finishingOrder(tasks, false).map((t) => t.id)).toEqual([
      "Fix the drop bass",
      "Undecided idea",
      "Optional shimmer",
    ]);
    // In completion mode optional work is not on the path at all.
    expect(finishingOrder(tasks, true).map((t) => t.id)).toEqual(["Fix the drop bass", "Undecided idea"]);
  });

  it("plans a completion session around the required task and links the finish line", () => {
    const plan = planSession({ track: track({ tasks, completing: true }), minutes: 30, kind: "completion" });
    expect(plan.tasks[0].description).toBe("Fix the drop bass");
    expect(plan.reason).toMatch(/1 required task between this song and finished/);
    expect(plan.resources[0].href).toMatch(/\/finish$/);
  });
});

describe("session recommendations", () => {
  it("ranks every track kind and explains each in the track's own facts", () => {
    const ranked = recommendSessions({
      track: track({
        milestone: "arrangement",
        sections: [
          { id: "s1", name: "Intro", bars: 8, status: "established", notes: "" },
          { id: "s2", name: "Drop", bars: 16, status: "not_arranged", notes: "" },
        ],
      }),
      minutes: 45,
      energy: "high",
      now: NOW,
    });
    expect(ranked).toHaveLength(6);
    expect(ranked[0].kind).toBe("arrangement");
    expect(ranked[0].why[0]).toBe("It is where the song is: Arrangement.");
    expect(ranked[0].why).toContain("1 section still empty — the song does not play through yet.");
    expect(ranked[0].workMinutes).toBe(20);
  });

  it("puts an unheard bounce first for a short, low-energy sitting", () => {
    const ranked = recommendSessions({
      track: track({
        milestone: "arrangement",
        sections: [{ id: "s2", name: "Drop", bars: 16, status: "not_arranged", notes: "" }],
        listening: { latestBounceAt: daysAgo(1), lastListenedAt: daysAgo(4) },
      }),
      minutes: 15,
      energy: "low",
      now: NOW,
    });
    expect(ranked[0].kind).toBe("listen");
    expect(ranked[0].why[0]).toBe("There is a new bounce you have not heard.");
    // Arranging is still offered — with the reason to think twice.
    const arrangement = ranked.find((r) => r.kind === "arrangement")!;
    expect(arrangement.caveat).toMatch(/15 minutes is short for arrangement/);
  });

  it("does not send someone back to a song they already heard today", () => {
    const ranked = recommendSessions({
      track: track({
        milestone: "refinement",
        tasks: [task("Tighten the fill", { stage: "refinement", estimatedMinutes: 15 })],
        listening: { latestBounceAt: daysAgo(3), lastListenedAt: NOW.toISOString() },
      }),
      minutes: 30,
      energy: "medium",
      now: NOW,
    });
    expect(ranked[0].kind).toBe("refinement");
    expect(ranked[ranked.length - 1].kind).not.toBe("refinement");
    expect(ranked.findIndex((r) => r.kind === "listen")).toBeGreaterThan(1);
  });

  it("leads with required work once the song is in completion mode", () => {
    const ranked = recommendSessions({
      track: track({
        milestone: "arrangement",
        completing: true,
        tasks: [
          task("Try a new intro idea", { stage: "arrangement", priority: "optional" }),
          task("Fix the drop bass", { priority: "required", estimatedMinutes: 20 }),
        ],
        sections: [{ id: "s1", name: "Intro", bars: 8, status: "established", notes: "" }],
      }),
      minutes: 30,
      energy: "medium",
      now: NOW,
    });
    expect(ranked[0].kind).toBe("completion");
    expect(ranked[0].plan.tasks.map((t) => t.description)).toEqual(["Fix the drop bass"]);
    expect(ranked[0].why).toContain("The song is in completion mode: required work comes first.");
    expect(ranked[0].why).toContain("It fits: about 20 minutes of work in your 30.");
  });

  it("uses a growing estimate as a reason to settle scope, not as a verdict", () => {
    const ranked = recommendSessions({
      track: track({
        milestone: "refinement",
        pendingObservations: 4,
        estimates: [point(4, 14), point(7, 1)],
      }),
      minutes: 30,
      energy: "low",
      now: NOW,
    });
    expect(ranked[0].kind).toBe("refinement");
    expect(ranked[0].why.join(" ")).toMatch(/estimate has grown by 3 h — deciding what is in scope/);
  });

  it("offers one first step, not a list of prompts, when a song has nothing to go on", () => {
    const ranked = recommendSessions({
      track: track({ milestone: "sound_design", hasBounce: false }),
      minutes: 30,
      energy: "medium",
      now: NOW,
    });
    const top = topRecommendations(ranked);
    expect(top).toHaveLength(1);
    expect(top[0].plan.grounded).toBe(false);
    expect(top[0].kind).toBe("sound_design");
  });

  it("skips the clock-dependent signals before the browser knows the day", () => {
    const input = {
      track: track({ listening: { latestBounceAt: daysAgo(1), lastListenedAt: null } }),
      minutes: 30,
      energy: "medium" as const,
    };
    const listen = (now: Date | null) =>
      recommendSessions({ ...input, now }).find((r) => r.kind === "listen")!;
    expect(listen(null).why.join(" ")).not.toMatch(/bounce/);
    expect(listen(NOW).why.join(" ")).toMatch(/bounce you have not listened to/);
  });
});

describe("studio assets", () => {
  const asset = (over: Partial<StudioAsset>): StudioAsset => ({
    type: "preset",
    id: over.name ?? "x",
    name: "Asset",
    detail: "",
    href: "/library",
    keywords: [],
    kinds: [],
    starred: false,
    ...over,
  });
  const assets = [
    asset({ name: "Glass Pad", keywords: ["Pad", "Serum"] }),
    asset({ name: "Deep Sub", keywords: ["Bass", "Operator"] }),
    asset({ name: "Reese Growl", keywords: ["Bass"], starred: true }),
    asset({ type: "template", name: "Bass Design", keywords: ["bass", "synthesis"], kinds: ["sound_design"] }),
    asset({ type: "starter", name: "Resample one sound", keywords: ["Sound Design"], kinds: ["sound_design"] }),
    asset({ type: "padLayout", name: "Live drums", keywords: ["drums", "Kick", "Snare"], kinds: ["perform"] }),
    asset({ type: "template", name: "Mix Bus", keywords: ["mixing", "bus"], kinds: ["mixing"] }),
  ];

  it("matches a need by its own words first, then by its shelf", () => {
    const sub = { name: "Sub", category: "Bass" };
    expect(matchScore(sub, assets[1])).toBeGreaterThan(matchScore(sub, assets[2]));
    expect(matchScore(sub, assets[0])).toBe(0);
    expect(assetsForNeed(sub, assets).map((a) => a.name)).toEqual(["Deep Sub", "Bass Design"]);
    // A drum need finds the Push layout whose pads are drums.
    expect(assetsForNeed({ name: "Kick", category: "Drums" }, assets).map((a) => a.name)).toEqual(["Live drums"]);
  });

  it("offers nothing rather than something unrelated", () => {
    expect(assetsForNeed({ name: "Choir", category: "Voices" }, assets)).toEqual([]);
  });

  it("puts the assets for a session's gaps beside it, then what is made for that kind", () => {
    const picks = assetsForSession({
      kind: "sound_design",
      gaps: [gap("Sub", "Bass"), gap("Main pad", "Melodic")],
      assets,
    });
    expect(picks.map((p) => p.asset.name)).toEqual(["Deep Sub", "Glass Pad", "Bass Design", "Resample one sound"]);
    expect(picks[0].reason).toBe("For the missing Sub");
    expect(picks[3].reason).toBe("Made for sound design");
    // A mixing session is not handed bass presets.
    expect(assetsForSession({ kind: "mixing", gaps: [], assets }).map((p) => p.asset.name)).toEqual(["Mix Bus"]);
    expect(assetsForSession({ kind: "listen", gaps: [], assets })).toEqual([]);
  });
});

describe("Ableton locators", () => {
  const xml = `
    <Tempo><LomId Value="0" /><Manual Value="124" /></Tempo>
    <Locators><Locators>
      <Locator Id="0"><LomId Value="0" /><Time Value="0" /><Name Value="Intro" /><Annotation Value="" /></Locator>
      <Locator Id="2"><Time Value="96" /><Name Value="Drop &amp; Bass" /></Locator>
      <Locator Id="1"><Time Value="32" /><Name Value="" /></Locator>
    </Locators></Locators>`;

  it("reads names and beat positions, decoding XML entities", () => {
    expect(scanLocators(xml)).toEqual([
      { name: "Intro", beats: 0 },
      { name: "Drop & Bass", beats: 96 },
      { name: "", beats: 32 },
    ]);
    expect(scanTempo(xml)).toBe(124);
    expect(decodeXml("A &#38; B &lt;3 &#x41;")).toBe("A & B <3 A");
  });

  it("finds the same locators when the file arrives in pieces", () => {
    const scanner = createLocatorScanner();
    for (let i = 0; i < xml.length; i += 37) scanner.push(xml.slice(i, i + 37));
    expect(scanner.result().locators).toEqual(scanLocators(xml));
    expect(scanner.result().tempo).toBe(124);
  });

  it("turns them into sections in song order, leaving the last length unknown", () => {
    expect(locatorsToSections(scanLocators(xml))).toEqual([
      { name: "Intro", bars: 8 },
      { name: "Section 2", bars: 16 },
      // Nothing in the locators says where the song ends.
      { name: "Drop & Bass", bars: null },
    ]);
  });

  it("adds only what the song lacks and never touches what it has", () => {
    const plan = planSectionImport(
      [
        { id: "1", name: "Intro", bars: null },
        { id: "2", name: "Drop", bars: 32 },
        { id: "3", name: "Outro", bars: 8 },
      ],
      [
        { name: "intro", bars: 8 },
        { name: "Build", bars: 8 },
        { name: "Drop", bars: 16 },
        { name: "Break", bars: 8 },
      ],
    );
    expect(plan.order.map((s) => s.name)).toEqual(["Intro", "Build", "Drop", "Break", "Outro"]);
    expect(plan).toMatchObject({ added: 2, filled: 1, matched: 2 });
    // Intro gains the bar count it lacked; Drop keeps the user's 32.
    expect(plan.order[0]).toMatchObject({ kind: "existing", fillBars: 8 });
    expect(plan.order[2]).toMatchObject({ kind: "existing", bars: 32, fillBars: null });
  });

  it("matches the second Drop to the second Drop", () => {
    const plan = planSectionImport(
      [
        { id: "1", name: "Drop", bars: 16 },
        { id: "2", name: "Drop", bars: null },
      ],
      [
        { name: "Drop", bars: 16 },
        { name: "Break", bars: 8 },
        { name: "Drop", bars: 24 },
      ],
    );
    expect(plan.order.map((s) => s.name)).toEqual(["Drop", "Break", "Drop"]);
    expect(plan.order[2]).toMatchObject({ kind: "existing", id: "2", fillBars: 24 });
  });
});

describe("exports", () => {
  const tracks = [
    { id: "1", name: "Glass Harbor" },
    { id: "2", name: "Night Bus" },
    { id: "3", name: "Night Bus Home" },
  ];

  it("files an export under the song its filename names", () => {
    expect(matchExportToTrack("Glass Harbor v3 master.wav", tracks)).toEqual({
      trackId: "1",
      label: "Glass Harbor v3 master",
    });
    expect(matchExportToTrack("glass_harbor-2026-12-01.m4a", tracks).trackId).toBe("1");
    // The longer name wins over the one it contains.
    expect(matchExportToTrack("Night Bus Home rough.wav", tracks).trackId).toBe("3");
    expect(matchExportToTrack("Night Bus rough.wav", tracks).trackId).toBe("2");
  });

  it("asks rather than guesses", () => {
    expect(matchExportToTrack("bounce 14.wav", tracks).trackId).toBeNull();
    // Whole words only: "Harborside" is not "Harbor".
    expect(matchExportToTrack("Glass Harborside.wav", tracks).trackId).toBeNull();
    const twins = [
      { id: "a", name: "Tide" },
      { id: "b", name: "Moon" },
    ];
    expect(matchExportToTrack("Moon Tide.wav", twins).trackId).toBeNull();
  });

  it("ties a bounce to the session it came out of, by time", () => {
    const sessions = [
      { id: "old", started_at: daysAgo(3), ended_at: daysAgo(2.95) },
      { id: "s1", started_at: "2026-12-07T09:00:00Z", ended_at: "2026-12-07T10:00:00Z" },
    ];
    expect(sessionForExport("2026-12-07T09:30:00Z", sessions)?.id).toBe("s1");
    expect(sessionForExport("2026-12-07T10:40:00Z", sessions)?.id).toBe("s1");
    expect(sessionForExport("2026-12-07T11:00:00Z", sessions)).toBeNull();
    expect(sessionForExport("2026-12-07T08:00:00Z", sessions)).toBeNull();
    const running = [{ id: "live", started_at: "2026-12-07T11:00:00Z", ended_at: null }];
    expect(sessionForExport("2026-12-07T11:50:00Z", running)?.id).toBe("live");
    // A session with no start time cannot be placed against anything.
    expect(
      sessionForExport("2026-12-07T11:50:00Z", [{ id: "x", started_at: null, ended_at: null }]),
    ).toBeNull();
  });
});

describe("songs finished as an outcome", () => {
  const start = new Date("2026-12-01T00:00:00Z");
  const outcomes: OutcomeEvent[] = [
    { kind: "finished", at: "2026-12-03T10:00:00Z", trackId: "a" },
    { kind: "finished", at: "2026-11-20T10:00:00Z", trackId: "b" },
    { kind: "bounce", at: "2026-12-04T10:00:00Z", trackId: "a" },
  ];

  it("counts songs finished inside the window, and nothing else", () => {
    expect(
      measureGoalMetric("songs_finished", { sessions: [], tasks: [], outcomes, start, now: NOW }),
    ).toBe(1);
  });

  it("leads the metric list and reads as a sentence", () => {
    expect(GOAL_METRICS[0]).toBe("songs_finished");
    expect(goalLabel({ metric: "songs_finished", target: 1, period: "month" })).toBe(
      "1 song finished this month",
    );
    expect(goalLabel({ metric: "songs_finished", target: 2, period: "month" })).toBe(
      "2 songs finished this month",
    );
  });

  it("opens the add-bounces dialog whatever song is selected", () => {
    expect(quickActionTarget("add-bounces", null)).toEqual({ type: "dialog", dialog: "add-bounces" });
    expect(quickActionTarget("add-bounces", "t1")).toEqual({ type: "dialog", dialog: "add-bounces" });
  });
});
