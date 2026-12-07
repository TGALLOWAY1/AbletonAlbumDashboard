import { FocusRunner } from "@/components/focus-runner";
import { getAllTracks } from "@/lib/data/tracks";
import { getSessionTypes } from "@/lib/data/session-types";
import { toSessionKind } from "@/lib/session-kinds";
import { readPlannerMinutes } from "@/lib/session-planner";

export const dynamic = "force-dynamic";

export default async function NewFocusPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; kind?: string; minutes?: string }>;
}) {
  const sp = await searchParams;
  const [sessionTypes, tracks] = await Promise.all([
    getSessionTypes(),
    getAllTracks(),
  ]);

  const sessionType = sp.type
    ? (sessionTypes.find((t) => t.id === sp.type) ?? null)
    : null;

  return (
    <FocusRunner
      track={null}
      sessionType={sessionType}
      sessionTypes={sessionTypes}
      tracks={tracks}
      initialKind={toSessionKind(sp.kind)}
      initialMinutes={readPlannerMinutes(sp.minutes)}
    />
  );
}
