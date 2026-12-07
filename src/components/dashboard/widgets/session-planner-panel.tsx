"use client";

import { useId } from "react";
import { Play } from "lucide-react";
import {
  FocusTimerPanel,
  type TimerSessionType,
  type TimerTrack,
} from "@/components/dashboard/widgets/focus-timer-panel";
import { WidgetBody, WidgetHeader } from "@/components/dashboard/widget-parts";
import { useFocusSession } from "@/components/focus-session-provider";
import {
  PlanDetails,
  PlanKindSelect,
  PlanTimeChips,
} from "@/components/planner/plan-parts";
import { useSessionPlan } from "@/components/planner/use-session-plan";
import { Button } from "@/components/ui/button";
import { FOCUS_PRESET_MINUTES } from "@/lib/dashboard/widgets";
import { timerPresets } from "@/lib/focus-timer";
import type { PlannerTrack } from "@/lib/session-planner";

/**
 * The Session Planner's two faces.
 *
 * With no session running it is the planner: how long, what for, and what the
 * track's own data says that session should be. Once a session is running —
 * started here or anywhere else — the card *becomes* the timer, by rendering
 * the same `FocusTimerPanel` the Focus Timer widget uses. That is the
 * roadmap's "integrate the timer into the active session": the clock appears
 * where the session was planned, and a dashboard no longer needs a permanent
 * timer card standing idle beside it.
 */
export function SessionPlannerPanel({
  title,
  track,
  timerTracks,
  sessionTypes,
}: {
  title: string;
  track: PlannerTrack | null;
  /** For the live timer face: the tracks a running session may be on. */
  timerTracks: TimerTrack[];
  sessionTypes: TimerSessionType[];
}) {
  const ctx = useFocusSession();
  const kindId = useId();
  const { minutes, setMinutes, kind, setKind, plan, blocked, start } = useSessionPlan({ track });

  if (ctx.phase !== "idle") {
    return (
      <FocusTimerPanel
        defaultMinutes={minutes}
        presets={timerPresets(minutes, FOCUS_PRESET_MINUTES)}
        tracks={timerTracks}
        sessionTypes={sessionTypes}
        defaultTrackId={track?.id ?? null}
      />
    );
  }

  return (
    <>
      <WidgetHeader title={title} meta={track?.name} />
      <WidgetBody scroll={false} className="flex min-h-0 flex-col gap-2.5">
        <PlanTimeChips value={minutes} onChange={setMinutes} className="shrink-0" />
        <div className="flex shrink-0 items-center gap-2">
          <label htmlFor={kindId} className="shrink-0 text-xs text-muted-foreground">
            Focus
          </label>
          <PlanKindSelect id={kindId} value={kind} onChange={setKind} />
        </div>

        {/* The recommendation scrolls inside the card where the card has a
            fixed height; the Start button below never scrolls away. */}
        <div className="dash-scroll min-h-0 flex-1">
          <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            {plan.grounded ? "Recommended" : "First step"}
          </div>
          <p className="mt-0.5 wrap-anywhere text-sm font-semibold leading-snug text-foreground">
            {plan.objective}
          </p>
          <p className="mt-1 wrap-anywhere text-xs leading-snug text-muted-foreground">
            {plan.reason}
          </p>
          {/* A box with room shows the whole plan; a small one — and the
              phone's column, where every line pushes the task list down —
              keeps it one tap away. */}
          <PlanDetails plan={plan} className="mt-3 hidden widget-h5:flex @md/widget:flex" />
          <details className="mt-2 widget-h5:hidden @md/widget:hidden">
            <summary className="cursor-pointer rounded text-xs font-medium text-primary outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:py-1.5">
              How to start, and when it is done
            </summary>
            <PlanDetails plan={plan} className="mt-2" />
          </details>
        </div>

        <Button
          type="button"
          className="w-full shrink-0"
          disabled={blocked}
          onClick={() => start()}
        >
          <Play aria-hidden className="size-4" />
          Start {plan.minutes}-minute session
        </Button>
      </WidgetBody>
    </>
  );
}
