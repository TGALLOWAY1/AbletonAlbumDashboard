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
