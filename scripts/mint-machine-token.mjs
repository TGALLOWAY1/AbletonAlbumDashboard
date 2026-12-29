#!/usr/bin/env node
// Mint a machine token: a key for a program, limited to what you list.
//
//   pnpm machine-token <name> <scope> [<scope> ...] [--expires YYYY-MM-DD]
//   pnpm machine-token mix-analyzer tracks.read observations.write --expires 2027-06-30
//
// It prints the token once — it is stored nowhere, here or in the app — and
// the entry to add to the MACHINE_TOKENS environment variable, which holds
// only the token's SHA-256. Nothing is sent anywhere and nothing is written
// to disk. See docs/machine-access.md.
//
// The three patterns below are the app's own (src/lib/auth/machine.ts);
// machine-access.test.ts fails if the two files stop agreeing.
import { createHash, randomBytes } from "node:crypto";

const TOKEN_NAME_PATTERN = /^[a-z0-9][a-z0-9_-]{0,39}$/;
const SCOPE_PATTERN = /^[a-z][a-z0-9_]*\.(read|write)$/;
const MACHINE_TOKEN_PREFIX = "ff5_";

function fail(message) {
  console.error(`\n${message}\n`);
  console.error("Usage: pnpm machine-token <name> <scope> [<scope> ...] [--expires YYYY-MM-DD]");
  console.error("  e.g. pnpm machine-token mix-analyzer tracks.read observations.write --expires 2027-06-30\n");
  process.exit(1);
}

const args = process.argv.slice(2);
let expires = null;
const at = args.indexOf("--expires");
if (at !== -1) {
  expires = args[at + 1] ?? "";
  args.splice(at, 2);
  const day = new Date(`${expires}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(expires) || Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== expires) {
    fail(`"${expires}" is not a date. Write the last day the token should work as YYYY-MM-DD.`);
  }
  if (day.getTime() + 24 * 60 * 60 * 1000 <= Date.now()) {
    fail(`${expires} has already passed, so the token would never work.`);
  }
}

const [name, ...scopes] = args;
if (!name) fail("Give the token a name: who or what will hold it.");
if (!TOKEN_NAME_PATTERN.test(name)) {
  fail(`"${name}" cannot be a token name. Use lowercase letters, digits, "-" and "_" (it is printed in logs).`);
}
if (scopes.length === 0) {
  fail("List at least one scope — what the token may do, as <what>.read or <what>.write.");
}
for (const scope of scopes) {
  if (!SCOPE_PATTERN.test(scope)) {
    fail(`"${scope}" is not a scope. A scope is <what>.read or <what>.write, e.g. tracks.read.`);
  }
}

const token = MACHINE_TOKEN_PREFIX + randomBytes(32).toString("base64url");
const entry = {
  name,
  sha256: createHash("sha256").update(token).digest("hex"),
  scopes: [...new Set(scopes)],
  ...(expires ? { expires } : {}),
};

// If the variable is in this shell, print the whole new value, so adding a
// token cannot drop the ones already there.
let existing = [];
let existingNote = "";
if (process.env.MACHINE_TOKENS) {
  try {
    const parsed = JSON.parse(process.env.MACHINE_TOKENS);
    if (Array.isArray(parsed)) existing = parsed;
    else existingNote = "(MACHINE_TOKENS in this shell is not a JSON array, so it was not merged.)";
  } catch {
    existingNote = "(MACHINE_TOKENS in this shell is not valid JSON, so it was not merged.)";
  }
}
if (existing.some((t) => t && t.name === name)) {
  fail(`MACHINE_TOKENS already has a token named "${name}". Pick another name, or remove that entry first.`);
}

console.log(`
Token for "${name}" — shown once, stored nowhere. Give it to the program
that will use it, as a secret (an environment variable, never a file in a
repository):

  ${token}

It may: ${entry.scopes.join(", ")}
It works ${expires ? `through ${expires} (UTC)` : "until its entry is removed"}.

Add this entry to MACHINE_TOKENS where the app is hosted, then redeploy:

  ${JSON.stringify(entry)}

${existing.length > 0 ? `With the ${existing.length} already in this shell's MACHINE_TOKENS, the whole value is:` : "As the whole value (no other tokens):"}

  ${JSON.stringify([...existing, entry])}
${existingNote ? `\n${existingNote}\n` : ""}
Check it once deployed:

  curl -H "Authorization: Bearer <the token>" https://<your app>/api/machine/whoami

To take it away again, remove its entry and redeploy.
`);
