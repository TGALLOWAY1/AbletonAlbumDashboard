import Link from "next/link";
import { ListChecks, Music4, Plus, Timer } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * The dashboard before there is a song.
 *
 * Every widget in the default layout is a window onto a track — the current
 * one, its tasks, its plan, the shortlist — so with no tracks at all the page
 * was ten cards each explaining, in its own words, that it had nothing to
 * show. This is the one thing they were all asking for.
 *
 * Shown only when the library is empty (`hasAnyTrack`), never on a failed
 * read: a dashboard hidden by a timeout would be a worse bug than ten empty
 * cards.
 */
export function FirstSong() {
  return (
    <section
      aria-labelledby="first-song-title"
      className="mx-auto flex w-full max-w-md flex-col gap-5 rounded-xl border border-border bg-surface p-6 text-center shadow-sm md:mt-10"
    >
      <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
        <Music4 aria-hidden className="h-6 w-6" />
      </span>
      <div className="flex flex-col gap-2">
        <h1 id="first-song-title" className="text-2xl font-semibold tracking-tight">
          Add your first song
        </h1>
        <p className="text-sm text-muted-foreground">
          Finish Five keeps up to five songs in front of you until they are done. It only needs a
          name to start.
        </p>
      </div>
      <Button asChild size="lg">
        <Link href="/tracks/new">
          <Plus className="h-5 w-5" />
          Add a song
        </Link>
      </Button>
      <ul className="flex flex-col gap-2 border-t border-border pt-4 text-left text-sm text-muted-foreground">
        <li className="flex items-start gap-2">
          <ListChecks aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
          <span>It is pinned here with its next task and how far along it is.</span>
        </li>
        <li className="flex items-start gap-2">
          <Timer aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
          <span>Each sitting gets a plan and a timer, and ends with what to do next.</span>
        </li>
      </ul>
    </section>
  );
}
