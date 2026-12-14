import Link from "next/link";
import { Disc3, Pencil, Pin, Play } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { BackLink } from "@/components/back-link";
import { CoverArt } from "@/components/cover-art";
import { CopyPathButton } from "@/components/copy-path-button";
import { SunoStatusToggle } from "@/components/suno-status-toggle";
import { ManualSessionEntry } from "@/components/manual-session-dialog";
import { PinTrackButton } from "@/components/track/pin-track-button";
import { TrackHeaderMenu } from "@/components/track/track-header-menu";
import { TrackMilestoneStrip } from "@/components/track/track-milestone-strip";
import { isCompleting } from "@/lib/completion";
import { trackMilestone } from "@/lib/milestones";
import {
  isPinnableStatus,
  isTrackPinned,
  showsSunoMarker,
  trackSunoStatus,
  type TrackWithDetails,
} from "@/lib/types";
import type { SessionTypeRow } from "@/lib/types";

/**
 * Everything about a track that is chrome rather than work: who it is, where
 * it stands, and the one button you came to press.
 *
 * Both track surfaces mount this, so identity costs a fixed strip of header
 * instead of a tall masthead plus a separate stages section. `variant` only
 * changes sizing and how much metadata survives the width — never behavior.
 *
 * On a phone every row here is a row the tabs and the work start lower, so
 * the mobile variant is three: identity with Start, the milestones, and one
 * scrolling row of status chips. Pin, "Log past session" and the edit link
 * are the same actions the desktop bar draws as buttons, behind the ⋯ menu
 * (`TrackHeaderMenu`). The album is named once, as the link to it; moving a
 * track to another album is in the editor, where it always also was.
 */
export function TrackHeaderBar({
  track,
  sessionTypes,
  variant = "desktop",
}: {
  track: TrackWithDetails;
  sessionTypes: SessionTypeRow[];
  variant?: "desktop" | "mobile";
}) {
  const mobile = variant === "mobile";
  const genre = track.album?.genre?.trim() || null;
  const sunoStatus = trackSunoStatus(track);
  const pinned = isTrackPinned(track);
  // Completed and archived tracks cannot be pinned (`setTrackPinned` rejects
  // them), so the control is not offered rather than shown and refused.
  const canPin = isPinnableStatus(track.status);
  const meta = [
    track.song_key ? track.song_key : null,
    track.bpm ? `${track.bpm} BPM` : null,
  ].filter(Boolean) as string[];

  // The marker is only drawn once it says something — see `showsSunoMarker`.
  const sunoChip = showsSunoMarker(track) ? (
    <SunoStatusToggle trackId={track.id} status={sunoStatus} />
  ) : null;

  return (
    <div
      className={
        mobile
          ? "flex flex-col gap-2.5 border-b border-border bg-surface px-4 py-2.5"
          : "flex flex-col gap-3 border-b border-border bg-surface px-5 py-3"
      }
    >
      <div className={mobile ? "flex items-center gap-2" : "flex items-center gap-4"}>
        <BackLink
          fallback={mobile ? "/" : "/tracks"}
          label="Back"
          variant="icon"
          className="-ml-2 shrink-0"
        />

        {track.cover_image_url ? (
          <div
            className={
              mobile
                ? "relative h-10 w-10 shrink-0 overflow-hidden rounded-md"
                : "relative h-11 w-11 shrink-0 overflow-hidden rounded-md"
            }
          >
            <CoverArt src={track.cover_image_url} sizes="44px" />
          </div>
        ) : (
          // The initials tile is a stand-in for artwork; on a phone its 44px
          // go to the title instead.
          !mobile && (
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-surface-2 text-xs font-bold text-foreground/30">
              {track.name.slice(0, 2).toUpperCase()}
            </div>
          )
        )}

        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="flex min-w-0 items-center gap-2">
            <h1
              className={
                mobile
                  ? "line-clamp-2 min-w-0 text-base font-semibold leading-tight tracking-tight wrap-anywhere"
                  : "truncate text-[17px] font-semibold leading-tight tracking-tight"
              }
            >
              {track.name}
            </h1>
            {mobile && pinned && (
              <span className="shrink-0 text-primary" title="Pinned to the dashboard">
                <Pin className="h-3.5 w-3.5 fill-current" aria-hidden />
                <span className="sr-only">Pinned to the dashboard</span>
              </span>
            )}
            {genre && !mobile && (
              <Badge variant="primary" title="Album genre">
                {genre}
              </Badge>
            )}
            {!mobile && sunoChip}
          </div>

          <div
            className={
              mobile
                ? "flex min-w-0 items-center gap-x-2 overflow-hidden text-xs text-muted-foreground"
                : "flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground"
            }
          >
            {meta.length > 0 && (
              <span className="shrink-0 font-medium tabular-nums">
                {meta.join(" · ")}
              </span>
            )}
            {track.album && (
              <>
                {meta.length > 0 && <span aria-hidden>·</span>}
                <Link
                  href={`/albums/${track.album.id}`}
                  className="inline-flex min-w-0 items-center gap-1 hover:text-foreground"
                >
                  <Disc3 className="h-3 w-3 shrink-0" />
                  <span className="truncate">
                    {track.album.title?.trim() || "Untitled album"}
                  </span>
                </Link>
              </>
            )}
            {!mobile && track.tags.length > 0 && (
              <>
                <span aria-hidden>·</span>
                <span className="truncate">{track.tags.join(", ")}</span>
              </>
            )}
            {!mobile && track.als_file_path && (
              <>
                <span aria-hidden>·</span>
                <span className="truncate font-mono text-[11px]">
                  {track.als_file_path}
                </span>
                <CopyPathButton path={track.als_file_path} size="sm" />
              </>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {!mobile && (
            <>
              {canPin && (
                <PinTrackButton
                  trackId={track.id}
                  trackName={track.name}
                  pinned={pinned}
                />
              )}
              <ManualSessionEntry
                trackId={track.id}
                tracks={[]}
                sessionTypes={sessionTypes}
                variant="desktop"
              />
            </>
          )}
          <Button
            asChild
            size={mobile ? "icon" : "md"}
            className={mobile ? "h-11 w-11" : undefined}
          >
            <Link href={`/focus/${track.id}`} aria-label="Start focus session">
              <Play className="h-4 w-4" />
              {!mobile && "Start focus session"}
            </Link>
          </Button>
          {mobile ? (
            <TrackHeaderMenu
              trackId={track.id}
              trackName={track.name}
              pinned={pinned}
              canPin={canPin}
              sessionTypes={sessionTypes}
            />
          ) : (
            <Button asChild variant="outline" size="icon">
              <Link
                href={`/tracks/${track.id}/edit`}
                aria-label="Edit track details and album"
                title="Edit track details and album"
              >
                <Pencil className="h-4 w-4" />
              </Link>
            </Button>
          )}
        </div>
      </div>

      <TrackMilestoneStrip
        trackId={track.id}
        trackName={track.name}
        milestone={trackMilestone(track)}
        hoursRemaining={track.hoursRemaining}
        taskMinutes={track.estMinutesRemaining}
        sections={track.sections}
        palette={track.palette}
        completing={isCompleting(track)}
        variant={variant}
      >
        {/* On a phone the marker rides at the end of the status chips: beside
            the title it took the album's name off the line. */}
        {mobile && sunoChip}
      </TrackMilestoneStrip>
    </div>
  );
}
