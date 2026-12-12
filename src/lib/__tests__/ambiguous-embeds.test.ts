import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// PostgREST resolves an embed like `tracks(owner_id)` by finding the foreign
// key between the two tables. When there are two, it refuses to pick one and
// the whole request fails with PGRST201. That happened in production:
// migration 0043 added `tracks.final_version_id -> track_versions`, a second
// relationship beside `track_versions.track_id -> tracks`, and the bounce
// count in `fetchOutcomeEvents` — written before it — started failing on every
// dashboard load, taking the Weekly Outcomes widget with it.
//
// Nothing type-checks a select string, so this reads the migrations for table
// pairs joined by more than one foreign key and then every query in `src` for
// an embed across such a pair that does not name the key (`tracks!<fkey>(…)`).
// Adding a second foreign key between two tables now fails here, pointing at
// the queries that need a hint, instead of failing in production.

const ROOT = path.resolve(__dirname, "../../..");
const MIGRATIONS = path.join(ROOT, "supabase/migrations");
const SRC = path.join(ROOT, "src");

function stripSqlComments(sql: string): string {
  return sql.replace(/--.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
}

const pairKey = (a: string, b: string) => [a, b].sort().join("|");

/** How many foreign keys join each pair of distinct tables, in either direction. */
function foreignKeyCounts(): Map<string, number> {
  const counts = new Map<string, number>();
  const files = readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files) {
    const sql = stripSqlComments(readFileSync(path.join(MIGRATIONS, file), "utf8"));
    for (const statement of sql.split(";")) {
      const owner =
        /create\s+table\s+(?:if\s+not\s+exists\s+)?(?:public\.)?(\w+)/i.exec(statement) ??
        /alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?(?:public\.)?(\w+)/i.exec(statement);
      if (!owner) continue;
      const table = owner[1].toLowerCase();
      for (const ref of statement.matchAll(/references\s+(?:public\.)?(\w+)/gi)) {
        const target = ref[1].toLowerCase();
        if (target === table) continue;
        const key = pairKey(table, target);
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }
  }
  return counts;
}

function ambiguousPairs(): Set<string> {
  return new Set(
    [...foreignKeyCounts()].filter(([, count]) => count > 1).map(([key]) => key),
  );
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) {
      return name === "__tests__" ? [] : sourceFiles(full);
    }
    return /\.tsx?$/.test(name) && name !== "database.types.ts" ? [full] : [];
  });
}

type Offence = { from: string; embed: string; text: string };

/** Embeds across an ambiguous pair that do not name their foreign key. */
function unhintedEmbeds(code: string, pairs: Set<string>): Offence[] {
  const offences: Offence[] = [];
  for (const from of code.matchAll(/\.from\(\s*["'`](\w+)["'`]\s*\)/g)) {
    const table = from[1];
    const start = (from.index ?? 0) + from[0].length;
    // One query: up to the end of the statement, or the next query if sooner.
    const rest = code.slice(start);
    const end = Math.min(
      ...[rest.indexOf(";"), rest.search(/\.from\(/)].filter((i) => i >= 0),
      rest.length,
    );
    const query = rest.slice(0, end);
    // Only what is inside string literals — a select list, not the code around it.
    for (const literal of query.matchAll(/(["'`])((?:\\.|(?!\1)[\s\S])*)\1/g)) {
      for (const embed of literal[2].matchAll(/(?:\w+:)?(\w+)((?:!\w+)*)\s*\(/g)) {
        const target = embed[1];
        if (!pairs.has(pairKey(table, target))) continue;
        const hints = embed[2].split("!").filter(Boolean);
        // `!inner` / `!left` say how to join, not which key to join on.
        const namesKey = hints.some((h) => h !== "inner" && h !== "left");
        if (!namesKey) offences.push({ from: table, embed: target, text: embed[0] });
      }
    }
  }
  return offences;
}

describe("embeds across tables joined by more than one foreign key", () => {
  const pairs = ambiguousPairs();

  it("finds the pair that broke production (the detector still reads the migrations)", () => {
    expect(pairs.has(pairKey("tracks", "track_versions"))).toBe(true);
    // And does not cry wolf about an ordinary single-key relationship.
    expect(pairs.has(pairKey("tracks", "track_sections"))).toBe(false);
  });

  it("flags the query as it was written before the fix, and accepts the fix", () => {
    const before = `supabase.from("track_versions").select("created_at, track:tracks!inner(owner_id)");`;
    const after = `supabase.from("track_versions").select("created_at, track:tracks!track_versions_track_id_fkey!inner(owner_id)");`;
    const reverse = `supabase.from("tracks").select("id, track_versions(id)");`;
    expect(unhintedEmbeds(before, pairs)).toHaveLength(1);
    expect(unhintedEmbeds(after, pairs)).toHaveLength(0);
    expect(unhintedEmbeds(reverse, pairs)).toHaveLength(1);
  });

  it("every such embed in src names the foreign key it means", () => {
    const offences = sourceFiles(SRC).flatMap((file) =>
      unhintedEmbeds(readFileSync(file, "utf8"), pairs).map(
        (o) => `${path.relative(ROOT, file)}: from("${o.from}") embeds ${o.text}…) without !<foreign key>`,
      ),
    );
    expect(offences).toEqual([]);
  });
});
