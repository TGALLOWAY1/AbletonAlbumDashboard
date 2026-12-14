"use client";
import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@/lib/database.types";
import { SESSION_COOKIE_OPTIONS } from "@/lib/auth/config";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

let cached: ReturnType<typeof createBrowserClient<Database>> | null = null;

/**
 * The browser's Supabase client — used only for uploads straight to Storage
 * (bounces, covers, PDFs), which are too large to pass through a server
 * action.
 *
 * It reads the session the sign-in gate keeps in cookies, so once you are
 * signed in an upload goes out as *you* rather than as the anonymous public.
 * Nothing depends on that yet — the buckets still accept anonymous uploads —
 * but it is what lets a later migration close them to everyone else without
 * breaking a single upload. Signed out, or with no gate configured, it behaves
 * exactly as the anonymous client it replaced.
 */
export function getBrowserSupabase() {
  if (!cached) {
    cached = createBrowserClient<Database>(url, anonKey, {
      cookieOptions: SESSION_COOKIE_OPTIONS,
    });
  }
  return cached;
}
