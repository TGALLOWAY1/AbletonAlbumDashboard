"use client";

import { useMemo, useState } from "react";
import { useFocusSession } from "@/components/focus-session-provider";
import { minutesToTargetMs } from "@/lib/focus-timer";
import { paletteReadiness } from "@/lib/palette";
import {
  DEFAULT_ENERGY,
  recommendSessions,
  topRecommendations,
  type Energy,
  type SessionRecommendation,
} from "@/lib/recommendations";
import {
  DEFAULT_PLANNER_MINUTES,
  planSession,
  suggestKind,
  type PlannerTrack,
  type SessionPlan,
} from "@/lib/session-planner";
import { SESSION_KIND_INFO, type SessionKind } from "@/lib/session-kinds";
import { assetsForSession, type AssetSuggestion, type StudioAsset } from "@/lib/studio-assets";
import { useIsClient } from "@/lib/use-is-client";

const NO_ASSETS: StudioAsset[] = [];

/**
 * The planner's choices — how long, how much energy, and (only if the user
 * overrides it) what for — and the plan they produce, plus the one way a
 * plan becomes a running session.
 *
 * By default the kind is not chosen at all: `recommendSessions` ranks every
 * kind this song could take and the planner shows the best. The three things
 * the roadmap asks of a recommendation map onto three controls:
 *
 *   accept    Start
 *   another   `another()` — the next in the ranking, round and round
 *   modify    the time and energy chips re-rank; `setKind` overrides outright
 *
 * A picked kind, and how far "another" has stepped, only count for the song
 * and settings they were made on: follow the dashboard to another song, or
 * change the time, and the planner goes back to its best recommendation —
 * with no effect to reset anything (the trick the focus timer's length
 * picker uses).
 */
export function useSessionPlan({
  track,
  initialKind = null,
  initialMinutes = null,
  assets = NO_ASSETS,
}: {
  track: PlannerTrack | null;
  initialKind?: SessionKind | null;
  initialMinutes?: number | null;
  /** What the studio already has, for "from your studio" beside the plan. */
  assets?: StudioAsset[];
}) {
  const ctx = useFocusSession();
  const trackKey = track?.id ?? null;
  const [minutes, setMinutes] = useState(initialMinutes ?? DEFAULT_PLANNER_MINUTES);
  const [energy, setEnergy] = useState<Energy>(DEFAULT_ENERGY);
  const [picked, setPicked] = useState<{ over: string | null; kind: SessionKind } | null>(
    initialKind ? { over: trackKey, kind: initialKind } : null,
  );
  const settingsKey = `${trackKey}|${minutes}|${energy}`;
  const [stepped, setStepped] = useState<{ over: string; index: number } | null>(null);

  // "Heard today" and "not worked on for a week" are about the reader's
  // clock, so they wait for the browser — see `useIsClient`. Until then the
  // ranking is made from everything that does not need the time.
  const isClient = useIsClient();
  const ranked = useMemo(
    () =>
      track
        ? recommendSessions({ track, minutes, energy, now: isClient ? new Date() : null })
        : [],
    [track, minutes, energy, isClient],
  );
  const alternatives = useMemo(() => topRecommendations(ranked), [ranked]);

  // The kind a link arrived with outlives a track switch (the runner carries
  // it in the URL); a kind picked by hand does not.
  const pickedKind: SessionKind | null =
    picked && picked.over === trackKey ? picked.kind : (initialKind ?? null);
  const index = stepped && stepped.over === settingsKey ? stepped.index : 0;
  const offered = alternatives.length > 0 ? alternatives[index % alternatives.length] : null;

  const kind: SessionKind = pickedKind ?? offered?.kind ?? suggestKind(track);
  /** The ranking's view of the kind in play — its reasons, also for a pick. */
  const recommendation: SessionRecommendation | null =
    pickedKind == null ? offered : (ranked.find((r) => r.kind === pickedKind) ?? null);

  const plan: SessionPlan = useMemo(
    () => recommendation?.plan ?? planSession({ track, minutes, kind }),
    [recommendation, track, minutes, kind],
  );

  const suggestions: AssetSuggestion[] = useMemo(
    () =>
      assetsForSession({
        kind,
        gaps: track ? paletteReadiness(track.palette).gaps : [],
        assets,
      }),
    [kind, track, assets],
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
        resources: [
          ...plan.resources,
          ...suggestions.map((s) => ({ label: s.asset.name, href: s.asset.href })),
        ].slice(0, 8),
        // The plan as drawn, so the runner shows the same parts once the
        // session is running that this card showed before it.
        objective: plan.objective,
        ...(plan.tasks.length > 0 ? { items: plan.tasks.map((t) => t.description) } : {}),
      },
    });
    return true;
  };

  return {
    minutes,
    setMinutes,
    energy,
    setEnergy,
    kind,
    setKind: (next: SessionKind) => setPicked({ over: trackKey, kind: next }),
    plan,
    /** Why this kind, when the ranking has a view. Null without a track. */
    recommendation,
    /** The ranking's best few, for a surface with room to list them. */
    alternatives,
    /** True while the kind is the planner's own choice, not an override. */
    recommended: pickedKind == null && offered != null,
    /** Step to the next recommendation, dropping any override. */
    another: () => {
      setPicked(null);
      setStepped({ over: settingsKey, index: pickedKind == null ? index + 1 : 0 });
    },
    hasAnother: alternatives.length > 1 || (pickedKind != null && alternatives.length > 0),
    /** Take one of `alternatives` by position. */
    choose: (position: number) => {
      setPicked(null);
      setStepped({ over: settingsKey, index: position });
    },
    suggestions,
    blocked,
    start,
  };
}
