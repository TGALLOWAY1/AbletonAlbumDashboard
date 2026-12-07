import Link from "next/link";
import { ArrowRight, Headphones } from "lucide-react";
import { ListeningList } from "@/components/dashboard/widgets/listening-list";
import { WidgetBody, WidgetEmpty, WidgetHeader } from "@/components/dashboard/widget-parts";
import { getContextTrack } from "@/lib/data/dashboard";
import { getListeningForTracksCached } from "@/lib/data/listening";
import { WIDGETS, type WidgetProps } from "@/lib/dashboard/widgets";
import { listenHref } from "@/lib/track-links";

/**
 * Listen & Identify, as the dashboard carries it: a summary and a way in.
 *
 * The review itself — the player, the capture buttons, the list — is a page
 * of its own (`/tracks/[id]/listen`) and none of it is repeated here. This
 * card answers the three things worth knowing before opening that page:
 * which of the pinned songs have been heard today, which are waiting (a new
 * bounce, or too long since the last listen), and how many observations are
 * still undecided on each.
 *
 * "Today" is the reader's calendar day, which the server does not know, so
 * the rows are drawn by a client component from the raw timestamps.
 *
 * A failed read throws, for the widget's error boundary to report.
 */
export async function ListeningWidget({ selectedTrackId }: WidgetProps<"listening">) {
  const title = WIDGETS.listening.name;
  const { track, pinned } = await getContextTrack(null, selectedTrackId);

  if (pinned.length === 0) {
    return (
      <>
        <WidgetHeader title={title} />
        <WidgetBody>
          <WidgetEmpty
            icon={Headphones}
            title="No songs pinned"
            hint="Pin the songs you are finishing and this card tracks which ones you have listened to today."
          />
        </WidgetBody>
      </>
    );
  }

  const listening = await getListeningForTracksCached(pinned.map((t) => t.id).join(","));

  return (
    <>
      <WidgetHeader
        title={title}
        action={
          track ? (
            <Link
              href={listenHref(track.id)}
              aria-label={`Listen to ${track.name}`}
              className="-mr-1.5 flex h-7 items-center gap-1 rounded-md px-1.5 text-xs font-medium text-primary hover:bg-primary/10 pointer-coarse:h-9 pointer-coarse:px-2.5"
            >
              Listen
              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
          ) : undefined
        }
      />
      <WidgetBody>
        <ListeningList
          selectedTrackId={track?.id ?? null}
          rows={pinned.map((t) => {
            const facts = listening.get(t.id);
            return {
              trackId: t.id,
              name: t.name,
              latestBounceAt: facts?.latestBounceAt ?? null,
              lastListenedAt: facts?.lastListenedAt ?? null,
              pending: facts?.pending ?? 0,
            };
          })}
        />
      </WidgetBody>
    </>
  );
}
