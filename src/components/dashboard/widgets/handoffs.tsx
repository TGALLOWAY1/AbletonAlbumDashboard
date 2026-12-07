import Link from "next/link";
import { ArrowRight, Check, CornerDownRight, StickyNote } from "lucide-react";
import { RecentSessionWhen } from "@/components/dashboard/widgets/recent-sessions-when";
import { WidgetBody, WidgetEmpty, WidgetHeader } from "@/components/dashboard/widget-parts";
import { Button } from "@/components/ui/button";
import { getContextTrack } from "@/lib/data/dashboard";
import { getRecentHandoffs } from "@/lib/data/handoffs";
import { WIDGETS, type WidgetProps } from "@/lib/dashboard/widgets";
import { hasHandoffContent, type SessionHandoff } from "@/lib/handoff";
import { progressTabHref } from "@/lib/progress-tab";
import { formatDuration } from "@/lib/utils";

/**
 * Recent Session Handoffs — what the last sessions left for the next one.
 *
 * Recent Sessions answers "when did I work and for how long". This answers
 * the question that actually costs time on sitting down: *where was I?* Each
 * entry is one session's note to the next — what changed, whether the goal
 * was reached, what it said to do next — and its row goes straight to a
 * session on that track.
 *
 * "Next" here is a snapshot of what that session said, not the live task
 * list: the task it became is at the top of the track's list (see
 * `planNextAction`) and may since have been done or reordered. The Current
 * Track card and the Tasks widget show the live answer; this is the history.
 *
 * A session that recorded nothing — no goal, no note, no next step — is left
 * out. It happened, and Recent Sessions lists it; it just handed nothing on.
 */
export async function HandoffsWidget({
  config,
  selectedTrackId,
}: WidgetProps<"handoffs">) {
  const title = WIDGETS.handoffs.name;
  const scoped = config.scope === "selected";
  const context = scoped ? await getContextTrack(null, selectedTrackId) : null;
  const track = context?.track ?? null;

  // Read a few more than are shown: sessions with nothing to hand on are
  // filtered out below.
  const all =
    scoped && !track
      ? []
      : await getRecentHandoffs({
          trackId: track?.id,
          limit: config.limit * 3,
        });
  const handoffs = all.filter(hasHandoffContent).slice(0, config.limit);

  return (
    <>
      <WidgetHeader
        title={title}
        meta={track ? track.name : undefined}
        action={
          <Link
            href={progressTabHref("history")}
            aria-label="View session history"
            className="-mr-1.5 flex h-7 items-center gap-1 rounded-md px-1.5 text-xs font-medium text-primary hover:bg-primary/10 pointer-coarse:h-9 pointer-coarse:px-2.5"
          >
            <span className="hidden @md/widget:inline">All sessions</span>
            <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        }
      />
      <WidgetBody>
        {handoffs.length === 0 ? (
          <WidgetEmpty
            icon={StickyNote}
            className="min-h-0 dash-stack:min-h-24 [&>span]:hidden widget-h4:[&>span]:flex dash-stack:[&>span]:flex"
            title={track ? `No hand-offs on ${track.name} yet` : "No hand-offs yet"}
            hint="End a session by noting what changed and what comes next, and it waits here for the next one."
            action={
              <Button asChild size="sm" variant="outline" className="dash-stack:h-9">
                <Link href={track ? `/focus/${track.id}` : "/focus/new"}>Start a session</Link>
              </Button>
            }
          />
        ) : (
          <ul className="-mt-1 flex flex-col divide-y divide-border">
            {handoffs.map((handoff) => (
              <li key={handoff.sessionId} className="py-2 first:pt-1 last:pb-0">
                <HandoffRow handoff={handoff} showTrack={!track} />
              </li>
            ))}
          </ul>
        )}
      </WidgetBody>
    </>
  );
}

function HandoffRow({
  handoff,
  showTrack,
}: {
  handoff: SessionHandoff;
  showTrack: boolean;
}) {
  const heading = showTrack
    ? (handoff.trackName ?? "Studio session")
    : (handoff.sessionTypeName ?? "Session");
  // The line that says what the session did: what changed, else its goal.
  const summary = handoff.whatChanged ?? handoff.goal;

  return (
    <div className="flex flex-col gap-0.5">
      <div className="flex items-baseline gap-2">
        {handoff.trackId && showTrack ? (
          <Link
            href={`/tracks/${handoff.trackId}`}
            className="min-w-0 truncate text-sm font-medium hover:underline"
          >
            {heading}
          </Link>
        ) : (
          <span className="min-w-0 truncate text-sm font-medium">{heading}</span>
        )}
        <span className="ml-auto shrink-0 text-xs text-muted-foreground tabular-nums">
          {formatDuration(handoff.durationSeconds)}
          {" · "}
          <RecentSessionWhen iso={handoff.startedAt} />
        </span>
      </div>

      {summary && (
        <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
          {handoff.goalAchieved === true && (
            <>
              <Check className="mt-0.5 h-3 w-3 shrink-0 text-primary" aria-hidden />
              <span className="sr-only">Goal reached:</span>
            </>
          )}
          <span className="line-clamp-2 wrap-anywhere">{summary}</span>
        </p>
      )}

      {handoff.next && (
        <p className="flex items-start gap-1.5 text-xs">
          <CornerDownRight className="mt-0.5 h-3 w-3 shrink-0 text-primary" aria-hidden />
          <span className="line-clamp-2 wrap-anywhere">
            <span className="font-medium">Next:</span> {handoff.next}
          </span>
          {handoff.trackId && (
            <Link
              href={`/focus/${handoff.trackId}`}
              className="ml-auto shrink-0 rounded-md px-1.5 font-medium text-primary hover:bg-primary/10 pointer-coarse:py-1.5"
            >
              Resume
              <span className="sr-only"> {handoff.trackName ?? "this track"}</span>
            </Link>
          )}
        </p>
      )}
    </div>
  );
}
