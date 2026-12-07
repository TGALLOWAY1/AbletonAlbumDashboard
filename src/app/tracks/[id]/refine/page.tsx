import Link from "next/link";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { RefineWorkspace } from "@/components/listen/refine-workspace";
import { Button } from "@/components/ui/button";
import { getObservations } from "@/lib/data/listening";
import { getOpenActionsForTrack, getTrack } from "@/lib/data/tracks";
import { buildImprovements } from "@/lib/improvements";
import { MILESTONE_DONE_WHEN } from "@/lib/milestones";
import { formatMinutes } from "@/lib/task-details";
import { listenHref } from "@/lib/track-links";
import { trackPaneHref } from "@/lib/track-pane";
import { isMobileUserAgent } from "@/lib/user-agent";

export const dynamic = "force-dynamic";

/**
 * The refinement workspace — where the improvements captured while listening
 * get worked through.
 *
 * One responsive route for both track surfaces, like the listen page it is
 * paired with. The headline counts what is on the list and how much of it is
 * still an undecided observation, because the first job here is often to
 * finish deciding.
 */
export default async function RefinePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [track, mobile] = await Promise.all([getTrack(id), isMobileUserAgent()]);
  if (!track) notFound();

  const [tasks, observations] = await Promise.all([
    getOpenActionsForTrack(track.id),
    getObservations(track.id),
  ]);
  const improvements = buildImprovements({ tasks, observations });
  const taskCount = improvements.filter((i) => i.kind === "task").length;
  const undecided = improvements.length - taskCount;
  const minutes = improvements.reduce((sum, i) => sum + (i.estimatedMinutes ?? 0), 0);
  const backHref = mobile ? trackPaneHref(track.id, "tasks") : `/tracks/${track.id}`;

  return (
    <div className="@container mx-auto flex w-full max-w-4xl flex-col gap-5">
      <div>
        <BackLink fallback={backHref} label={track.name} className="-ml-2" />
      </div>

      <header className="flex flex-wrap items-end gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Refinement workspace
          </p>
          <h1 className="text-2xl font-semibold tracking-tight wrap-anywhere">{track.name}</h1>
          <p className="text-sm text-muted-foreground">
            {improvements.length === 0
              ? "What you hear while listening lands here as a list you can group, trim and work through."
              : [
                  `${taskCount} ${taskCount === 1 ? "task" : "tasks"} from listening`,
                  minutes > 0 ? `about ${formatMinutes(minutes)} estimated` : null,
                  undecided > 0
                    ? `${undecided} ${undecided === 1 ? "observation" : "observations"} still to decide`
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
          </p>
          <p className="text-xs text-muted-foreground">
            The Refinement milestone is done when: {MILESTONE_DONE_WHEN.refinement.toLowerCase()}.
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href={listenHref(track.id)}>Listen &amp; Identify</Link>
        </Button>
      </header>

      <RefineWorkspace
        trackId={track.id}
        trackName={track.name}
        tasks={tasks}
        observations={observations}
      />
    </div>
  );
}
