"use client";

import { useId } from "react";
import { Play, RefreshCw } from "lucide-react";
import {
  FocusTimerPanel,
  type TimerSessionType,
  type TimerTrack,
} from "@/components/dashboard/widgets/focus-timer-panel";
import { WidgetBody, WidgetHeader } from "@/components/dashboard/widget-parts";
import { useFocusSession } from "@/components/focus-session-provider";
import {
  PlanAlternatives,
  PlanAssets,
  PlanDetails,
  PlanEnergyChips,
  PlanKindSelect,
  PlanTimeChips,
  PlanWhy,
} from "@/components/planner/plan-parts";
import { useSessionPlan } from "@/components/planner/use-session-plan";
import { Button } from "@/components/ui/button";
import { FOCUS_PRESET_MINUTES } from "@/lib/dashboard/widgets";
import { timerPresets } from "@/lib/focus-timer";
import { SESSION_KIND_INFO } from "@/lib/session-kinds";
import type { PlannerTrack } from "@/lib/session-planner";
import type { StudioAsset } from "@/lib/studio-assets";

/**
 * The Session Planner's two faces.
 *
 * With no session running it is the planner: how long there is, how much
 * energy, and the session the track's own data says is worth the most right
 * now — with its reasons, a way to ask for another, and a way to override it. Once a session is running —
 * started here or anywhere else — the card *becomes* the timer, by rendering
 * the same `FocusTimerPanel` the Focus Timer widget uses. That is the
 * roadmap's "integrate the timer into the active session": the clock appears
 * where the session was planned, and a dashboard no longer needs a permanent
 * timer card standing idle beside it.
 */
export function SessionPlannerPanel({
  title,
  track,
  assets,
  timerTracks,
  sessionTypes,
}: {
  title: string;
  track: PlannerTrack | null;
  /** What the studio already has, matched to the plan on the client. */
  assets: StudioAsset[];
  /** For the live timer face: the tracks a running session may be on. */
  timerTracks: TimerTrack[];
  sessionTypes: TimerSessionType[];
}) {
  const ctx = useFocusSession();
  const kindId = useId();
  const {
    minutes,
    setMinutes,
    energy,
    setEnergy,
    kind,
    setKind,
    plan,
    recommendation,
    alternatives,
    recommended,
    another,
    hasAnother,
    choose,
    suggestions,
    blocked,
    start,
  } = useSessionPlan({ track, assets });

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

  const heading = !plan.grounded ? "First step" : recommended ? "Top pick" : "Your pick";
  const details = (
    <>
      {recommendation && <PlanWhy recommendation={recommendation} />}
      <PlanAlternatives alternatives={alternatives} currentKind={kind} onChoose={choose} />
      {/* Overriding the planner outright: any kind, recommended or not. */}
      <div className="flex items-center gap-2">
        <label htmlFor={kindId} className="shrink-0 text-xs text-muted-foreground">
          Change focus
        </label>
        <PlanKindSelect id={kindId} value={kind} onChange={setKind} />
      </div>
      <PlanDetails plan={plan} />
      <PlanAssets suggestions={suggestions} />
    </>
  );

  return (
    <>
      <WidgetHeader title={title} meta={track?.name} />
      <WidgetBody scroll={false} className="flex min-h-0 flex-col gap-2">
        <PlanTimeChips value={minutes} onChange={setMinutes} className="shrink-0" />
        {track && <PlanEnergyChips value={energy} onChange={setEnergy} className="shrink-0" />}

        {/* The recommendation scrolls inside the card where the card has a
            fixed height; the Start button below never scrolls away. */}
        <div className="dash-scroll min-h-0 flex-1">
          {/* What the planner chose, and the way to ask for something else. */}
          <div className="flex min-h-6 items-center justify-between gap-2">
            <div className="min-w-0 truncate text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              {/* Kind first: in a narrow card it is the half worth keeping. */}
              <span className="text-foreground">{SESSION_KIND_INFO[kind].label}</span> · {heading}
            </div>
            {hasAnother && (
              <button
                type="button"
                onClick={another}
                className="inline-flex h-6 shrink-0 items-center gap-1 rounded px-1 text-xs font-medium text-primary outline-none transition-colors hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-9 pointer-coarse:px-2"
              >
                <RefreshCw aria-hidden className="size-3" />
                Another
              </button>
            )}
          </div>
          <p className="mt-0.5 wrap-anywhere text-sm font-semibold leading-snug text-foreground">
            {plan.objective}
          </p>
          <p className="mt-1 wrap-anywhere text-xs leading-snug text-muted-foreground">
            {recommendation?.why[0] ?? plan.reason}
          </p>
          {/* A box with room shows the reasons and the whole plan; a small
              one — and the phone's column, where every line pushes the task
              list down — keeps them one tap away. */}
          <div className="mt-3 hidden flex-col gap-3 widget-h5:flex @md/widget:flex">{details}</div>
          <details className="mt-1.5 widget-h5:hidden @md/widget:hidden">
            <summary className="cursor-pointer rounded text-xs font-medium text-primary outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:py-1.5">
              Why this, and how to start
            </summary>
            <div className="mt-2 flex flex-col gap-3">{details}</div>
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
