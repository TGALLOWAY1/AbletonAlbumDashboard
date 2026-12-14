"use client";

import { useOptimistic, useTransition } from "react";
import Link from "next/link";
import { Flag, Headphones, LayoutList, Palette } from "lucide-react";
import { setTrackMilestone } from "@/app/actions/completion";
import { arrangementHref, finishHref, listenHref, paletteHref } from "@/lib/track-links";
import { paletteReadiness, type PaletteItem } from "@/lib/palette";
import { HoursRemainingButton } from "@/components/completion/hours-remaining-button";
import { useToast } from "@/components/toast";
import { summarizeArrangement, type TrackSection } from "@/lib/arrangement";
import { formatHoursNumber } from "@/lib/estimates";
import {
  MILESTONE_DONE_WHEN,
  MILESTONE_KEYS,
  MILESTONE_LABELS,
  MILESTONE_SHORT_LABELS,
  type MilestoneKey,
} from "@/lib/milestones";
import { cn } from "@/lib/utils";

/**
 * Where a track stands, as one band in the header: the six milestones with
 * the current one marked, the hours the user thinks are left, and the ways
 * into its arrangement, its sound palette, its Listen & Identify page and
 * its finish line.
 *
 * It replaces the five percentage bars. Those asked "how far through each
 * stage are you", which nobody can answer honestly; this asks only "what kind
 * of work does the song need now" and "roughly how much of it". The six are a
 * radio group, not a progress bar — any one can be chosen from any other, and
 * the ones before the current are not drawn as "done", because moving back to
 * sound design from mixing is a normal thing to do.
 */
export function TrackMilestoneStrip({
  trackId,
  trackName,
  milestone,
  hoursRemaining,
  taskMinutes,
  sections,
  palette = [],
  completing = false,
  variant = "desktop",
  children,
}: {
  trackId: string;
  trackName: string;
  milestone: MilestoneKey;
  hoursRemaining: number | null;
  taskMinutes: number;
  sections: TrackSection[];
  /** The track's sound palette (migration 0041); empty when not started. */
  palette?: PaletteItem[];
  /** Whether the song is in completion mode (migration 0043). */
  completing?: boolean;
  variant?: "desktop" | "mobile";
  /** Extra status chips, drawn after the links. */
  children?: React.ReactNode;
}) {
  const mobile = variant === "mobile";
  const [optimistic, setOptimistic] = useOptimistic(milestone);
  const [, startTransition] = useTransition();
  const { toast } = useToast();
  const summary = summarizeArrangement(sections);
  const readiness = paletteReadiness(palette);

  const choose = (next: MilestoneKey) => {
    if (next === optimistic) return;
    startTransition(async () => {
      setOptimistic(next);
      const { error } = await setTrackMilestone(trackId, next);
      if (error) toast(error);
    });
  };

  const move = (from: MilestoneKey, delta: number) => {
    const i = MILESTONE_KEYS.indexOf(from) + delta;
    const next = MILESTONE_KEYS[(i + MILESTONE_KEYS.length) % MILESTONE_KEYS.length];
    choose(next);
    document.getElementById(`milestone-${trackId}-${next}`)?.focus();
  };

  return (
    <div className={cn("flex", mobile ? "flex-col gap-2.5" : "items-center gap-4")}>
      <div className="min-w-0 flex-1">
        <div
          role="radiogroup"
          aria-label={`Milestone for ${trackName}`}
          className="grid grid-cols-6 gap-1 md:gap-1.5"
        >
          {MILESTONE_KEYS.map((key) => {
            const current = key === optimistic;
            return (
              <button
                key={key}
                id={`milestone-${trackId}-${key}`}
                type="button"
                role="radio"
                aria-checked={current}
                // Roving tabindex: one stop for the group, arrows inside it.
                tabIndex={current ? 0 : -1}
                title={`${MILESTONE_LABELS[key]} — ${MILESTONE_DONE_WHEN[key]}`}
                onClick={() => choose(key)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowRight" || e.key === "ArrowDown") {
                    e.preventDefault();
                    move(key, 1);
                  } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
                    e.preventDefault();
                    move(key, -1);
                  }
                }}
                className={cn(
                  "min-w-0 truncate rounded-md border px-1 text-center text-[11px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                  mobile ? "h-9" : "h-7 md:text-xs",
                  current
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-surface-2/60 text-muted-foreground hover:bg-surface-2 hover:text-foreground",
                )}
              >
                <span className="md:hidden">{MILESTONE_SHORT_LABELS[key]}</span>
                <span className="hidden md:inline">{MILESTONE_LABELS[key]}</span>
              </button>
            );
          })}
        </div>
        <p className="mt-1 truncate text-[11px] text-muted-foreground">
          <span className="font-medium text-foreground">{MILESTONE_LABELS[optimistic]}</span> is done
          when: {MILESTONE_DONE_WHEN[optimistic].toLowerCase()}.
        </p>
      </div>

      {/* Five controls do not fit a phone's row, and wrapped they were three
          rows of buttons above the tabs. On a phone they are one row that
          scrolls sideways, bled to the screen's edges so the cut-off chip
          says there is more; the scroll is contained here, so the page is
          still no wider than the screen. Each keeps its text on one line. */}
      <div
        className={cn(
          "gap-2 [&>*]:whitespace-nowrap",
          mobile
            ? "-mx-4 flex overflow-x-auto px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&>*]:shrink-0"
            : "flex shrink-0 items-center",
        )}
      >
        <HoursRemainingButton
          trackId={trackId}
          trackName={trackName}
          hours={hoursRemaining}
          taskMinutes={taskMinutes}
          className={cn(
            "flex items-center border border-border bg-surface px-2.5 text-left hover:bg-surface-2 hover:opacity-100",
            mobile ? "h-10" : "h-9",
          )}
        >
          {hoursRemaining == null ? (
            <span className="text-xs font-medium">Set hours remaining</span>
          ) : (
            <span className="flex items-baseline gap-1.5">
              <span className="text-base font-semibold leading-none tabular-nums">
                ~{formatHoursNumber(hoursRemaining)} h
              </span>
              <span className="text-[11px] text-muted-foreground">remaining</span>
            </span>
          )}
        </HoursRemainingButton>

        <Link
          href={arrangementHref(trackId)}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-2.5 text-xs font-medium hover:bg-surface-2",
            mobile ? "h-10" : "h-9",
          )}
        >
          {!mobile && <LayoutList className="h-3.5 w-3.5" aria-hidden />}
          Arrangement
          <span className="text-muted-foreground tabular-nums">
            {summary.total === 0 ? "· not mapped" : `· ${summary.established}/${summary.total}`}
          </span>
          {summary.total > 0 && <span className="sr-only">sections established</span>}
        </Link>

        <Link
          href={paletteHref(trackId)}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-2.5 text-xs font-medium hover:bg-surface-2",
            mobile ? "h-10" : "h-9",
          )}
        >
          {!mobile && <Palette className="h-3.5 w-3.5" aria-hidden />}
          Palette
          <span className="text-muted-foreground tabular-nums">
            {readiness.total === 0
              ? "· not started"
              : readiness.required === 0
                ? `· ${readiness.total}`
                : `· ${readiness.requiredReady}/${readiness.required}`}
          </span>
          {readiness.required > 0 && <span className="sr-only">required sounds ready</span>}
        </Link>

        <Link
          href={listenHref(trackId)}
          aria-label={`Listen & Identify for ${trackName}`}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-2.5 text-xs font-medium hover:bg-surface-2",
            mobile ? "h-10" : "h-9",
          )}
        >
          {!mobile && <Headphones className="h-3.5 w-3.5" aria-hidden />}
          Listen
        </Link>

        {/* The way to the finish line. Tinted once the song is in completion
            mode, so the mode is visible from the track itself — and says so
            in words, not by colour alone. */}
        <Link
          href={finishHref(trackId)}
          aria-label={`Finish line for ${trackName}${completing ? " — in completion mode" : ""}`}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium",
            mobile ? "h-10" : "h-9",
            completing
              ? "border-primary/30 bg-primary/10 text-primary hover:bg-primary/15"
              : "border-border bg-surface hover:bg-surface-2",
          )}
        >
          {!mobile && <Flag className="h-3.5 w-3.5" aria-hidden />}
          {completing ? "Completing" : "Finish"}
        </Link>
        {children && <span className="flex items-center">{children}</span>}
      </div>
    </div>
  );
}
