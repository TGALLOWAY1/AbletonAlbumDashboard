"use client";

import { useMemo, useState } from "react";
import { useFocusSession } from "@/components/focus-session-provider";
import { minutesToTargetMs } from "@/lib/focus-timer";
import {
  DEFAULT_PLANNER_MINUTES,
  planSession,
  suggestKind,
  type PlannerTrack,
  type SessionPlan,
} from "@/lib/session-planner";
import { SESSION_KIND_INFO, type SessionKind } from "@/lib/session-kinds";

/**
 * The planner's two choices — how long and what for — and the plan they
 * produce, plus the one way a plan becomes a running session.
 *
 * A picked kind only counts for the track it was picked on: follow the
 * dashboard to another song and the planner goes back to that song's own
 * suggestion, without an effect to reset anything (the trick the focus
 * timer's length picker uses).
 */
export function useSessionPlan({
  track,
  initialKind = null,
  initialMinutes = null,
}: {
  track: PlannerTrack | null;
  initialKind?: SessionKind | null;
  initialMinutes?: number | null;
}) {
  const ctx = useFocusSession();
  const trackKey = track?.id ?? null;
  const [minutes, setMinutes] = useState(initialMinutes ?? DEFAULT_PLANNER_MINUTES);
  const [picked, setPicked] = useState<{ over: string | null; kind: SessionKind } | null>(
    initialKind ? { over: trackKey, kind: initialKind } : null,
  );
  // The kind a link arrived with outlives a track switch (the runner carries
  // it in the URL); a kind picked by hand does not.
  const kind =
    picked && picked.over === trackKey ? picked.kind : (initialKind ?? suggestKind(track));

  const plan: SessionPlan = useMemo(
    () => planSession({ track, minutes, kind }),
    [track, minutes, kind],
  );

  /** A kind that is about one song cannot start without one. */
  const blocked = SESSION_KIND_INFO[kind].needsTrack && !track;

  const start = (extra: { sessionTypeId?: string | null } = {}) => {
    if (blocked) return false;
    const onTrack = plan.trackId != null && track != null;
    ctx.start({
      sessionTypeId: extra.sessionTypeId ?? null,
      trackId: onTrack ? track.id : null,
      // What the runner passes for a track-less session: a name to show.
      trackName: onTrack ? track.name : SESSION_KIND_INFO[kind].label,
      goal: plan.objective,
      targetMs: minutesToTargetMs(plan.minutes),
      kind,
      brief: {
        definitionOfDone: plan.definitionOfDone,
        startingAction: plan.startingAction,
        resources: plan.resources,
      },
    });
    return true;
  };

  return {
    minutes,
    setMinutes,
    kind,
    setKind: (next: SessionKind) => setPicked({ over: trackKey, kind: next }),
    plan,
    blocked,
    start,
  };
}
