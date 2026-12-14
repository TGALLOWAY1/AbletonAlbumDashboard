import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { finishLine, scopeOf } from "@/lib/completion";
import {
  DEFAULT_EXPORT_CHECKS,
  defaultExportChecklist,
  exportChecklist,
  isExportCheckKey,
  MAX_EXPORT_CHECK_LABEL,
  MAX_EXPORT_CHECKS,
  moveCheck,
  newExportCheckKey,
  openExportChecks,
  readExportChecks,
  saveExportChecksSchema,
  toStoredExportChecks,
} from "@/lib/export-checks";
import { MIGRATION_0044_MISSING_MESSAGE } from "@/lib/migration-errors";
import { toPlannerTrack } from "@/lib/session-planner";
import type { TrackWithDetails } from "@/lib/types";

// The export checklist (migration 0044): the user's own list of what to check
// before a song is finished, ticked per song. These hold what makes it safe
// to edit — a tick follows its check through a rename, a removed check's
// ticks come back with it — and that the finish line reads this list rather
// than the seven workflow steps.

const REPO_ROOT = path.resolve(__dirname, "../../..");

function source(file: string) {
  return readFileSync(path.join(REPO_ROOT, file), "utf8");
}

function code(file: string) {
  return source(file)
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
}

describe("the list", () => {
  it("is the built-in one until something is stored", () => {
    for (const rows of [null, undefined, []]) {
      const list = readExportChecks(rows);
      expect(list.custom).toBe(false);
      expect(list.checks).toEqual(DEFAULT_EXPORT_CHECKS);
    }
  });

  it("hands out a copy, so nobody can edit the built-ins", () => {
    const list = readExportChecks(null);
    list.checks[0].label = "changed";
    expect(DEFAULT_EXPORT_CHECKS[0].label).not.toBe("changed");
  });

  it("has built-in keys the database will accept, all different", () => {
    const keys = DEFAULT_EXPORT_CHECKS.map((c) => c.key);
    expect(new Set(keys).size).toBe(keys.length);
    keys.forEach((key) => expect(isExportCheckKey(key)).toBe(true));
    DEFAULT_EXPORT_CHECKS.forEach((c) =>
      expect(c.label.length).toBeLessThanOrEqual(MAX_EXPORT_CHECK_LABEL),
    );
  });

  it("reads stored rows in their order", () => {
    const list = readExportChecks([
      { key: "b", label: "Second", sort_order: 1 },
      { key: "a", label: "First", sort_order: 0 },
    ]);
    expect(list).toEqual({
      custom: true,
      checks: [
        { key: "a", label: "First" },
        { key: "b", label: "Second" },
      ],
    });
  });

  it("drops what it cannot read rather than throwing", () => {
    const list = readExportChecks([
      { key: "ok", label: "  Kept   as   one line  ", sort_order: 0 },
      { key: "ok", label: "Same key again", sort_order: 1 },
      { key: "Not A Key", label: "Bad key", sort_order: 2 },
      { key: "blank", label: "   ", sort_order: 3 },
      { key: 7, label: "Numeric key", sort_order: 4 },
      { key: "nolabel", sort_order: 5 },
    ] as never);
    expect(list.checks).toEqual([{ key: "ok", label: "Kept as one line" }]);
  });

  it("falls back to the built-ins when nothing stored is usable", () => {
    expect(readExportChecks([{ key: "", label: "" }]).custom).toBe(false);
  });

  it("stops at the cap", () => {
    const rows = Array.from({ length: MAX_EXPORT_CHECKS + 5 }, (_, i) => ({
      key: `k${i}`,
      label: `Check ${i}`,
      sort_order: i,
    }));
    expect(readExportChecks(rows).checks).toHaveLength(MAX_EXPORT_CHECKS);
  });
});

describe("a song's ticks", () => {
  const list = readExportChecks(null);

  it("start with nothing ticked", () => {
    const checklist = defaultExportChecklist();
    expect(checklist.open).toBe(DEFAULT_EXPORT_CHECKS.length);
    expect(checklist.total).toBe(DEFAULT_EXPORT_CHECKS.length);
    expect(checklist.items.every((i) => i.checkedAt === null)).toBe(true);
  });

  it("are laid over the list by key", () => {
    const checklist = exportChecklist(list, [
      { check_key: "mono", checked_at: "2026-12-01T10:00:00Z" },
      { check_key: "naming", checked_at: "2026-12-02T10:00:00Z" },
    ]);
    expect(checklist.open).toBe(DEFAULT_EXPORT_CHECKS.length - 2);
    expect(checklist.items.find((i) => i.key === "mono")?.checkedAt).toBe("2026-12-01T10:00:00Z");
    expect(openExportChecks(checklist)).not.toContain(DEFAULT_EXPORT_CHECKS[0].label);
    expect(openExportChecks(checklist)).toHaveLength(checklist.open);
  });

  it("follow a check through a rename", () => {
    const renamed = readExportChecks([{ key: "mono", label: "Mono on the phone speaker", sort_order: 0 }]);
    const checklist = exportChecklist(renamed, [{ check_key: "mono", checked_at: "2026-12-01T10:00:00Z" }]);
    expect(checklist.items).toEqual([
      { key: "mono", label: "Mono on the phone speaker", checkedAt: "2026-12-01T10:00:00Z" },
    ]);
    expect(checklist.open).toBe(0);
  });

  it("are left out, not lost, when their check is off the list", () => {
    const ticks = [{ check_key: "loudness", checked_at: "2026-12-01T10:00:00Z" }];
    const without = readExportChecks([{ key: "mono", label: "Mono", sort_order: 0 }]);
    expect(exportChecklist(without, ticks).open).toBe(1);
    // The check comes back (a reset to the built-ins) and so does its tick.
    const back = exportChecklist(readExportChecks(null), ticks);
    expect(back.items.find((i) => i.key === "loudness")?.checkedAt).not.toBeNull();
  });

  it("ignore a tick with no time", () => {
    expect(exportChecklist(list, [{ check_key: "mono", checked_at: null }]).open).toBe(
      DEFAULT_EXPORT_CHECKS.length,
    );
  });
});

describe("saving the list", () => {
  it("keeps the key of a check that was already there and makes one for a new check", () => {
    let n = 0;
    const stored = toStoredExportChecks(
      [
        { key: "mono", label: "  Reworded   mono check " },
        { label: "A brand new check" },
      ],
      () => `c_new${n++}`,
    );
    expect(stored).toEqual([
      { key: "mono", label: "Reworded mono check" },
      { key: "c_new0", label: "A brand new check" },
    ]);
  });

  it("never stores one key twice", () => {
    let n = 0;
    const stored = toStoredExportChecks(
      [
        { key: "mono", label: "One" },
        { key: "mono", label: "Two" },
      ],
      () => `c_new${n++}`,
    );
    expect(new Set(stored.map((s) => s.key)).size).toBe(2);
    expect(stored[0].key).toBe("mono");
  });

  it("makes keys the database will accept, away from the built-ins", () => {
    const key = newExportCheckKey();
    expect(isExportCheckKey(key)).toBe(true);
    expect(DEFAULT_EXPORT_CHECKS.map((c) => c.key)).not.toContain(key);
    expect(newExportCheckKey()).not.toBe(key);
  });

  it("refuses an empty list, a blank check, and too many — in words", () => {
    const messages = [
      saveExportChecksSchema.safeParse([]),
      saveExportChecksSchema.safeParse([{ label: "   " }]),
      saveExportChecksSchema.safeParse(
        Array.from({ length: MAX_EXPORT_CHECKS + 1 }, (_, i) => ({ label: `Check ${i}` })),
      ),
      saveExportChecksSchema.safeParse([{ label: "x".repeat(MAX_EXPORT_CHECK_LABEL + 1) }]),
    ].map((r) => (r.success ? null : r.error.issues[0].message));
    messages.forEach((m) => {
      expect(m).toBeTruthy();
      // User copy, never a raw Zod string.
      expect(m).not.toMatch(/^(Too small|Too big|Invalid|String must|Array must)/);
    });
  });

  it("moves a check by one place and leaves the ends alone", () => {
    const list = ["a", "b", "c"];
    expect(moveCheck(list, 0, 1)).toEqual(["b", "a", "c"]);
    expect(moveCheck(list, 2, -1)).toEqual(["a", "c", "b"]);
    expect(moveCheck(list, 0, -1)).toBe(list);
    expect(moveCheck(list, 2, 1)).toBe(list);
  });
});

describe("the finish line reads the export checklist", () => {
  const base = {
    scope: scopeOf([]),
    pendingObservations: 0,
    listening: { latestBounceAt: null, lastListenedAt: null },
    finished: false,
  };

  it("names export checks, not finishing steps", () => {
    const line = finishLine({ ...base, checksOpen: 3, checksTotal: 7 });
    const step = line.steps.find((s) => s.key === "checks");
    expect(step?.done).toBe(false);
    expect(step?.detail).toBe("4 of 7 export checks ticked.");
    expect(line.outstanding).toContain("3 export checks unticked");
  });

  it("is done when every check is ticked", () => {
    const line = finishLine({ ...base, checksOpen: 0, checksTotal: 7 });
    expect(line.steps.find((s) => s.key === "checks")?.done).toBe(true);
  });

  it("gets its numbers from the track's export checklist on the page", () => {
    const page = code("src/app/tracks/[id]/finish/page.tsx");
    expect(page).toContain("checksOpen: track.exportChecks.open");
    expect(page).toContain("checksTotal: track.exportChecks.total");
    expect(page).toContain("<ExportChecklist");
    expect(page).not.toContain("TrackFinishingSteps");
  });

  it("is what the planner's finishing plan is made of", () => {
    const checklist = exportChecklist(readExportChecks(null), [
      { check_key: "mono", checked_at: "2026-12-01T10:00:00Z" },
    ]);
    const track = {
      id: "t",
      name: "Song",
      milestone: "finish",
      sections: [],
      palette: [],
      estimates: [],
      finishingSteps: [],
      exportChecks: checklist,
    } as unknown as TrackWithDetails;
    const planner = toPlannerTrack(track, [], true);
    expect(planner.finishingOpen).toEqual(openExportChecks(checklist));
    expect(planner.finishingOpen).toHaveLength(DEFAULT_EXPORT_CHECKS.length - 1);
  });
});

describe("the workflow steps keep their place under an honest name", () => {
  it("are still on both track pages, no longer headed Finishing", () => {
    for (const file of ["src/app/tracks/[id]/page.tsx", "src/app/m/[trackId]/page.tsx"]) {
      const text = code(file);
      expect(text, file).toContain("<TrackFinishingSteps");
      expect(text, file).toContain("Workflow steps");
      expect(text, file).not.toMatch(/>\s*Finishing\s*</);
    }
  });
});

describe("migration 0044", () => {
  const dir = path.join(REPO_ROOT, "supabase/migrations");
  const sql = source("supabase/migrations/0044_export_checks.sql");

  it("is the only file with its number, in a sequence with no gap or repeat", () => {
    const numbers = readdirSync(dir)
      .filter((f) => f.endsWith(".sql"))
      .map((f) => f.slice(0, 4))
      .sort();
    expect(numbers.filter((n) => n === "0044")).toHaveLength(1);
    // Contiguous and used once each, whatever the newest one is: a second
    // file under one number leaves the apply order undefined.
    expect(numbers).toEqual(
      numbers.map((_, i) => String(i + 1).padStart(4, "0")),
    );
  });

  it("only adds: nothing is dropped or rewritten", () => {
    const statements = sql.replace(/^--.*$/gm, "");
    // `on delete cascade` is a rule, not a statement: only one that *starts*
    // with delete or update would rewrite anything.
    expect(statements).not.toMatch(/\bdrop\b|\btruncate\b/i);
    expect(statements).not.toMatch(/^\s*(delete|update)\b/im);
    expect(statements).toMatch(/create table if not exists export_checks/);
    expect(statements).toMatch(/create table if not exists track_export_checks/);
    expect(statements).toMatch(/alter table export_checks\s+enable row level security/);
    expect(statements).toMatch(/alter table track_export_checks\s+enable row level security/);
  });

  it("accepts exactly the keys the app writes", () => {
    expect(sql).toContain("'^[a-z0-9_-]{1,64}$'");
    expect(isExportCheckKey("heads_tails")).toBe(true);
    expect(isExportCheckKey("Has Space")).toBe(false);
    expect(isExportCheckKey("x".repeat(65))).toBe(false);
    expect(sql).toContain(`char_length(label) between 1 and ${MAX_EXPORT_CHECK_LABEL}`);
  });

  it("is named by the message its writes return", () => {
    expect(MIGRATION_0044_MISSING_MESSAGE).toContain("supabase/migrations/0044_export_checks.sql");
    const actions = code("src/app/actions/export-checks.ts");
    expect(actions).toContain("MIGRATION_0044_MISSING_MESSAGE");
    expect(actions).toContain("isMissingTable(");
  });

  it("is degraded for on every read", () => {
    const data = code("src/lib/data/export-checks.ts");
    expect(data.match(/isMissingTable\(/g)?.length).toBeGreaterThanOrEqual(2);
    expect(data).toContain("readExportChecks(null)");
  });
});
