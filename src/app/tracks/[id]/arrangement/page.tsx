import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { ArrangementEditor } from "@/components/completion/arrangement-editor";
import { ArrangementStrip } from "@/components/completion/arrangement-strip";
import { ImportSections } from "@/components/completion/import-sections";
import { hasPlayableStructure, summarizeArrangement } from "@/lib/arrangement";
import { ReferenceBlueprint } from "@/components/completion/reference-blueprint";
import { getOpenActionsForTrack, getTrack } from "@/lib/data/tracks";
import { getReferenceSections } from "@/lib/data/reference";
import { MILESTONE_DONE_WHEN } from "@/lib/milestones";
import { trackPaneHref } from "@/lib/track-pane";
import { isMobileUserAgent } from "@/lib/user-agent";

export const dynamic = "force-dynamic";

/**
 * A track's arrangement: its own sections, in order, and where each stands.
 *
 * One responsive route for both track surfaces, like `/tracks/[id]/edit` and
 * the finishing-step notes — it is a single column with nothing for a phone
 * to arrange differently. Only the way back is decided per user agent.
 *
 * The strip at the top is the same component the dashboard's Current Track
 * card embeds, so what is edited here is exactly what shows there.
 *
 * This is also the arrangement *workspace*: each section opens onto its own
 * tasks and the sounds it is waiting on, and the reference blueprint sits
 * underneath (`#reference`) — the one place a reference track's structure is
 * shown.
 */
export default async function ArrangementPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [track, mobile] = await Promise.all([getTrack(id), isMobileUserAgent()]);
  if (!track) notFound();
  const [openTasks, reference] = await Promise.all([
    getOpenActionsForTrack(track.id),
    getReferenceSections(track.id),
  ]);
  // `section_id` is absent on a database without migration 0041.
  const sectionTasks = openTasks.flatMap((t) =>
    t.section_id ? [{ id: t.id, description: t.description, sectionId: t.section_id }] : [],
  );

  const summary = summarizeArrangement(track.sections);
  const playable = hasPlayableStructure(track.sections);
  const backHref = mobile ? trackPaneHref(track.id, "tasks") : `/tracks/${track.id}`;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <div>
        <BackLink fallback={backHref} label={track.name} className="-ml-2" />
      </div>

      <header className="flex flex-col gap-1.5">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Arrangement
        </p>
        <h1 className="text-2xl font-semibold tracking-tight wrap-anywhere">{track.name}</h1>
        <p className="text-sm text-muted-foreground">
          {summary.total === 0
            ? "Map the song's sections to see what is settled and what still needs work."
            : [
                `${summary.established} of ${summary.total} sections established`,
                summary.bars != null ? `${summary.bars} bars mapped` : null,
                playable
                  ? "playable from intro to outro"
                  : `${summary.notArranged} not arranged yet`,
              ]
                .filter(Boolean)
                .join(" · ")}
        </p>
        <p className="text-xs text-muted-foreground">
          The Arrangement milestone is done when:{" "}
          {MILESTONE_DONE_WHEN.arrangement.toLowerCase()}.
        </p>
      </header>

      {track.sections.length > 0 && (
        <ArrangementStrip trackId={track.id} sections={track.sections} showEditLink={false} />
      )}

      <ArrangementEditor
        trackId={track.id}
        sections={track.sections}
        tasks={sectionTasks}
        sounds={track.palette.filter((p) => p.sectionId != null)}
      />

      <ImportSections
        trackId={track.id}
        sections={track.sections.map((s) => ({ id: s.id, name: s.name, bars: s.bars }))}
      />

      <ReferenceBlueprint
        // Re-seeds the name field when the saved name changes under it.
        key={track.reference_name ?? ""}
        trackId={track.id}
        referenceName={track.reference_name ?? ""}
        reference={reference}
        sections={track.sections}
      />
    </div>
  );
}
