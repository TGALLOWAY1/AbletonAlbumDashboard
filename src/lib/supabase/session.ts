import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { SESSION_COOKIE_OPTIONS } from "@/lib/auth/config";

/**
 * A Supabase client that acts as *whoever is signed in*, for the two server
 * actions that sign in and out.
 *
 * It is not the data client. `getServerSupabase()` reads and writes every
 * table with the service-role key and never sees a cookie; this one holds only
 * the public anon key and exists to keep the session cookie. Keeping them
 * apart means no query can accidentally run with a visitor's permissions, and
 * no cookie handling leaks into the hundred places that fetch data.
 */
export async function getSessionSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY in environment.",
    );
  }

  const cookieStore = await cookies();
  return createServerClient(url, anonKey, {
    cookieOptions: SESSION_COOKIE_OPTIONS,
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (toSet) => {
        for (const { name, value, options } of toSet) {
          cookieStore.set(name, value, options);
        }
      },
    },
  });
}
