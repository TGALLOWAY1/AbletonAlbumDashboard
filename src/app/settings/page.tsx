import Link from "next/link";
import { DatabaseBackup, Disc3, Lock, LockOpen, Timer } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { listAlbums } from "@/lib/data/album";
import { signOut } from "@/app/actions/auth";
import { configuredOwnerEmail, getAccess } from "@/lib/auth/access";
import { ExportDataButton } from "@/components/settings/export-data-button";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const [albums, access] = await Promise.all([listAlbums(), getAccess()]);
  const activeAlbum = albums.find((a) => a.is_active) ?? null;

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-1 text-muted-foreground">
          Albums, sessions, your data and who can open this app.
        </p>
      </header>

      <AccountCard open={access === "open"} email={configuredOwnerEmail()} />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Disc3 className="h-4 w-4 text-primary" />
            Albums
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-sm text-muted-foreground">
            {albums.length === 0 ? (
              <>You haven&apos;t created any albums yet.</>
            ) : activeAlbum ? (
              <>
                Active album:{" "}
                <span className="font-medium text-foreground">
                  {activeAlbum.title?.trim() || "Untitled album"}
                </span>{" "}
                · {albums.length} total
              </>
            ) : (
              <>{albums.length} albums · no active album set</>
            )}
          </div>
          <Button asChild size="sm">
            <Link href="/tracks">Manage albums</Link>
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Timer className="h-4 w-4 text-primary" />
            Sessions
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-2 sm:grid-cols-3">
          <SettingsTile
            href="/settings/session-types"
            icon={Timer}
            title="Session types"
            description="Categories for focus and logged sessions (Sound Design, Arrangement, etc.) with colors."
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <DatabaseBackup className="h-4 w-4 text-primary" />
            Your data
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="min-w-0 text-sm text-muted-foreground">
            One JSON file with every track, task, session, note and layout.
            Audio, images and PDFs are not inside it — it lists where each one
            is stored.
          </p>
          <div className="shrink-0">
            <ExportDataButton />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

/**
 * Who can open the app. Until `OWNER_EMAIL` is set there is no sign-in at all,
 * and that is said here in as many words: an open door that looks like a
 * closed one is worse than either.
 */
function AccountCard({ open, email }: { open: boolean; email: string | null }) {
  if (open) {
    return (
      <Card className="border-warning/60">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <LockOpen className="h-4 w-4 text-warning" />
            Anyone with the link can open this app
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 text-sm text-muted-foreground">
          <p>
            Sign-in is built in but not switched on, so your tracks, notes and
            files are readable — and editable — by anyone who has the address.
            Three steps turn it on:
          </p>
          <ol className="flex list-decimal flex-col gap-1.5 pl-5">
            <li>
              In Supabase, open Authentication → Users and add a user with your
              email and a password.
            </li>
            <li>
              Still in Supabase, open Authentication → Sign In / Providers and
              turn off &ldquo;Allow new users to sign up&rdquo;.
            </li>
            <li>
              Where the app is hosted, set the environment variable{" "}
              <code className="rounded bg-surface-2 px-1 py-0.5 text-xs text-foreground">
                OWNER_EMAIL
              </code>{" "}
              to that email, then redeploy.
            </li>
          </ol>
          <p>The next visit will ask for the password.</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Lock className="h-4 w-4 text-primary" />
          Account
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 text-sm text-muted-foreground">
          Signed in as{" "}
          <span className="font-medium text-foreground wrap-anywhere">
            {email}
          </span>
          . Only this account can open the app.
        </div>
        <form action={signOut}>
          <Button type="submit" size="sm" variant="outline">
            Sign out
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function SettingsTile({
  href,
  icon: Icon,
  title,
  description,
}: {
  href: string;
  icon: typeof Timer;
  title: string;
  description: string;
}) {
  return (
    <Link
      href={href}
      className="flex flex-col gap-1 rounded-md border border-border bg-surface p-3 text-sm transition-colors hover:bg-surface-2"
    >
      <div className="flex items-center gap-2">
        <Icon className="h-4 w-4 text-primary" />
        <span className="font-medium">{title}</span>
      </div>
      <span className="text-xs text-muted-foreground">{description}</span>
    </Link>
  );
}
