import { QuickActionsTiles } from "@/components/dashboard/widgets/quick-actions-tiles";
import { WidgetBody, WidgetHeader } from "@/components/dashboard/widget-parts";
import {
  QUICK_ACTION_KEYS,
  WIDGETS,
  type WidgetProps,
} from "@/lib/dashboard/widgets";
import {
  getContextTrack,
  getSessionTypesCached,
  listTrackOptionsCached,
} from "@/lib/data/dashboard";

/**
 * Quick Actions — one tap into the right kind of work on the selected song.
 *
 * The widget's setting is its *favorites*: up to six shortcuts drawn as
 * tiles. Every other shortcut is still there under "More", so choosing
 * favorites never puts anything out of reach. Order is the registry's, so a
 * tile never moves because of the order its box was ticked in.
 *
 * The production actions carry context instead of opening a blank form
 * (`src/lib/quick-actions.ts`): "Arrangement" opens the focus runner on the
 * selected track with an arrangement session already planned, "Map
 * Reference" opens that track's reference blueprint. The track is the one
 * the dashboard is pointed at, so the tiles follow the Current Track card.
 *
 * The card has a title only where it has the height for one. Two rows tall,
 * or stacked on a phone — where every line above the shortlist counts — the
 * title is kept for screen readers and the tiles take the whole box: the
 * labels already say what they are.
 */
export async function QuickActionsWidget({
  config,
  selectedTrackId,
}: WidgetProps<"quick-actions">) {
  const favorites = QUICK_ACTION_KEYS.filter((key) => config.actions.includes(key));
  const more = QUICK_ACTION_KEYS.filter((key) => !config.actions.includes(key));

  // "Log session" is always reachable (as a tile or under More), and its
  // dialog picks from the tracks and the session types. Both reads are shared
  // with the other widgets on the page.
  const [{ track }, tracks, sessionTypes] = await Promise.all([
    getContextTrack(null, selectedTrackId),
    listTrackOptionsCached(),
    getSessionTypesCached(),
  ]);

  return (
    <>
      <div className="sr-only shrink-0 widget-h3:not-sr-only">
        <WidgetHeader
          title={WIDGETS["quick-actions"].name}
          meta={track?.name}
        />
      </div>
      <WidgetBody
        scroll={false}
        className="pt-4 widget-h3:pt-0 dash-stack:p-2.5"
      >
        <QuickActionsTiles
          favorites={favorites}
          more={more}
          trackId={track?.id ?? null}
          trackName={track?.name ?? null}
          tracks={tracks.map((t) => ({
            id: t.id,
            name: t.name,
            status: t.status,
            cover_image_url: t.coverImageUrl,
          }))}
          sessionTypes={sessionTypes}
        />
      </WidgetBody>
    </>
  );
}
