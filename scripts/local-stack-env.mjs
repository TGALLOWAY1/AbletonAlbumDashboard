// Connection settings for the local Supabase stack (`supabase start`), under
// the names this app reads them by.
//
//   node scripts/local-stack-env.mjs            print KEY=value lines
//   node scripts/local-stack-env.mjs >> .env.local
//
// The browser tests import `localStackEnv()` so the app they start points at
// the local stack and nothing else. The values come from the running stack
// (`supabase status`) rather than being written down here: they are the
// CLI's fixed development keys today, but that is the CLI's business.
import { execFileSync } from "node:child_process";

const HINT =
  "The local Supabase stack is not running. Start it with `supabase start` " +
  "(Docker must be running; see docs/testing.md).";

export function localStackEnv() {
  let raw;
  try {
    raw = execFileSync("supabase", ["status", "-o", "json"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, DO_NOT_TRACK: "1" },
    });
  } catch (error) {
    const detail = String(error?.stderr || error?.message || "").trim().split("\n").pop();
    throw new Error(`${HINT}\n  supabase status: ${detail}`);
  }
  // `status` prints one JSON object; anything around it is a notice.
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start === -1 || end === -1) throw new Error(HINT);
  const status = JSON.parse(raw.slice(start, end + 1));
  for (const key of ["API_URL", "ANON_KEY", "SERVICE_ROLE_KEY"]) {
    if (!status[key]) throw new Error(`${HINT}\n  supabase status did not report ${key}.`);
  }
  return {
    NEXT_PUBLIC_SUPABASE_URL: status.API_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: status.ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: status.SERVICE_ROLE_KEY,
  };
}

// Run directly, print them. (Not `import.meta`: the Playwright config loads
// this file too, compiled to CommonJS, where that does not exist.)
if ((process.argv[1] ?? "").endsWith("local-stack-env.mjs")) {
  try {
    for (const [key, value] of Object.entries(localStackEnv())) {
      process.stdout.write(`${key}=${value}\n`);
    }
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exit(1);
  }
}
