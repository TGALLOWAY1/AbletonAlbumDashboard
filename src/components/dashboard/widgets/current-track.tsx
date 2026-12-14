import Link from "next/link";
import { ChevronLeft, ChevronRight, Disc3, Flag, Headphones, LayoutList, Play } from "lucide-react";
import { ArrangementStrip } from "@/components/completion/arrangement-strip";
import { EstimateTrendLine } from "@/components/completion/estimate-trend-line";
import { HoursRemainingButton } from "@/components/completion/hours-remaining-button";
import { MilestoneSelect } from "@/components/completion/milestone-select";
import { CopyPathButton } from "@/components/copy-path-button";
import { CoverArt } from "@/components/cover-art";
import { SelectTrackLink } from "@/components/dashboard/select-track-link";
import { WidgetBody, WidgetEmpty, WidgetHeader } from "@/components/dashboard/widget-parts";
import { LocalDate } from "@/components/local-date";
import { Button } from "@/components/ui/button";
import { isCompleting } from "@/lib/completion";
import { carouselNeighbours } from "@/lib/dashboard/selection";
import { WIDGETS, type WidgetProps } from "@/lib/dashboard/widgets";
import { getContextTrack, type ContextTrack } from "@/lib/data/dashboard";
import { getRecentHandoffs } from "@/lib/data/handoffs";
import { formatHoursRemaining } from "@/lib/estimates";
import { hasHandoffContent, type SessionHandoff } from "@/lib/handoff";
import { trackMilestone } from "@/lib/milestones";
import { focusHref } from "@/lib/session-kinds";
import { arrangementHref, finishHref, trackReviewHref } from "@/lib/track-links";
import type { TrackWithDetails } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * `WidgetEmpty` for a box that may be two rows tall. Under a header that
 * leaves about 100px, which holds a title and one more thing — so the icon
 * and the outer padding only appear from three rows up (or stacked, where
 * the box is as tall as it needs to be).
 */
const EMPTY_COMPACT =
  "min-h-0 py-1 [&>span]:hidden widget-h3:min-h-24 widget-h3:py-3 widget-h3:[&>span]:flex dash-stack:min-h-24 dash-stack:py-3 dash-stack:[&>span]:flex";

/**
 * The song you are on — the dashboard's answer to "what do I do now".
 *
 * With no track chosen in its settings it follows the dashboard's selection
 * (`?track=`), which defaults to the top of the pinned shortlist: the pin
 * order *is* the priority order, so "current" needs no flag of its own. The
 * arrows step through the five pinned songs, and every contextual widget
 * follows.
 *
 * What it prints is what can be acted on, in this order:
 *
 *   hours remaining   the user's own estimate, large — "Unestimated" when
 *                     there is none, never zero. There is no percentage.
 *   milestone         the kind of work left, as a control.
 *   next action       the top of the track's open task list.
 *   arrangement       this song's own sections and where each stands. It is
 *                     part of this card, not a widget of its own, and it
 *                     never shows a reference track's structure.
 *   hand-off          what the last session left for this one.
 *
 * The artwork fills the top band under a dark gradient; everything below it
 * is the app's usual white card. A track with no artwork gets a light band —
 * dark belongs to the cover, not to the card.
 *
 * A bigger box shows more: two rows are the title, the figure and a play
 * button; three add the next action; four add the arrangement and the two
 * actions; five give the hand-off a second line.
 */
export async function CurrentTrackWidget({
  config,
  selectedTrackId,
}: WidgetProps<"current-track">) {
  const name = WIDGETS["current-track"].name;
  const context = await getContextTrack(config.trackId, selectedTrackId);
  const { track } = context;

  if (!track) {
    return (
      <>
        <WidgetHeader title={name} />
        <WidgetBody>
          {context.configured ? (
            <WidgetEmpty
              icon={Disc3}
              className={EMPTY_COMPACT}
              title="This track is gone"
              // Short enough to fit the two-row box under its header.
              hint="Choose another in this widget's settings: Customize, then its menu."
            />
          ) : (
            <WidgetEmpty
              icon={Disc3}
              className={EMPTY_COMPACT}
              title="Nothing pinned yet"
              hint={
                // The two-row box keeps the title and the button; the
                // sentence between them is what it has no room for.
                <span className="hidden widget-h3:inline dash-stack:inline">
                  Pin up to five songs you are finishing. The one you select
                  shows here with what to do next.
                </span>
              }
              action={
                <Button asChild size="sm" variant="outline" className="dash-stack:h-9">
                  <Link href="/tracks">Pin a track</Link>
                </Button>
              }
            />
          )}
        </WidgetBody>
      </>
    );
  }

  if (track.status === "archived") {
    return (
      <>
        <WidgetHeader title={name} />
        <WidgetBody>
          <WidgetEmpty
            icon={Disc3}
            className={EMPTY_COMPACT}
            title="This track is archived"
            hint="Choose another in this widget's settings: Customize, then its menu."
          />
        </WidgetBody>
      </>
    );
  }

  const [handoff] = await getRecentHandoffs({ trackId: track.id, limit: 1 });
  return (
    <CurrentTrackCard
      track={track}
      context={context}
      handoff={handoff && hasHandoffContent(handoff) ? handoff : null}
    />
  );
}

function CurrentTrackCard({
  track,
  context,
  handoff,
}: {
  track: TrackWithDetails;
  context: ContextTrack;
  handoff: SessionHandoff | null;
}) {
  const art = Boolean(track.cover_image_url);
  const next = track.nextTask?.description ?? null;
  const position =
    context.index >= 0 ? `${context.index + 1} / ${context.pinned.length}` : null;
  // The arrows only make sense when the card is following the selection.
  const neighbours = context.configured
    ? null
    : carouselNeighbours(context.pinned, context.index);

  const carousel = neighbours && (
    <nav
      aria-label="Pinned tracks"
      className="flex shrink-0 items-center gap-0.5 text-xs tabular-nums"
    >
      <SelectTrackLink
        trackId={neighbours.previous.id}
        isFirst={context.pinned[0].id === neighbours.previous.id}
        aria-label={`Previous pinned track: ${neighbours.previous.name}`}
        title={neighbours.previous.name}
        className={CAROUSEL_ARROW}
      >
        <ChevronLeft className="h-4 w-4" aria-hidden />
      </SelectTrackLink>
      <span className="min-w-9 text-center" aria-hidden>
        {position}
      </span>
      <SelectTrackLink
        trackId={neighbours.next.id}
        isFirst={context.pinned[0].id === neighbours.next.id}
        aria-label={`Next pinned track: ${neighbours.next.name}`}
        title={neighbours.next.name}
        className={CAROUSEL_ARROW}
      >
        <ChevronRight className="h-4 w-4" aria-hidden />
      </SelectTrackLink>
    </nav>
  );

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      {/* The artwork band. `CoverArt` fills its nearest positioned ancestor,
          and this band is `relative` with the height the card leaves it. */}
      <div
        className={cn(
          "relative isolate flex min-h-0 flex-1 flex-col overflow-hidden p-4 widget-h4:@md/widget:px-5",
          art ? "bg-neutral-900 text-white" : "bg-surface text-foreground",
        )}
      >
        {art ? (
          <>
            <CoverArt
              src={track.cover_image_url!}
              sizes="(min-width: 1024px) 50vw, 100vw"
              className="-z-20"
            />
            {/* Dark enough at the text edge for white type on any cover. */}
            <div
              aria-hidden
              className="absolute inset-0 -z-10 bg-gradient-to-r from-black/85 via-black/70 to-black/45"
            />
          </>
        ) : (
          <div
            aria-hidden
            className="absolute inset-0 -z-10 bg-gradient-to-br from-primary/10 via-surface to-surface"
          />
        )}

        <div className="flex min-w-0 items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex min-h-6 items-center gap-2">
              <p
                className={cn(
                  "text-[11px] font-semibold uppercase tracking-[0.14em]",
                  art ? "text-white/70" : "text-muted-foreground",
                )}
              >
                Current track
                {/* With arrows to print it, the place in the five is theirs
                    to say; without them it is said here. */}
                {position && (
                  <span
                    className={cn(
                      "tabular-nums",
                      carousel && "widget-h4:sr-only dash-stack:sr-only",
                    )}
                  >
                    <span aria-hidden> · </span>
                    <span className="sr-only">, pinned track </span>
                    {position.replace(" / ", " of ")}
                  </span>
                )}
              </p>
              {/* Beside the eyebrow once the card is tall enough for its
                  lower section; a shorter card keeps them by its one button. */}
              {carousel && (
                <span className="hidden widget-h4:inline-flex dash-stack:inline-flex">
                  {carousel}
                </span>
              )}
            </div>
            <h2 className="mt-0.5 text-lg font-semibold leading-tight tracking-tight widget-h3:@md/widget:text-2xl dash-stack:text-xl">
              <Link
                href={`/tracks/${track.id}`}
                className={cn(
                  "line-clamp-1 rounded-sm outline-none hover:underline focus-visible:ring-2 widget-h4:line-clamp-2 dash-stack:-my-1.5 dash-stack:py-1.5",
                  art ? "focus-visible:ring-white" : "focus-visible:ring-ring",
                )}
              >
                {track.name}
              </Link>
            </h2>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <MilestoneSelect
                trackId={track.id}
                trackName={track.name}
                milestone={trackMilestone(track)}
                tone={art ? "dark" : "light"}
              />
              {isCompleting(track) && (
                <Link
                  href={finishHref(track.id)}
                  className={cn(
                    "inline-flex h-7 items-center gap-1 rounded-md border px-2 text-xs font-medium outline-none focus-visible:ring-2 pointer-coarse:h-9",
                    art
                      ? "border-white/30 bg-white/15 text-white focus-visible:ring-white"
                      : "border-primary/30 bg-primary/10 text-primary focus-visible:ring-ring",
                  )}
                >
                  <Flag aria-hidden className="size-3" />
                  Completing
                </Link>
              )}
            </div>
          </div>

          <HoursRemainingButton
            trackId={track.id}
            trackName={track.name}
            hours={track.hoursRemaining}
            taskMinutes={track.estMinutesRemaining}
            className={cn(
              "flex shrink-0 flex-col items-end text-right",
              art ? "focus-visible:ring-white" : "",
            )}
          >
            <span
              className={cn(
                "font-semibold leading-none tracking-tight tabular-nums",
                track.hoursRemaining == null
                  ? "text-sm widget-h3:@md/widget:text-base"
                  : "text-2xl widget-h3:@md/widget:text-3xl",
                art ? "text-white" : "text-primary",
              )}
            >
              {formatHoursRemaining(track.hoursRemaining)}
            </span>
            <span
              className={cn(
                "mt-1 text-[11px] font-medium",
                art ? "text-white/70" : "text-muted-foreground",
              )}
            >
              {track.hoursRemaining == null ? "Set hours remaining" : "remaining"}
            </span>
            {/* Which way the estimate has been moving, once there are two
                figures to compare. Words, not an arrow: "up" is not bad news. */}
            <EstimateTrendLine
              points={track.estimates}
              form="short"
              className={cn(
                "mt-0.5 hidden text-[11px] widget-h3:block dash-stack:block",
                art ? "text-white/70" : "text-muted-foreground",
              )}
            />
          </HoursRemainingButton>
        </div>

        {/* Not in the two-row box: a truncated half-line of a task says less
            than none. */}
        <div className="mt-2 hidden min-w-0 widget-h3:block widget-h5:mt-3 dash-stack:mt-3 dash-stack:block">
          <p
            className={cn(
              "text-[11px] font-semibold uppercase tracking-wider",
              art ? "text-white/60" : "text-muted-foreground",
            )}
          >
            Next action
          </p>
          <p className="line-clamp-1 text-sm font-medium wrap-anywhere widget-h5:line-clamp-3 dash-stack:line-clamp-3">
            {next ?? (
              <span className={art ? "text-white/70" : "text-muted-foreground"}>
                No open tasks — add one to give this song a next step.
              </span>
            )}
          </p>
        </div>

        {/* A box too short for the lower section still needs its one button
            and a way round the five. */}
        <div className="mt-auto flex items-center justify-between gap-2 pt-2 widget-h4:hidden dash-stack:hidden">
          <Link
            href={focusHref(track.id, { start: true })}
            aria-label={`Resume production on ${track.name}`}
            className="inline-flex h-8 items-center gap-1.5 rounded-full bg-primary px-3 text-xs font-medium text-primary-foreground shadow-sm outline-none transition-colors hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-white"
          >
            <Play className="h-3.5 w-3.5 fill-current" aria-hidden />
            Resume
          </Link>
          {carousel}
        </div>
      </div>

      {/* The white section: the arrangement, the hand-off, the actions. */}
      <div className="hidden shrink-0 flex-col gap-2.5 border-t border-border bg-surface px-4 py-3 widget-h4:flex dash-stack:flex">
        {track.sections.length > 0 ? (
          <ArrangementStrip trackId={track.id} sections={track.sections} />
        ) : (
          <Link
            href={arrangementHref(track.id)}
            className="flex min-h-9 items-center gap-2 rounded-md border border-dashed border-border px-3 text-xs text-muted-foreground outline-none transition-colors hover:bg-surface-2 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring dash-stack:min-h-11"
          >
            <LayoutList className="h-4 w-4 shrink-0" aria-hidden />
            <span className="min-w-0 truncate">
              No arrangement mapped yet — add this song&apos;s sections.
            </span>
          </Link>
        )}

        {handoff && (
          <p className="line-clamp-1 text-xs text-muted-foreground wrap-anywhere widget-h5:line-clamp-2 dash-stack:line-clamp-3">
            <span className="font-medium text-foreground/80">
              Last session · <LocalDate iso={handoff.startedAt} />
            </span>
            <span aria-hidden> — </span>
            {handoffSummary(handoff)}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Button asChild size="sm" className="dash-stack:h-10">
            <Link href={focusHref(track.id, { start: true })}>
              <Play className="h-3.5 w-3.5 fill-current" aria-hidden />
              Resume production
            </Link>
          </Button>
          <Button asChild size="sm" variant="outline" className="dash-stack:h-10">
            <Link href={trackReviewHref(track.id)}>
              <Headphones className="h-3.5 w-3.5" aria-hidden />
              Review track
            </Link>
          </Button>
          {/* Desktop only, like everywhere else it appears: a file path on
              this machine means nothing on a phone. */}
          {track.als_file_path && (
            <span className="hidden @lg/widget:md:inline-flex">
              <CopyPathButton path={track.als_file_path} size="sm">
                Copy project path
              </CopyPathButton>
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

const CAROUSEL_ARROW =
  "flex h-7 w-7 items-center justify-center rounded-md outline-none transition-colors hover:bg-foreground/10 focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-9 pointer-coarse:w-9";

/** What changed, else whether the goal was reached — the first thing worth a line. */
function handoffSummary(handoff: SessionHandoff): string {
  if (handoff.whatChanged) return handoff.whatChanged;
  if (handoff.goal) {
    const outcome =
      handoff.goalAchieved == null
        ? ""
        : handoff.goalAchieved
          ? " (reached)"
          : " (not reached)";
    return `Goal: ${handoff.goal}${outcome}`;
  }
  return handoff.next ? `Next: ${handoff.next}` : "";
}
