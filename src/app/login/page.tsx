import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth/login-form";
import { getAccess } from "@/lib/auth/access";
import { safeNextPath } from "@/lib/auth/config";

export const metadata: Metadata = { title: "Sign in · Finish Five" };

/**
 * The only page a visitor who is not signed in can see. It reads nothing from
 * the database — the root layout leaves the sidebar off for the same reason.
 */
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const { next: rawNext } = await searchParams;
  const next = safeNextPath(Array.isArray(rawNext) ? rawNext[0] : rawNext);

  // With no gate there is nothing to sign in to, and the proxy has already
  // sent a signed-in owner on their way.
  if ((await getAccess()) !== "locked") redirect(next);

  return (
    <div className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <h1 className="text-2xl font-semibold tracking-tight">Finish Five</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Sign in to open your studio.
          </p>
        </div>
        <div className="rounded-xl border border-border bg-surface p-5 shadow-sm">
          <LoginForm next={next} />
        </div>
      </div>
    </div>
  );
}
