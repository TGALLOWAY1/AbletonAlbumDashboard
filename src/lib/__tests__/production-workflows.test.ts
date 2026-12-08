import { describe, expect, it } from "vitest";
import type { TrackSection } from "@/lib/arrangement";
import { QUICK_ACTION_KEYS, DEFAULT_QUICK_FAVORITES, MAX_QUICK_FAVORITES } from "@/lib/dashboard/widgets";
import {
  gapTaskDescription,
  groupPalette,
  paletteItemFromRow,
  paletteReadiness,
  readinessText,
  STARTER_PALETTE,
  type PaletteItem,
} from "@/lib/palette";
import { quickActionTarget } from "@/lib/quick-actions";
import { compareToReference, insertionIndex, type ReferenceSection } from "@/lib/reference";
import {
  focusHref,
  kindForMilestone,
  SESSION_KIND_INFO,
  SESSION_KINDS,
  toSessionKind,
} from "@/lib/session-kinds";
import {
  planSession,
  readPlannerMinutes,
  sectionsToWorkOn,
  suggestKind,
  tasksThatFit,
  type PlannerTask,
  type PlannerTrack,
} from "@/lib/session-planner";
import { MILESTONE_KEYS } from "@/lib/milestones";

const TRACK = "b0000000-0000-4000-8000-000000000001";

function sound(over: Partial<PaletteItem> & { name: string }): PaletteItem {
  return {
    id: over.name,
    category: "Drums",
    required: true,
    status: "missing",
    source: "",
    sectionId: null,
    ...over,
  };
}

function section(name: string, status: TrackSection["status"], bars: number | null = 8): TrackSection {
  return { id: name, name, bars, status, notes: "" };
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
    id: TRACK,
    name: "Glass Harbor",
    milestone: "arrangement",
    pendingObservations: 0,
    tasks: [],
    sections: [],
    palette: [],
    finishingOpen: [],
    hasReference: false,
    hasBounce: true,
    completing: false,
    estimates: [],
    listening: { latestBounceAt: null, lastListenedAt: null },
    lastWorkedAt: null,
    ...over,
  };
}

describe("session kinds", () => {
  it("gives every kind an expected output and a way to tell it is done", () => {
    for (const kind of SESSION_KINDS) {
      expect(SESSION_KIND_INFO[kind].output.length).toBeGreaterThan(10);
      expect(SESSION_KIND_INFO[kind].doneWhen.length).toBeGreaterThan(10);
    }
  });

  it("keeps sound design and arrangement apart by rule", () => {
    expect(SESSION_KIND_INFO.sound_design.rule).toMatch(/rather than arranging/);
    expect(SESSION_KIND_INFO.arrangement.rule).toMatch(/placeholder/);
  });

  it("maps every milestone to a kind", () => {
    for (const milestone of MILESTONE_KEYS) {
      expect(SESSION_KINDS).toContain(kindForMilestone(milestone));
    }
  });

  it("reads only known kinds", () => {
    expect(toSessionKind("arrangement")).toBe("arrangement");
    expect(toSessionKind("vibes")).toBeNull();
    expect(toSessionKind(undefined)).toBeNull();
  });

  it("builds focus links that carry the kind", () => {
    expect(focusHref(TRACK, { kind: "arrangement" })).toBe(`/focus/${TRACK}?kind=arrangement`);
    expect(focusHref(null, { kind: "create", minutes: 30 })).toBe("/focus/new?kind=create&minutes=30");
    expect(focusHref(TRACK)).toBe(`/focus/${TRACK}`);
  });
});

describe("sound palette", () => {
  const items = [
    sound({ name: "Kick", status: "ready" }),
    sound({ name: "Snare" }),
    sound({ name: "Sub", category: "Bass" }),
    sound({ name: "Riser", category: "FX", required: false }),
  ];

  it("counts readiness over required sounds only", () => {
    const r = paletteReadiness(items);
    expect(r).toMatchObject({ total: 4, required: 3, requiredReady: 1, optional: 1, ready: false });
    expect(r.gaps.map((g) => g.name)).toEqual(["Snare", "Sub"]);
    expect(readinessText(r)).toBe("1 of 3 required sounds ready");
  });

  it("is ready once every required sound is, whatever the optional ones say", () => {
    const done = items.map((i) => (i.required ? { ...i, status: "ready" as const } : i));
    expect(paletteReadiness(done).ready).toBe(true);
  });

  it("never calls an empty palette ready", () => {
    expect(paletteReadiness([]).ready).toBe(false);
    expect(readinessText(paletteReadiness([]))).toBe("No palette yet");
  });

  it("groups the suggested categories first, then others, case-insensitively", () => {
    const groups = groupPalette([
      sound({ name: "Rain", category: "Foley" }),
      sound({ name: "Riser", category: "FX" }),
      sound({ name: "Kick", category: "drums" }),
      sound({ name: "Snare", category: "Drums" }),
    ]);
    expect(groups.map((g) => g.category)).toEqual(["drums", "FX", "Foley"]);
    expect(groups[0].items.map((i) => i.name)).toEqual(["Kick", "Snare"]);
  });

  it("starts the starter palette entirely missing", () => {
    expect(STARTER_PALETTE.length).toBe(16);
    expect(new Set(STARTER_PALETTE.map((s) => s.category))).toEqual(
      new Set(["Drums", "Bass", "Melodic", "FX"]),
    );
  });

  it("reads an unknown stored status as missing", () => {
    const item = paletteItemFromRow({
      id: "x",
      track_id: TRACK,
      category: " ",
      name: "Pad",
      required: true,
      status: "half-done",
      source: "",
      section_id: null,
      sort_order: 0,
      created_at: "2026-12-01T00:00:00Z",
    });
    expect(item.status).toBe("missing");
    expect(item.category).toBe("Other");
  });

  it("names the task a gap becomes", () => {
    expect(gapTaskDescription({ name: "Sub", category: "Bass" })).toBe("Create Sub (Bass)");
  });
});

describe("reference structure", () => {
  const ref = (name: string, bars: number | null = 8): ReferenceSection => ({
    id: name + Math.random(),
    name,
    bars,
    energy: null,
    notes: "",
  });

  it("finds what the song does not have, by name", () => {
    const song = [section("Intro", "established"), section("Drop", "needs_work", 16)];
    const reference = [ref("intro"), ref("Build"), ref("Drop", 32), ref("Drop", 32), ref("Outro")];
    const result = compareToReference(song, reference);
    expect(result.missing.map((m) => m.name)).toEqual(["Build", "Drop", "Outro"]);
    expect(result.matches).toEqual([0, null, 1, null, null]);
    expect(result.lengthDiffs).toEqual([{ name: "Drop", bars: 16, referenceBars: 32 }]);
    expect(result.referenceBars).toBe(88);
  });

  it("reports no total when no reference length is known", () => {
    expect(compareToReference([], [ref("Intro", null)]).referenceBars).toBeNull();
  });

  it("slots a missing section after its nearest matched predecessor", () => {
    // reference: Intro, Build, Drop — song: Intro(0), Drop(1)
    expect(insertionIndex([0, null, 1], 1)).toBe(1);
    // nothing before it matched: top of the song
    expect(insertionIndex([null, 0], 0)).toBe(0);
    expect(insertionIndex([null, null, 0], 1)).toBe(0);
  });
});

describe("session planner", () => {
  it("fits tasks to the time, and never promises past an unestimated one", () => {
    const tasks = [
      task("a", { estimatedMinutes: 10 }),
      task("b", { estimatedMinutes: 15 }),
      task("c", { estimatedMinutes: 30 }),
    ];
    expect(tasksThatFit(tasks, 30).map((t) => t.id)).toEqual(["a", "b"]);
    expect(tasksThatFit([task("x"), task("y", { estimatedMinutes: 5 })], 60).map((t) => t.id)).toEqual(["x"]);
    // The first always goes in, even when it is longer than the session.
    expect(tasksThatFit([task("big", { estimatedMinutes: 90 })], 15)).toHaveLength(1);
    expect(tasksThatFit([], 30)).toEqual([]);
  });

  it("takes empty sections before broken ones, and more of them with more time", () => {
    const sections = [
      section("Intro", "established"),
      section("Drop A", "needs_work"),
      section("Break", "issue"),
      section("Drop B", "not_arranged"),
      section("Outro", "not_arranged"),
    ];
    expect(sectionsToWorkOn(sections, 15).map((s) => s.name)).toEqual(["Drop B"]);
    expect(sectionsToWorkOn(sections, 60).map((s) => s.name)).toEqual(["Break", "Drop B", "Outro"]);
  });

  it("plans an arrangement session around an unfinished section", () => {
    const plan = planSession({
      kind: "arrangement",
      minutes: 30,
      track: track({
        sections: [section("Intro", "established"), section("Drop B", "not_arranged")],
        tasks: [
          task("Write the drum fill into Drop B"),
          task("Tighten the low end", { stage: "mixing" }),
        ],
      }),
    });
    expect(plan.objective).toBe("Rough in Drop B");
    expect(plan.grounded).toBe(true);
    expect(plan.trackId).toBe(TRACK);
    expect(plan.tasks.map((t) => t.description)).toEqual(["Write the drum fill into Drop B"]);
    expect(plan.definitionOfDone).toContain("Drop B");
    expect(plan.rule).toMatch(/placeholder/);
    expect(plan.resources.map((r) => r.href)).toContain(`/tracks/${TRACK}/arrangement`);
  });

  it("asks for a structure first when no sections are mapped", () => {
    const plan = planSession({ kind: "arrangement", minutes: 30, track: track() });
    expect(plan.grounded).toBe(false);
    expect(plan.objective).toMatch(/Lay out/);
  });

  it("plans sound design around the palette's gaps, scaled to the time", () => {
    const palette = [
      sound({ name: "Kick", status: "ready" }),
      sound({ name: "Snare" }),
      sound({ name: "Sub", category: "Bass" }),
      sound({ name: "Hook", category: "Melodic" }),
    ];
    const short = planSession({ kind: "sound_design", minutes: 15, track: track({ palette }) });
    expect(short.objective).toBe("Create the missing Snare (Drums)");
    const long = planSession({ kind: "sound_design", minutes: 45, track: track({ palette }) });
    expect(long.objective).toBe(
      "Create 3 missing sounds: Snare (Drums), Sub (Bass) and Hook (Melodic)",
    );
    expect(long.resources.map((r) => r.href)).toContain(`/tracks/${TRACK}/palette`);
  });

  it("does not invent sound-design work once the palette is ready", () => {
    const plan = planSession({
      kind: "sound_design",
      minutes: 30,
      track: track({ palette: [sound({ name: "Kick", status: "ready" })] }),
    });
    expect(plan.grounded).toBe(false);
    expect(plan.reason).toMatch(/enough to arrange/);
  });

  it("says to bounce first when there is nothing to listen to", () => {
    const plan = planSession({ kind: "listen", minutes: 30, track: track({ hasBounce: false }) });
    expect(plan.grounded).toBe(false);
    expect(plan.objective).toMatch(/^Bounce/);
  });

  it("uses the stage's own tasks for refinement and mixing, else the next action", () => {
    const t = track({
      tasks: [task("Top task"), task("Fix the vocal ride", { stage: "mixing", estimatedMinutes: 20 })],
    });
    expect(planSession({ kind: "mixing", minutes: 30, track: t }).objective).toBe("Fix the vocal ride");
    expect(planSession({ kind: "refinement", minutes: 30, track: t }).objective).toBe("Top task");
    const none = planSession({ kind: "refinement", minutes: 30, track: track() });
    expect(none.grounded).toBe(false);
  });

  it("works through blockers, then the finishing checklist, at completion", () => {
    const blocked = planSession({
      kind: "completion",
      minutes: 30,
      track: track({ tasks: [task("Fix the click at 2:10")], finishingOpen: ["Save stems and MIDI"] }),
    });
    expect(blocked.objective).toBe("Fix the click at 2:10");
    const checklist = planSession({
      kind: "completion",
      minutes: 30,
      track: track({ finishingOpen: ["Save stems and MIDI"] }),
    });
    expect(checklist.objective).toBe("Save stems and MIDI");
    const done = planSession({ kind: "completion", minutes: 30, track: track() });
    expect(done.objective).toMatch(/^Export the final version/);
  });

  it("runs open-ended kinds without a track, and refuses to guess one for the rest", () => {
    const build = planSession({ kind: "build", minutes: 30, track: track() });
    expect(build.trackId).toBeNull();
    const none = planSession({ kind: "arrangement", minutes: 30, track: null });
    expect(none.grounded).toBe(false);
    expect(none.trackId).toBeNull();
  });

  it("gives every kind an objective, a first move and a definition of done", () => {
    for (const kind of SESSION_KINDS) {
      for (const t of [null, track(), track({ tasks: [task("Do the thing")] })]) {
        const plan = planSession({ kind, minutes: 30, track: t });
        expect(plan.objective).not.toBe("");
        expect(plan.startingAction).not.toBe("");
        expect(plan.definitionOfDone).not.toBe("");
        expect(plan.output).toBe(SESSION_KIND_INFO[kind].output);
      }
    }
  });

  it("opens on the milestone's kind, moving on once the palette is ready", () => {
    expect(suggestKind(null)).toBe("create");
    expect(suggestKind(track({ milestone: "mixing" }))).toBe("mixing");
    expect(suggestKind(track({ milestone: "sound_design" }))).toBe("sound_design");
    expect(
      suggestKind(
        track({ milestone: "sound_design", palette: [sound({ name: "Kick", status: "ready" })] }),
      ),
    ).toBe("arrangement");
  });

  it("reads ?minutes= strictly", () => {
    expect(readPlannerMinutes("30")).toBe(30);
    expect(readPlannerMinutes("3")).toBeNull();
    expect(readPlannerMinutes("999")).toBeNull();
    expect(readPlannerMinutes("30m")).toBeNull();
    expect(readPlannerMinutes(undefined)).toBeNull();
  });
});

describe("quick actions", () => {
  it("offers six production favorites by default and never more than six", () => {
    expect(DEFAULT_QUICK_FAVORITES).toHaveLength(MAX_QUICK_FAVORITES);
    expect(DEFAULT_QUICK_FAVORITES).toEqual([
      "sound-design",
      "arrangement",
      "listen",
      "refinement",
      "map-reference",
      "session-starter",
    ]);
  });

  it("sends every production action somewhere with context, never a blank form", () => {
    expect(quickActionTarget("arrangement", TRACK)).toEqual({
      type: "link",
      href: `/focus/${TRACK}?kind=arrangement`,
    });
    expect(quickActionTarget("completion-sprint", TRACK)).toEqual({
      type: "link",
      href: `/focus/${TRACK}?kind=completion`,
    });
    expect(quickActionTarget("map-reference", TRACK)).toEqual({
      type: "link",
      href: `/tracks/${TRACK}/arrangement#reference`,
    });
    expect(quickActionTarget("prepare-palette", TRACK)).toEqual({
      type: "link",
      href: `/tracks/${TRACK}/palette`,
    });
    // No song selected: the kind still rides along; the runner asks for the song.
    expect(quickActionTarget("sound-design", null)).toEqual({
      type: "link",
      href: "/focus/new?kind=sound_design",
    });
  });

  it("resolves every key", () => {
    for (const key of QUICK_ACTION_KEYS) {
      const target = quickActionTarget(key, TRACK);
      if (target.type === "link") expect(target.href.startsWith("/")).toBe(true);
      else expect(["log-session", "add-task", "capture-idea", "add-bounces"]).toContain(target.dialog);
    }
  });
});
