"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  LOGIN_PATH,
  isAuthConfigured,
  isOwnerEmail,
  isSessionCookieName,
  safeNextPath,
} from "@/lib/auth/config";
import { getSessionSupabase } from "@/lib/supabase/session";

/**
 * `email` is handed back so a failed attempt does not empty the field: React
 * resets a form after its action runs, and retyping an address because the
 * password was wrong is a small insult. The password is never echoed.
 */
export type SignInState = { error: string | null; email: string };

/** One message for a wrong address and a wrong password: which one it was is nobody else's business. */
const WRONG = "That email and password don't match.";
const UNREACHABLE = "Couldn't reach the sign-in service. Try again in a moment.";

/**
 * Sign in. On success this redirects and never returns; on failure it returns
 * the sentence to show under the form.
 */
export async function signIn(
  _previous: SignInState,
  formData: FormData,
): Promise<SignInState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const next = safeNextPath(String(formData.get("next") ?? ""));
  const fail = (error: string): SignInState => ({ error, email });

  if (!isAuthConfigured(process.env.OWNER_EMAIL)) {
    return fail(
      "Sign-in isn't switched on for this app yet. Set OWNER_EMAIL where it is hosted, then redeploy.",
    );
  }
  if (!email || !password) return fail("Enter your email and password.");

  try {
    const supabase = await getSessionSupabase();
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error) {
      if (error.code === "email_not_confirmed") {
        return fail(
          "This account's email hasn't been confirmed. Confirm it in Supabase under Authentication → Users, then sign in again.",
        );
      }
      if (error.status === 429) {
        return fail("Too many attempts. Wait a minute and try again.");
      }
      if (error.status === 400 || error.code === "invalid_credentials") {
        return fail(WRONG);
      }
      console.error("[auth] sign-in failed", error);
      return fail(UNREACHABLE);
    }

    // The password was right, but for some other account in this Supabase
    // project. That is not a way in: end the session it just started.
    if (!isOwnerEmail(data.user?.email, process.env.OWNER_EMAIL)) {
      await forgetSession(supabase);
      return fail(WRONG);
    }
  } catch (error) {
    console.error("[auth] sign-in failed", error);
    return fail(UNREACHABLE);
  }

  // The root layout drew this visit without the sidebar; it has to be drawn
  // again now that there is someone to draw it for.
  revalidatePath("/", "layout");
  redirect(next);
}

/**
 * End the session on this device, whether or not Supabase confirms it.
 *
 * The library asks the Auth server to end the session first and only then
 * removes the cookie, so a dropped connection or a 5xx would leave the cookie
 * in place — and the proxy would walk a "signed-out" owner straight back in.
 * So the cookies are deleted here regardless. Unconfirmed, the session may
 * live on at Supabase until its token expires; it is gone from this device.
 */
async function forgetSession(
  supabase: Awaited<ReturnType<typeof getSessionSupabase>> | null,
): Promise<void> {
  try {
    const result = await supabase?.auth.signOut({ scope: "local" });
    if (result?.error) {
      console.error("[auth] sign-out was not confirmed", result.error);
    }
  } catch (error) {
    console.error("[auth] sign-out was not confirmed", error);
  }

  const cookieStore = await cookies();
  for (const { name } of cookieStore.getAll()) {
    if (isSessionCookieName(name)) cookieStore.delete(name);
  }
}

/** Sign out of this device. Other devices stay signed in. */
export async function signOut(): Promise<void> {
  // Even with no client to ask (the Supabase env vars are missing), the
  // cookies still go.
  const supabase = await getSessionSupabase().catch(() => null);
  await forgetSession(supabase);
  revalidatePath("/", "layout");
  redirect(LOGIN_PATH);
}
