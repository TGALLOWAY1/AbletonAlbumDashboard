import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { EstimateTrendChart } from "@/components/completion/estimate-trend-chart";
import { FinishWorkspace } from "@/components/completion/finish-workspace";
import { HoursRemainingButton } from "@/components/completion/hours-remaining-button";
import { TrackFinishingSteps } from "@/components/track-finishing-steps";
import { EstimateTrendLine } from "@/components/completion/estimate-trend-line";
import {
  completionModeSince,
  finishLine,
  isFinished,
  nextPinCandidates,
  scopeChange,
  scopeOf,
} from "@/lib/completion";
import { getParkedIdeas } from "@/lib/data/completion";
import { getListeningForTracks, getObservations } from "@/lib/data/listening";
import {
  countPinnedTracks,
  getAllTracks,
  getCompletedActionsForTrack,
  getOpenActionsForTrack,
  getTrack,
} from "@/lib/data/tracks";
import { getVersionsForTrack } from "@/lib/data/versions";
import { formatHoursRemaining } from "@/lib/estimates";
import { pendingObservations } from "@/lib/observations";
import { sumOpenEstimates } from "@/lib/task-details";
import { trackPaneHref } from "@/lib/track-pane";
import { MAX_PINNED_TRACKS } from "@/lib/types";
import { isMobileUserAgent } from "@/lib/user-agent";

export const dynamic = "force-dynamic";

/**
 * The finish line — where a song moves from being explored to being
 * finished, and where it is marked finished.
 *
 * One responsive route for both track surfaces, like the arrangement, palette
 * and listen pages; only the back link is decided per user agent. Everything
 * the page prints is read off the track as it stands: the scope from its open
 * tasks' priorities, the four steps from tasks, listens, observations and the
 * finishing checklist, the trend from the estimate log. Nothing is stored
 * about "progress toward finished" and nothing is a percentage.
 */
export default async function FinishPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [track, mobile] = await Promise.all([getTrack(id), isMobileUserAgent()]);
  if (!track) notFound();

  const finished = isFinished(track);
  const [open, completed, observations, listening, parked, versions, pinnedCount, allTracks] =
    await Promise.all([
      getOpenActionsForTrack(track.id),
      getCompletedActionsForTrack(track.id),
      getObservations(track.id),
      getListeningForTracks([track.id]),
      getParkedIdeas(track.id),
      getVersionsForTrack(track.id),
      countPinnedTracks(),
      // Only a finished song offers its slot to another.
      finished ? getAllTracks() : Promise.resolve([]),
    ]);

  const since = completionModeSince(track);
  const scope = scopeOf(open);
  const heard = listening.get(track.id);
  const checksOpen = track.finishingSteps.filter((s) => s.completedAt == null).length;
  const line = finishLine({
    scope,
    pendingObservations: pendingObservations(observations).length,
    listening: {
      latestBounceAt: heard?.latestBounceAt ?? null,
      lastListenedAt: heard?.lastListenedAt ?? null,
    },
    checksOpen,
    checksTotal: track.finishingSteps.length,
    finished,
  });
  const change = scopeChange({ since, open, completed, parked });
  const backHref = mobile ? trackPaneHref(track.id, "tasks") : `/tracks/${track.id}`;

  return (
    <div className="@container mx-auto flex w-full max-w-4xl flex-col gap-5">
      <div>
        <BackLink fallback={backHref} label={track.name} className="-ml-2" />
      </div>

      <header className="flex flex-col gap-1.5">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Finish line
        </p>
        <h1 className="text-2xl font-semibold tracking-tight wrap-anywhere">{track.name}</h1>
        <p className="text-sm text-muted-foreground">
          {finished
            ? "This song is finished."
            : "What this song still needs, and nothing else. Decide what is required, park the rest, and take it over the line."}
        </p>
      </header>

      <FinishWorkspace
        trackId={track.id}
        trackName={track.name}
        completingSince={since}
        finished={finished}
        finishedAt={track.finished_at ?? null}
        line={line}
        scope={scope}
        change={change}
        parked={parked}
        deferredObservations={observations.filter((o) => o.status === "deferred").length}
        versions={versions
          .filter((v) => v.kind !== "reference")
          .map((v) => ({ id: v.id, label: v.label, createdAt: v.created_at }))}
        candidates={nextPinCandidates(allTracks)}
        pinnedCount={pinnedCount}
        maxPinned={MAX_PINNED_TRACKS}
      />

      {/* The finishing checklist is the page's own section (step 3 links to
          #checks): it is a server-rendered node, and the workspace above is a
          client component with no reason to carry it. */}
      <section id="checks" aria-labelledby="checks-heading" className="scroll-mt-20">
        <h2 id="checks-heading" className="mb-2 text-sm font-semibold">
          Technical checks
        </h2>
        <div className="rounded-xl border border-border bg-surface p-4">
          <TrackFinishingSteps
            trackId={track.id}
            steps={track.finishingSteps}
            variations={track.variations}
            variant={mobile ? "card" : "compact"}
          />
        </div>
      </section>

      {!finished && (
        <section
          aria-labelledby="trend-heading"
          className="rounded-xl border border-border bg-surface p-4"
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <div className="min-w-[12rem] flex-1">
              <h2 id="trend-heading" className="text-sm font-semibold">
                Hours remaining, as you have estimated it
              </h2>
              <EstimateTrendLine points={track.estimates} className="text-sm text-muted-foreground" />
            </div>
            <HoursRemainingButton
              trackId={track.id}
              trackName={track.name}
              hours={track.hoursRemaining}
              taskMinutes={sumOpenEstimates(open)}
              className="flex h-9 shrink-0 items-center rounded-md border border-border bg-surface px-3 text-sm font-medium hover:bg-surface-2 hover:opacity-100 pointer-coarse:h-11"
            >
              {track.hoursRemaining == null
                ? "Set hours remaining"
                : `Update · ${formatHoursRemaining(track.hoursRemaining)}`}
            </HoursRemainingButton>
          </div>
          {track.estimates.length > 0 && (
            <EstimateTrendChart points={track.estimates} className="mt-4" />
          )}
          <p className="mt-3 text-xs text-muted-foreground">
            This is your own estimate each time you set it — it is never worked out from logged
            hours. A figure that goes up is the song telling you something, not a failure.
          </p>
        </section>
      )}
    </div>
  );
}
