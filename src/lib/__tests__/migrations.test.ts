import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const DIR = path.join(process.cwd(), "supabase/migrations");
const files = readdirSync(DIR).filter((name) => name.endsWith(".sql")).sort();

/**
 * The rules CLAUDE.md gives for a migration file, checked instead of
 * remembered. (That each one *runs*, from an empty database and in order, is
 * checked by CI's `supabase start`; that the result matches the app's types
 * is `e2e/schema.spec.ts`.)
 */
describe("supabase/migrations", () => {
  it("names every file NNNN_name.sql", () => {
    expect(readdirSync(DIR).filter((name) => !/^\d{4}_[a-z0-9_]+\.sql$/.test(name))).toEqual([]);
  });

  it("uses each number once, with none skipped", () => {
    // Two files sharing a number leaves the apply order undefined and lets
    // one silently never run — which has happened (0026).
    const numbers = files.map((name) => Number(name.slice(0, 4)));
    expect(numbers).toEqual(numbers.map((_, index) => index + 1));
  });

  it("says DATA LOSS in the header of any migration that drops a table or a column", () => {
    // Four older files predate the rule; they are applied everywhere already,
    // and rewriting an applied migration is its own hazard.
    const BEFORE_THE_RULE = new Set([
      "0010_albums.sql",
      "0017_drop_samples.sql",
      "0020_library_redesign.sql",
      "0027_track_pins.sql",
    ]);
    const unmarked = files.filter((name) => {
      if (BEFORE_THE_RULE.has(name)) return false;
      const sql = readFileSync(path.join(DIR, name), "utf8");
      const statements = sql.replace(/--.*$/gm, "");
      return /\bdrop\s+(table|column)\b/i.test(statements) && !/DATA LOSS/.test(sql);
    });
    expect(unmarked).toEqual([]);
  });
});

describe("the migration plan the deploy workflow reads", () => {
  const SCRIPT = path.join(process.cwd(), "scripts/migration-plan.mjs");
  // What `supabase db push --dry-run` prints (CLI 3.8), captured from the local stack.
  const UP_TO_DATE = [
    "Target: local stack (127.0.0.1:54322)",
    "DRY RUN: migrations will *not* be pushed to the database.",
    '{"upToDate":true,"dryRun":true,"migrations":[],"seeds":[],"roles":[],"message":"Local database is up to date."}',
  ].join("\n");
  const pendingOutput = (...names: string[]) =>
    [
      "DRY RUN: migrations will *not* be pushed to the database.",
      "Would push these migrations:",
      ...names.map((name) => ` • ${name}`),
      JSON.stringify({ upToDate: false, dryRun: true, migrations: names }),
    ].join("\n");

  const run = (input: string, env: Record<string, string> = {}) => {
    try {
      const stdout = execFileSync(process.execPath, [SCRIPT], {
        input,
        encoding: "utf8",
        env: { ...process.env, GITHUB_OUTPUT: "", GITHUB_STEP_SUMMARY: "", ...env },
        stdio: ["pipe", "pipe", "pipe"],
      });
      return { code: 0, stdout };
    } catch (error) {
      const failed = error as { status: number; stdout: string };
      return { code: failed.status, stdout: failed.stdout };
    }
  };

  const destructive = files.find((name) =>
    /DATA LOSS/.test(readFileSync(path.join(DIR, name), "utf8")),
  )!;
  const harmless = files.find(
    (name) => !/DATA LOSS/.test(readFileSync(path.join(DIR, name), "utf8")),
  )!;

  it("has nothing to do when the database is up to date", () => {
    const result = run(UP_TO_DATE);
    expect(result.code).toBe(0);
    expect(result.stdout).toContain("up to date");
  });

  it("lists what is waiting and lets an ordinary migration through", () => {
    const result = run(pendingOutput(harmless));
    expect(result.code).toBe(0);
    expect(result.stdout).toContain(harmless);
    expect(result.stdout).not.toContain("DATA LOSS");
  });

  it("stops on a migration marked DATA LOSS until a person allows it", () => {
    expect(destructive, "the repo has at least one marked migration to test with").toBeTruthy();
    const stopped = run(pendingOutput(harmless, destructive));
    expect(stopped.code).toBe(3);
    expect(stopped.stdout).toContain(`\`${destructive}\` — **DATA LOSS**`);

    expect(run(pendingOutput(harmless, destructive), { ALLOW_DATA_LOSS: "true" }).code).toBe(0);
  });

  it("applies nothing when it cannot read the plan, or cannot read a file in it", () => {
    expect(run("Error: connection refused").code).toBe(2);
    expect(run("").code).toBe(2);
    expect(run('{"migrations":"all of them"}').code).toBe(2);
    // A name that is not a file in the directory is treated as destructive.
    expect(run(pendingOutput("9999_not_here.sql")).code).toBe(3);
    expect(run(pendingOutput("../../etc/passwd")).code).toBe(3);
  });
});
