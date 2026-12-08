import { SessionPlannerPanel } from "@/components/dashboard/widgets/session-planner-panel";
import type {
  TimerSessionType,
  TimerTrack,
} from "@/components/dashboard/widgets/focus-timer-panel";
import { WIDGETS, type WidgetProps } from "@/lib/dashboard/widgets";
import { getContextTrack, getSessionTypesCached } from "@/lib/data/dashboard";
import { getPlannerTrack } from "@/lib/data/planner";
import { getStudioAssetsCached } from "@/lib/data/studio-assets";

/**
 * The Session Planner widget: turn "I have half an hour" into a session with
 * an objective, for the track the dashboard is pointed at.
 *
 * This file gathers what the plan is made from — the track's open tasks,
 * palette, sections, finishing checklist, listening state and estimate log —
 * and hands it to the client panel, which owns the choices (time, energy)
 * and ranks the possible sessions with the pure `recommendSessions`. Nothing is stored: a plan is a reading of the track
 * as it stands, so ticking a task or filling a palette gap changes the
 * recommendation on the next render.
 *
 * A failed read throws, for the widget's error boundary to report.
 */
export async function SessionPlannerWidget({
  config,
  selectedTrackId,
}: WidgetProps<"session-planner">) {
  const [{ track, pinned }, sessionTypes] = await Promise.all([
    getContextTrack(config.trackId, selectedTrackId),
    getSessionTypesCached(),
  ]);
  // The studio's shelves are read once per request and never throw: a
  // suggestion that cannot be loaded is simply not made.
  const [plannerTrack, assets] = await Promise.all([
    track ? getPlannerTrack(track) : null,
    getStudioAssetsCached(),
  ]);

  // The live timer face looks a running session's track up in this list for
  // its cover and name. The shortlist plus the planned track covers every
  // session this widget can start; one started elsewhere on another track
  // still shows, by the name the session itself carries.
  const seen = new Set<string>();
  const timerTracks: TimerTrack[] = [...(track ? [track] : []), ...pinned]
    .filter((t) => (seen.has(t.id) ? false : (seen.add(t.id), true)))
    .map((t) => ({
      id: t.id,
      name: t.name,
      coverImageUrl: t.cover_image_url ?? null,
      nextTask: t.nextTask?.description ?? null,
    }));

  const types: TimerSessionType[] = sessionTypes.map((t) => ({
    id: t.id,
    name: t.name,
    requires_track: t.requires_track,
  }));

  return (
    <SessionPlannerPanel
      title={WIDGETS["session-planner"].name}
      track={plannerTrack}
      assets={assets}
      timerTracks={timerTracks}
      sessionTypes={types}
    />
  );
}
