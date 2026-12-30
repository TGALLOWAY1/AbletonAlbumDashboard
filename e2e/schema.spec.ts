import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { localStackEnv } from "../scripts/local-stack-env.mjs";

/**
 * The migrations and the app's idea of the database, compared.
 *
 * `src/lib/database.types.ts` is written by hand alongside each migration.
 * Nothing else checks that the two agree: a column the types name and no
 * migration creates type-checks perfectly and fails on the first query. Here
 * the stack has just been built from `supabase/migrations/` alone, so what
 * PostgREST reports *is* what the migrations produce — and it is held up
 * against the types file, table by table and column by column.
 *
 * No browser is involved; it lives with the browser tests because it needs
 * the same running stack.
 */

/**
 * Columns the database has and the types file leaves out, on purpose or by
 * history. They are harmless — the app simply never selects them — but they
 * are listed so that a *new* one is a decision someone made, not drift.
 */
const DATABASE_ONLY_COLUMNS = new Set([
  "sessions.activity",
  "sessions.category",
  "tracks.completed_at",
  "tracks.genre",
  "tracks.started_at",
]);

/** `Tables: { name: { Row: { column: type; … } … } … }` out of the types file. */
function tablesInTypes(): Map<string, Set<string>> {
  const source = readFileSync(
    path.join(process.cwd(), "src/lib/database.types.ts"),
    "utf8",
  );
  const tables = new Map<string, Set<string>>();
  const tableBlock = /^ {6}(\w+): \{\n {8}Row: \{\n([\s\S]*?)\n {8}\};?$/gm;
  for (const match of source.matchAll(tableBlock)) {
    const columns = new Set<string>();
    for (const line of match[2].split("\n")) {
      const column = /^ {10}(\w+)\??:/.exec(line);
      if (column) columns.add(column[1]);
    }
    tables.set(match[1], columns);
  }
  return tables;
}

/** Every table PostgREST serves from the `public` schema, with its columns. */
async function tablesInDatabase(): Promise<Map<string, Set<string>>> {
  const env = localStackEnv();
  const response = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/`, {
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
    },
  });
  expect(response.ok, `PostgREST answered ${response.status}`).toBe(true);
  const spec = (await response.json()) as {
    definitions?: Record<string, { properties?: Record<string, unknown> }>;
  };
  const tables = new Map<string, Set<string>>();
  for (const [name, definition] of Object.entries(spec.definitions ?? {})) {
    tables.set(name, new Set(Object.keys(definition.properties ?? {})));
  }
  return tables;
}

test("the types file and the migrations describe the same tables", async () => {
  const types = tablesInTypes();
  const database = await tablesInDatabase();

  // If the parser above stops matching the file's shape it would find
  // nothing and every check below would pass. It has to find the app.
  expect(types.size, "tables parsed out of database.types.ts").toBeGreaterThan(30);
  expect(types.get("tracks")).toContain("milestone");

  expect([...types.keys()].sort(), "tables").toEqual([...database.keys()].sort());
});

test("every column the app's types name exists once the migrations have run", async () => {
  const types = tablesInTypes();
  const database = await tablesInDatabase();

  const missing: string[] = [];
  for (const [table, columns] of types) {
    for (const column of columns) {
      if (!database.get(table)?.has(column)) missing.push(`${table}.${column}`);
    }
  }
  expect(missing, "in database.types.ts but created by no migration").toEqual([]);
});

test("the database has no column the types file has not been told about", async () => {
  const types = tablesInTypes();
  const database = await tablesInDatabase();

  const unknown: string[] = [];
  for (const [table, columns] of database) {
    for (const column of columns) {
      const name = `${table}.${column}`;
      if (!types.get(table)?.has(column) && !DATABASE_ONLY_COLUMNS.has(name)) unknown.push(name);
    }
  }
  expect(unknown, "created by a migration, missing from database.types.ts").toEqual([]);

  // And the allowlist does not outlive what it excuses.
  const stale = [...DATABASE_ONLY_COLUMNS].filter((name) => {
    const [table, column] = name.split(".");
    return !database.get(table)?.has(column) || types.get(table)?.has(column);
  });
  expect(stale, "listed as database-only but no longer so").toEqual([]);
});
