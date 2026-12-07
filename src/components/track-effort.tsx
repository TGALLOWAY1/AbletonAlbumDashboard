import { formatHoursRemaining } from "@/lib/estimates";
import { MILESTONE_LABELS, MILESTONE_SHORT_LABELS, trackMilestone } from "@/lib/milestones";
import type { TrackWithDetails } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * Where a track stands, wherever a card used to draw a percentage: its
 * milestone and the hours its owner thinks are left. An unestimated track
 * says so — it is never drawn as zero, and never as a bar.
 */
export function TrackEffort({
  track,
  layout = "stack",
  className,
}: {
  track: Pick<TrackWithDetails, "milestone" | "stages" | "hoursRemaining">;
  /** `stack`: two centred lines. `inline`: one line. `chip`: over artwork. */
  layout?: "stack" | "inline" | "chip";
  className?: string;
}) {
  const milestone = trackMilestone(track);
  const hours = formatHoursRemaining(track.hoursRemaining);
  const unestimated = track.hoursRemaining == null;

  if (layout === "chip") {
    return (
      <span
        className={cn(
          "rounded-full bg-surface/85 px-1.5 py-0.5 text-[10px] font-semibold text-foreground",
          className,
        )}
      >
        {MILESTONE_SHORT_LABELS[milestone]}
        {!unestimated && <span className="tabular-nums"> · {hours}</span>}
      </span>
    );
  }

  if (layout === "inline") {
    return (
      <span className={cn("shrink-0 text-xs text-muted-foreground", className)}>
        {MILESTONE_LABELS[milestone]}
        {" · "}
        <span className={cn("tabular-nums", !unestimated && "font-medium text-foreground")}>
          {hours}
        </span>
      </span>
    );
  }

  return (
    <div className={cn("flex shrink-0 flex-col items-center gap-0.5 text-center", className)}>
      <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
        {MILESTONE_LABELS[milestone]}
      </span>
      <span
        className={cn(
          "tabular-nums",
          unestimated
            ? "text-xs text-muted-foreground"
            : "text-lg font-semibold leading-none tracking-tight",
        )}
      >
        {hours}
      </span>
      {!unestimated && <span className="text-[10px] text-muted-foreground">remaining</span>}
    </div>
  );
}
