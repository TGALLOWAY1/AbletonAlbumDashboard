import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { localStackEnv } from "../../scripts/local-stack-env.mjs";

/**
 * Direct access to the local stack for the tests themselves: clearing data
 * before a run, making accounts, and checking what a browser flow actually
 * stored. Service-role, so only ever pointed at the local stack — the URL
 * comes from `supabase status`, never from the environment.
 */
export function admin(): SupabaseClient {
  const env = localStackEnv();
  const url = new URL(env.NEXT_PUBLIC_SUPABASE_URL);
  if (url.hostname !== "127.0.0.1" && url.hostname !== "localhost") {
    throw new Error(`Refusing to run browser tests against ${url.host}: not a local stack.`);
  }
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * Empty the tables the specs write to. Deleting a track takes its tasks,
 * sections, estimates and the rest with it (they cascade); sessions and
 * studio tasks outlive a track, so they go first.
 */
export async function clearStudio(db = admin()): Promise<void> {
  for (const table of ["sessions", "actions", "tracks", "albums", "dashboard_layouts"]) {
    const { error } = await db.from(table).delete().not("id", "is", null);
    if (error) throw new Error(`Could not clear ${table}: ${error.message}`);
  }
}

/** Make sure an account exists with this password. Idempotent across runs. */
export async function ensureUser(email: string, password: string, db = admin()): Promise<void> {
  const { error } = await db.auth.admin.createUser({ email, password, email_confirm: true });
  if (error && !/already.*registered|already exists/i.test(error.message)) {
    throw new Error(`Could not create ${email}: ${error.message}`);
  }
}

const OWNER_ID = "00000000-0000-0000-0000-000000000001";

/**
 * A song put straight into the database, for a spec that is about something
 * other than creating one. Idempotent by name, so a spec can be re-run alone.
 */
export async function ensureTrack(name: string, db = admin()): Promise<string> {
  const found = await db.from("tracks").select("id").eq("name", name).limit(1);
  if (found.error) throw new Error(`Could not look for "${name}": ${found.error.message}`);
  if (found.data[0]) return found.data[0].id as string;
  const made = await db
    .from("tracks")
    .insert({ name, owner_id: OWNER_ID, status: "active" })
    .select("id")
    .single();
  if (made.error) throw new Error(`Could not create "${name}": ${made.error.message}`);
  return made.data.id as string;
}
