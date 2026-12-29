#!/usr/bin/env node
// Read what `supabase db push --dry-run --output-format json` printed and say
// which migrations are waiting, and whether any of them destroys data.
//
//   supabase db push --dry-run --output-format json | node scripts/migration-plan.mjs
//
// Used by .github/workflows/migrate.yml. A migration whose header carries the
// words DATA LOSS (the repo's rule for a drop) is not applied by a deploy on
// its own: exit code 3 stops the run until a person starts it by hand.
//
// Exit codes: 0 nothing waiting or safe to apply · 2 the plan could not be
// read (so nothing is applied) · 3 a waiting migration is marked DATA LOSS
// and ALLOW_DATA_LOSS is not "true".
import { appendFileSync, readFileSync } from "node:fs";
import path from "node:path";

/** The CLI's plan out of everything it printed: the last line that is JSON with a `migrations` list. */
export function readPlan(output) {
  const lines = String(output).split("\n").map((line) => line.trim()).filter(Boolean);
  for (const line of lines.reverse()) {
    if (!line.startsWith("{")) continue;
    try {
      const parsed = JSON.parse(line);
      if (Array.isArray(parsed.migrations) && parsed.migrations.every((m) => typeof m === "string")) {
        return parsed.migrations;
      }
    } catch {
      // Not the line we are after.
    }
  }
  return null;
}

/** Which of `files` say DATA LOSS. A file that cannot be read counts: unknown is not safe. */
export function destructive(files, directory) {
  return files.filter((file) => {
    if (path.basename(file) !== file) return true;
    try {
      return /DATA LOSS/.test(readFileSync(path.join(directory, file), "utf8"));
    } catch {
      return true;
    }
  });
}

function report(lines) {
  const text = lines.join("\n");
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
}

function output(values) {
  if (!process.env.GITHUB_OUTPUT) return;
  for (const [key, value] of Object.entries(values)) {
    appendFileSync(process.env.GITHUB_OUTPUT, `${key}=${value}\n`);
  }
}

if (process.argv[1] && process.argv[1].endsWith("migration-plan.mjs")) {
  const pending = readPlan(readFileSync(0, "utf8"));
  if (pending === null) {
    report(["### Migrations", "", "The Supabase CLI's plan could not be read, so nothing was applied."]);
    process.exit(2);
  }
  const risky = destructive(pending, path.join(process.cwd(), "supabase", "migrations"));
  output({ pending: pending.length, destructive: risky.length });

  if (pending.length === 0) {
    report(["### Migrations", "", "The database is up to date."]);
    process.exit(0);
  }
  report([
    "### Migrations",
    "",
    `${pending.length} waiting:`,
    "",
    ...pending.map((file) => `- \`${file}\`${risky.includes(file) ? " — **DATA LOSS**" : ""}`),
  ]);
  if (risky.length > 0 && process.env.ALLOW_DATA_LOSS !== "true") {
    report([
      "",
      "A waiting migration is marked DATA LOSS, so it was not applied automatically.",
      "Read its header, then run this workflow by hand with **Apply** and **Allow data loss** ticked.",
    ]);
    process.exit(3);
  }
}
