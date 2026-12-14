import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { getRangeStats, type AnalyticsSession, type AnalyticsTrack } from "@/lib/analytics";
import {
  BREAKDOWN_LIMIT,
  formatShare,
  NO_KIND_KEY,
  NO_TRACK_KEY,
  OTHER_KEY,
  timeByKind,
  timeBySong,
} from "@/lib/analytics-breakdown";

// Where the time went. The rule both breakdowns keep is that they are the
// same window's time cut another way: the rows always add up to it.

const REPO_ROOT = path.resolve(__dirname, "../../..");

function code(file: string) {
  return readFileSync(path.join(REPO_ROOT, file), "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
}

const session = (
  trackId: string | null,
  minutes: number,
  extra: Partial<AnalyticsSession> = {},
): AnalyticsSession => ({
  trackId,
  startedAt: "2026-12-10T10:00:00Z",
  durationSeconds: minutes * 60,
  status: "completed",
  ...extra,
});

const tracks: AnalyticsTrack[] = [
  { id: "a", status: "active", name: "Glass Highway" },
  { id: "b", status: "active", name: "Low Tide" },
  { id: "c", status: "active", name: "  " },
];

const total = (rows: { seconds: number }[]) => rows.reduce((sum, r) => sum + r.seconds, 0);

describe("time by song", () => {
  const sessions = [
    session("a", 30),
    session("b", 90),
    session("a", 45),
    session(null, 20),
    session("gone", 10),
    session("c", 5),
  ];
  const rows = timeBySong(sessions, tracks);

  it("is longest first, with the track-less time last", () => {
    expect(rows.map((r) => [r.label, r.seconds / 60, r.sessions])).toEqual([
      ["Low Tide", 90, 1],
      ["Glass Highway", 75, 2],
      ["Deleted track", 10, 1],
      ["Untitled track", 5, 1],
      ["No track", 20, 1],
    ]);
    expect(rows.at(-1)?.key).toBe(NO_TRACK_KEY);
  });

  it("adds up to the window's total", () => {
    expect(total(rows)).toBe(200 * 60);
    expect(rows.reduce((sum, r) => sum + r.share, 0)).toBeCloseTo(1);
  });

  it("measures bars against the longest row, not the total", () => {
    expect(rows[0].bar).toBe(1);
    expect(rows[1].bar).toBeCloseTo(75 / 90);
    expect(rows[0].share).toBeCloseTo(90 / 200);
  });

  it("links a song that still exists, and nothing else", () => {
    expect(rows.find((r) => r.label === "Low Tide")?.href).toBe("/tracks/b");
    expect(rows.find((r) => r.label === "Deleted track")?.href).toBeUndefined();
    expect(rows.find((r) => r.key === NO_TRACK_KEY)?.href).toBeUndefined();
  });

  it("folds a long tail into one row and still adds up", () => {
    const many = Array.from({ length: 12 }, (_, i) => session(`t${i}`, 10 + i));
    const names = many.map((s, i) => ({ id: s.trackId!, status: "active", name: `Song ${i}` }));
    const folded = timeBySong([...many, session(null, 3)], names);
    expect(folded).toHaveLength(BREAKDOWN_LIMIT);
    expect(folded.at(-1)?.key).toBe(NO_TRACK_KEY);
    const other = folded.at(-2)!;
    expect(other.key).toBe(OTHER_KEY);
    expect(other.label).toBe("6 more");
    expect(other.sessions).toBe(6);
    expect(total(folded)).toBe(total(many.map((s) => ({ seconds: s.durationSeconds }))) + 180);
  });

  it("drops a bucket with no time rather than drawing an empty bar", () => {
    expect(timeBySong([session("a", 0), session("b", 10)], tracks).map((r) => r.label)).toEqual(["Low Tide"]);
    expect(timeBySong([], tracks)).toEqual([]);
  });
});

describe("time by session kind", () => {
  const sessions = [
    session("a", 60, { kind: "mixing" }),
    session("a", 30, { kind: "sound_design" }),
    session("b", 45, { kind: "mixing" }),
    session("b", 200, { kind: null }),
    session(null, 15),
  ];
  const rows = timeByKind(sessions);

  it("names each kind and keeps unplanned time last, however large", () => {
    expect(rows.map((r) => [r.label, r.seconds / 60, r.sessions])).toEqual([
      ["Mixing", 105, 2],
      ["Sound Design", 30, 1],
      ["No plan", 215, 2],
    ]);
    expect(rows.at(-1)?.key).toBe(NO_KIND_KEY);
    // The longest row sets the scale even when it is the last one.
    expect(rows.at(-1)?.bar).toBe(1);
  });

  it("adds up to the same total as the by-song split", () => {
    expect(total(rows)).toBe(total(timeBySong(sessions, tracks)));
  });
});

describe("both splits are the heatmap's own window", () => {
  it("add up to the range's Time figure", () => {
    const now = new Date("2026-12-14T12:00:00Z");
    const sessions = [
      session("a", 30, { startedAt: "2026-12-13T10:00:00Z", kind: "mixing" }),
      session("b", 50, { startedAt: "2026-12-01T10:00:00Z" }),
      // Outside 30 days: in neither the figure nor the breakdowns.
      session("a", 400, { startedAt: "2026-09-01T10:00:00Z", kind: "mixing" }),
    ];
    const stats = getRangeStats({ sessions, tasks: [], range: "30d", now });
    expect(stats.totalSeconds).toBe(80 * 60);
    expect(total(timeBySong(stats.sessions, tracks))).toBe(stats.totalSeconds);
    expect(total(timeByKind(stats.sessions))).toBe(stats.totalSeconds);
  });

  it("is what the analytics page draws from", () => {
    const panel = code("src/components/analytics/analytics-dashboard.tsx");
    expect(panel).toContain("timeBySong(stats.sessions, tracks)");
    expect(panel).toContain("timeByKind(stats.sessions)");
  });
});

describe("a share in words", () => {
  it("never prints 0% beside a bar that is there", () => {
    expect(formatShare(0.384)).toBe("38%");
    expect(formatShare(0.004)).toBe("<1%");
    expect(formatShare(0)).toBe("0%");
    expect(formatShare(1)).toBe("100%");
  });
});

describe("reading kinds degrades without the column", () => {
  const data = code("src/lib/data/analytics.ts");

  it("retries without sessions.workflow and says kinds are not recorded", () => {
    expect(data).toContain("const kindsRecorded = !isMissingColumn(withKind.error);");
    expect(data).toMatch(/kindsRecorded\s*\? withKind\s*: await supabase\.from\("sessions"\)\.select\(SESSION_COLUMNS\)/);
    expect(data).toContain("0041_production_workflows.sql");
    // Any other failure still throws: zeros over a real history is the bug.
    expect(data).toContain("if (sessionsRes.error) throw sessionsRes.error;");
  });

  it("the panel says so instead of filing everything under No plan", () => {
    const panel = code("src/components/analytics/analytics-dashboard.tsx");
    expect(panel).toMatch(/kindsRecorded \? \(\s*<BreakdownList title="By session kind"/);
  });
});
