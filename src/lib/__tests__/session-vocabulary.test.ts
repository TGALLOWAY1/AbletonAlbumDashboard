import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PRODUCTION_ACTIVITY_KEYS } from "@/lib/production-activities";
import { SESSION_KIND_INFO, SESSION_KINDS } from "@/lib/session-kinds";
import {
  activityForKind,
  activityPrefill,
  kindForSessionType,
  normalizeTypeName,
  planDetailRows,
  sessionTypeForKind,
  sessionTypeIdForPlan,
  type VocabularyType,
} from "@/lib/session-vocabulary";

// A session is asked what it is for once. These hold the mapping that lets
// the other two vocabularies — the user's session types and the logging
// activities — follow from the kind instead of being asked again.

const REPO_ROOT = path.resolve(__dirname, "../../..");

/** The code alone — comments explain the rules and so name them. */
function code(file: string) {
  return readFileSync(path.join(REPO_ROOT, file), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
}

/** The types migration 0009 seeds, in its order. */
const SEEDED: VocabularyType[] = [
  { id: "sd", name: "Sound Design", requires_track: true },
  { id: "arr", name: "Arrangement", requires_track: true },
  { id: "dnb", name: "Drum & Bass Design", requires_track: true },
  { id: "mix", name: "Mixing", requires_track: true },
  { id: "mas", name: "Mastering", requires_track: true },
  { id: "perf", name: "Performance", requires_track: false },
  { id: "org", name: "Organization", requires_track: false },
  { id: "other", name: "Other", requires_track: false },
];

describe("a session type's name read as a kind", () => {
  it("reads every kind's own label", () => {
    for (const kind of SESSION_KINDS) {
      expect(kindForSessionType(SESSION_KIND_INFO[kind].label)).toBe(kind);
    }
  });

  it("is not thrown by case, spacing or an ampersand", () => {
    expect(kindForSessionType("  sound   DESIGN ")).toBe("sound_design");
    expect(kindForSessionType("Listen & Identify")).toBe("listen");
    expect(kindForSessionType("listen and identify")).toBe("listen");
    expect(normalizeTypeName("Mix-down!")).toBe("mix down");
    expect(kindForSessionType("Mix-down!")).toBe("mixing");
  });

  it("reads the seeded types that mean a kind", () => {
    expect(kindForSessionType("Mastering")).toBe("completion");
    expect(kindForSessionType("Performance")).toBe("perform");
  });

  it("does not guess for a type that means none", () => {
    for (const name of ["Drum & Bass Design", "Organization", "Other", "", "Admin"]) {
      expect(kindForSessionType(name)).toBeNull();
    }
    expect(kindForSessionType(null)).toBeNull();
    expect(kindForSessionType(undefined)).toBeNull();
  });
});

describe("the session type a kind is filed under", () => {
  it("finds the user's type for the kinds they have one for", () => {
    expect(sessionTypeForKind("sound_design", SEEDED, { hasTrack: true })?.id).toBe("sd");
    expect(sessionTypeForKind("arrangement", SEEDED, { hasTrack: true })?.id).toBe("arr");
    expect(sessionTypeForKind("mixing", SEEDED, { hasTrack: true })?.id).toBe("mix");
    expect(sessionTypeForKind("completion", SEEDED, { hasTrack: true })?.id).toBe("mas");
    expect(sessionTypeForKind("perform", SEEDED, { hasTrack: false })?.id).toBe("perf");
  });

  it("is null where they have none — never the nearest thing", () => {
    for (const kind of ["listen", "refinement", "create", "build"] as const) {
      expect(sessionTypeForKind(kind, SEEDED, { hasTrack: true })).toBeNull();
    }
    expect(sessionTypeForKind(null, SEEDED, { hasTrack: true })).toBeNull();
    expect(sessionTypeForKind("mixing", [], { hasTrack: true })).toBeNull();
  });

  it("follows a rename", () => {
    const renamed = SEEDED.map((t) => (t.id === "mix" ? { ...t, name: "Mixdown" } : t));
    expect(sessionTypeForKind("mixing", renamed, { hasTrack: true })?.id).toBe("mix");
  });

  it("takes the first in the user's own order when two mean one kind", () => {
    const two = [...SEEDED, { id: "fin", name: "Finishing", requires_track: true }];
    expect(sessionTypeForKind("completion", two, { hasTrack: true })?.id).toBe("mas");
  });

  it("skips archived types", () => {
    const archived = SEEDED.map((t) => (t.id === "mix" ? { ...t, is_archived: true } : t));
    expect(sessionTypeForKind("mixing", archived, { hasTrack: true })).toBeNull();
  });

  it("never gives a track-only type to a session without a track", () => {
    // The save would be refused: assertTrackSatisfiesType.
    const trackOnly = [{ id: "p", name: "Performance", requires_track: true }];
    expect(sessionTypeForKind("perform", trackOnly, { hasTrack: false })).toBeNull();
    expect(sessionTypeForKind("perform", trackOnly, { hasTrack: true })?.id).toBe("p");
  });
});

describe("the type a planned session is saved with", () => {
  const two = [...SEEDED, { id: "fin", name: "Finishing", requires_track: true }];

  it("keeps a picked type that already means the kind", () => {
    expect(
      sessionTypeIdForPlan({ kind: "completion", types: two, pickedTypeId: "fin", hasTrack: true }),
    ).toBe("fin");
  });

  it("replaces a picked type that means something else", () => {
    expect(
      sessionTypeIdForPlan({ kind: "mixing", types: two, pickedTypeId: "fin", hasTrack: true }),
    ).toBe("mix");
    // ...including one that means no kind at all.
    expect(
      sessionTypeIdForPlan({ kind: "mixing", types: two, pickedTypeId: "dnb", hasTrack: true }),
    ).toBe("mix");
  });

  it("is null when nothing matches, whatever was picked", () => {
    expect(
      sessionTypeIdForPlan({ kind: "refinement", types: two, pickedTypeId: "dnb", hasTrack: true }),
    ).toBeNull();
    expect(
      sessionTypeIdForPlan({ kind: "refinement", types: two, pickedTypeId: null, hasTrack: true }),
    ).toBeNull();
    expect(
      sessionTypeIdForPlan({ kind: "mixing", types: two, pickedTypeId: "gone", hasTrack: true }),
    ).toBe("mix");
  });
});

describe("the activity a kind's time is filed under", () => {
  it("maps the four that are the same thing by another name", () => {
    expect(activityForKind("sound_design")).toBe("sound_design");
    expect(activityForKind("arrangement")).toBe("arrangement");
    expect(activityForKind("mixing")).toBe("mixing");
    expect(activityForKind("listen")).toBe("reference_listening");
  });

  it("leaves the rest unfilled rather than filing them under Other", () => {
    for (const kind of ["refinement", "completion", "create", "build", "perform"] as const) {
      expect(activityForKind(kind)).toBeNull();
    }
    expect(activityForKind(null)).toBeNull();
  });

  it("only ever names a real activity", () => {
    for (const kind of SESSION_KINDS) {
      const key = activityForKind(kind);
      if (key) expect(PRODUCTION_ACTIVITY_KEYS).toContain(key);
    }
  });

  it("files the whole session, and at least a minute", () => {
    expect(activityPrefill("mixing", 42)).toEqual({ key: "mixing", minutes: 42 });
    expect(activityPrefill("mixing", 0)).toEqual({ key: "mixing", minutes: 1 });
    expect(activityPrefill("refinement", 42)).toBeNull();
    expect(activityPrefill(null, 42)).toBeNull();
  });
});

describe("what a plan prints under its objective", () => {
  const task = (id: string, description: string) => ({ id, description });

  it("drops a definition of done that only says the task is ticked", () => {
    const rows = planDetailRows({
      objective: "Fix the bass in the drop",
      definitionOfDone: '"Fix the bass in the drop" is ticked off.',
      tasks: [task("a", "Fix the bass in the drop")],
    });
    expect(rows.doneWhen).toBeNull();
    // ...and does not print the objective a third time as a task list.
    expect(rows.tasks).toEqual([]);
  });

  it("drops it for several tasks too, but still says which", () => {
    const rows = planDetailRows({
      objective: "Resolve 2 refinement tasks",
      definitionOfDone: "All 2 are ticked off.",
      tasks: [task("a", "Tame the hats"), task("b", "Shorten the intro")],
    });
    expect(rows.doneWhen).toBeNull();
    expect(rows.tasks.map((t) => t.id)).toEqual(["a", "b"]);
    expect(rows.tasksLabel).toBe("Tasks");
  });

  it("lists what comes after an objective that is itself a task", () => {
    const rows = planDetailRows({
      objective: "Tame the hats",
      definitionOfDone: SESSION_KIND_INFO.refinement.doneWhen,
      tasks: [task("a", "Tame the hats"), task("b", "Shorten the intro")],
    });
    expect(rows.doneWhen).toBeNull();
    expect(rows.tasks.map((t) => t.id)).toEqual(["b"]);
    expect(rows.tasksLabel).toBe("Then");
  });

  it("keeps a definition that says something of its own", () => {
    const rows = planDetailRows({
      objective: "Create the missing Reese (bass)",
      definitionOfDone: "Reese is saved and marked ready in the palette.",
      tasks: [task("a", "Resample the Reese")],
    });
    expect(rows.doneWhen).toBe("Reese is saved and marked ready in the palette.");
    expect(rows.tasks.map((t) => t.id)).toEqual(["a"]);
    expect(rows.tasksLabel).toBe("Task");
  });

  it("is what the plan card draws from", () => {
    const parts = code("src/components/planner/plan-parts.tsx");
    expect(parts).toContain("planDetailRows(plan)");
    expect(parts).not.toContain("plan.definitionOfDone}");
  });
});

describe("a planned session is not asked for its type again", () => {
  const runner = code("src/components/focus-runner.tsx");

  it("draws the type picker only when nothing else says what the session is", () => {
    expect(runner).toMatch(/asksSessionType = phase === "idle" \? !planning : ctx\.kind == null/);
    expect(runner).toMatch(/\{asksSessionType && sessionTypes && sessionTypes\.length > 0 &&/);
  });

  it("starts a planned session with the type its kind means", () => {
    expect(runner).toContain("sessionTypeIdForPlan({");
    // A type that arrived with the page is read as a kind, not dropped.
    expect(runner).toContain("kindForSessionType(sessionType.name)");
  });

  it("files it on the server too, for the surfaces with no picker at all", () => {
    const action = code("src/app/actions/sessions.ts");
    expect(action).toContain("sessionTypeForKind(kind, data ?? [], { hasTrack })");
    expect(action).toMatch(/parsed\.sessionTypeId \?\?\s*\(await typeIdForKind\(/);
    // The lookup is a convenience: failing it must not fail the save.
    expect(action).toMatch(/if \(error\) \{\s*console\.warn\([^)]*\);\s*return null;/);
  });

  it("pre-fills the wrap-up's split from the kind until it is edited", () => {
    const log = code("src/components/focus/session-log-page.tsx");
    expect(log).toContain("activityPrefill(ctx.kind, sessionMinutes)");
    expect(log).toContain("activityEdits ?? seededActivities");
  });
});
