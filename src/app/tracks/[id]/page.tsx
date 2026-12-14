import { notFound, redirect } from "next/navigation";
import { isMobileUserAgent } from "@/lib/user-agent";
import {
  getCompletedActionsForTrack,
  getOpenActionsForTrack,
  getTrack,
} from "@/lib/data/tracks";
import { getVersionsForTrack } from "@/lib/data/versions";
import { getSessionTypes } from "@/lib/data/session-types";
import { getSessionsForTrack } from "@/lib/data/sessions";
import { getOpenExperimentWithCandidates } from "@/lib/data/suno";
import { TrackHeaderBar } from "@/components/track/track-header-bar";
import { TrackLogPane } from "@/components/track/track-log-pane";
import { TrackTodoList } from "@/components/mobile/track-todo-list";
import { TrackFinishingSteps } from "@/components/track-finishing-steps";
import { NotesEditor } from "@/components/notes-editor";
import { TrackSunoSection } from "@/components/suno/track-suno-section";
import { trackSunoStatus } from "@/lib/types";
import { paneForLegacyTab, trackPaneHref } from "@/lib/track-pane";

export const dynamic = "force-dynamic";

/**
 * The track workspace: three surfaces side by side in one viewport.
 *
 * Tasks, Notes and the track log are peers you work across, so none of them
 * hides behind a tab and none of them scrolls the others away — the page
 * itself does not scroll, each pane does. Identity and the production stages
 * ride in the header bar because they are status, not work.
 */
export default async function TrackDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const [{ id }, { tab }] = await Promise.all([params, searchParams]);
  if (await isMobileUserAgent()) {
    // Track cards deep-link here with `?tab=…#…`. The tabs are gone, but the
    // links still carry the old value, so translate it into the pane the
    // mobile workspace should open on — the fragment rides along on its own
    // and scrolls to the matching section id below.
    redirect(trackPaneHref(id, paneForLegacyTab(tab)));
  }
  const [
    track,
    versions,
    completedTodos,
    openTodos,
    sessionTypes,
    sessions,
    sunoExperiment,
  ] = await Promise.all([
    getTrack(id),
    getVersionsForTrack(id),
    getCompletedActionsForTrack(id),
    getOpenActionsForTrack(id),
    getSessionTypes(),
    getSessionsForTrack(id),
    getOpenExperimentWithCandidates(id),
  ]);
  if (!track) notFound();

  const sunoMeta = {
    trackId: track.id,
    trackName: track.name,
    // Genre is an album-level fact (migration 0021).
    genre: track.album?.genre?.trim() || null,
    bpm: track.bpm,
    songKey: track.song_key,
  };

  return (
    // Cancelling `main`'s desktop gutters (APP_CHROME.mainPadding — md:px-8,
    // md:py-7) lets the workspace run to the viewport edges, and a fixed
    // `h-screen` is what makes the three panes scroll independently instead of
    // the page scrolling as one. Desktop has no fixed top chrome, so once the
    // vertical padding is cancelled the column starts at the viewport top.
    <div className="-mx-8 -my-7 flex h-screen min-h-[36rem] flex-col">
      <TrackHeaderBar
        track={track}
        sessionTypes={sessionTypes}
      />

      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] xl:grid-cols-[24.5rem_minmax(0,1fr)_23.5rem]">
        {/* Tasks — plus the workflow steps: the seven things this studio
            does to every song on its way through. They are not the finish
            line's checks; those are the export checklist on /finish. */}
        <section
          id="tasks"
          className="flex min-h-0 flex-col gap-5 overflow-y-auto border-b border-border bg-surface p-5 lg:border-b-0 lg:border-r"
        >
          <TrackTodoList
            trackId={track.id}
            initial={openTodos}
            variant="desktop"
          />
          <div className="flex flex-col gap-2 border-t border-border pt-4">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Workflow steps
            </h3>
            <TrackFinishingSteps
              trackId={track.id}
              steps={track.finishingSteps}
              variations={track.variations}
              variant="compact"
            />
          </div>
        </section>

        {/* Notes */}
        <section
          id="notes"
          className="flex min-h-0 flex-col overflow-y-auto border-b border-border bg-surface p-5 lg:border-b-0 xl:border-r"
        >
          <NotesEditor trackId={track.id} initial={track.notes} />
        </section>

        {/* Sound & log — spans both columns at lg, its own rail at xl */}
        <section
          id="history"
          className="flex min-h-0 flex-col bg-background lg:col-span-2 xl:col-span-1"
        >
          <div className="max-h-[60%] shrink-0 overflow-y-auto border-b border-border">
            <TrackSunoSection
              meta={sunoMeta}
              status={trackSunoStatus(track)}
              experiment={sunoExperiment}
              versions={versions}
            />
          </div>
          <TrackLogPane
            trackId={track.id}
            versions={versions}
            sessions={sessions}
            completedTasks={completedTodos}
            sessionTypes={sessionTypes}
            suno={{ meta: sunoMeta, open: sunoExperiment !== null }}
          />
        </section>
      </div>
    </div>
  );
}
