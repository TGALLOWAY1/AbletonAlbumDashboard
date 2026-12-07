import Link from "next/link";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { PaletteEditor } from "@/components/completion/palette-editor";
import { Button } from "@/components/ui/button";
import { getStudioAssetsCached } from "@/lib/data/studio-assets";
import { getTrack } from "@/lib/data/tracks";
import { MILESTONE_DONE_WHEN } from "@/lib/milestones";
import { paletteReadiness, readinessText } from "@/lib/palette";
import { focusHref } from "@/lib/session-kinds";
import { assetsForNeed, type StudioAsset } from "@/lib/studio-assets";
import { arrangementHref } from "@/lib/track-links";
import { trackPaneHref } from "@/lib/track-pane";
import { isMobileUserAgent } from "@/lib/user-agent";

export const dynamic = "force-dynamic";

/**
 * A track's sound palette: the musical elements it needs, and which of them
 * exist yet.
 *
 * One responsive route for both track surfaces, like the arrangement page —
 * a single column with nothing for a phone to arrange differently. Only the
 * way back is decided per user agent.
 *
 * The page is about *sufficiency*: the headline is how many required sounds
 * are ready, and once they all are it says so and points at arranging,
 * rather than inviting more sound design.
 */
export default async function PalettePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [track, mobile, assets] = await Promise.all([
    getTrack(id),
    isMobileUserAgent(),
    // Never throws: a shelf that cannot be read simply offers nothing.
    getStudioAssetsCached(),
  ]);
  if (!track) notFound();

  // What the studio already has for each sound that is still missing — so the
  // first move on a gap can be "use the one I made", not "make another".
  const matches: Record<string, StudioAsset[]> = {};
  for (const item of track.palette) {
    if (item.status === "ready") continue;
    const found = assetsForNeed(item, assets, { limit: 3 });
    if (found.length > 0) matches[item.id] = found;
  }

  const readiness = paletteReadiness(track.palette);
  const backHref = mobile ? trackPaneHref(track.id, "tasks") : `/tracks/${track.id}`;
  const sectionNames = Object.fromEntries(track.sections.map((s) => [s.id, s.name]));

  return (
    <div className="@container mx-auto flex w-full max-w-3xl flex-col gap-5">
      <div>
        <BackLink fallback={backHref} label={track.name} className="-ml-2" />
      </div>

      <header className="flex flex-col gap-1.5">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Sound palette
        </p>
        <h1 className="text-2xl font-semibold tracking-tight wrap-anywhere">{track.name}</h1>
        <p className="text-sm text-muted-foreground">
          {readiness.total === 0
            ? "List the sounds this song needs to see what is ready and what is still missing."
            : [
                readinessText(readiness),
                readiness.optional > 0
                  ? `${readiness.optionalReady} of ${readiness.optional} optional`
                  : null,
              ]
                .filter(Boolean)
                .join(" · ")}
        </p>
        <p className="text-xs text-muted-foreground">
          The Sound Design milestone is done when:{" "}
          {MILESTONE_DONE_WHEN.sound_design.toLowerCase()}.
        </p>
      </header>

      {readiness.total > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-surface p-3">
          <p className="min-w-0 flex-1 text-sm">
            {readiness.gaps.length > 0 ? (
              <>
                <span className="font-medium">
                  {readiness.gaps.length} required {readiness.gaps.length === 1 ? "sound" : "sounds"}{" "}
                  missing:
                </span>{" "}
                {readiness.gaps.map((g) => g.name).join(", ")}
              </>
            ) : readiness.ready ? (
              "Every required sound is ready — there is enough here to arrange the whole song."
            ) : (
              "Nothing is marked required, so nothing here is holding the arrangement up."
            )}
          </p>
          {readiness.gaps.length > 0 ? (
            <Button asChild size="sm">
              <Link href={focusHref(track.id, { kind: "sound_design" })}>
                Plan a sound design session
              </Link>
            </Button>
          ) : (
            <Button asChild size="sm" variant="outline">
              <Link href={arrangementHref(track.id)}>Go to arrangement</Link>
            </Button>
          )}
        </div>
      )}

      <PaletteEditor
        trackId={track.id}
        items={track.palette}
        sectionNames={sectionNames}
        matches={matches}
      />

      <p className="text-xs text-muted-foreground">
        Looking for something you already made?{" "}
        <Link href="/library" className="font-medium text-primary hover:underline">
          Browse the preset library
        </Link>
        .
      </p>
    </div>
  );
}
