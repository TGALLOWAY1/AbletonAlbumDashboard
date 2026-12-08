import Link from "next/link";
import { Disc3 } from "lucide-react";
import { ProgressOverviewBody } from "@/components/dashboard/widgets/progress-overview-body";
import { WidgetBody, WidgetEmpty, WidgetHeader } from "@/components/dashboard/widget-parts";
import { Button } from "@/components/ui/button";
import { RANGE_OPTIONS, rangeToDays, trimSeriesToDays } from "@/lib/analytics";
import { fetchAnalyticsDataCached, getPinnedTracksCached } from "@/lib/data/dashboard";
import { WIDGETS, type WidgetProps } from "@/lib/dashboard/widgets";

/**
 * Progress Overview — how much is left on the songs in progress, and how
 * much went into them lately.
 *
 * Two kinds of number share the card and it matters which is which:
 *
 *   - The headline is **now**: the user's own hours-remaining estimates
 *     summed across the pinned songs. It is not a percentage and is not
 *     derived from anything — a song nobody has estimated is left out of the
 *     sum and *said* to be left out, never counted as zero.
 *   - Tasks done, time logged and days worked are **over the range** in the
 *     widget's settings, read off `getRangeStats` like the Analytics page.
 *     The header names that window.
 *
 * With nothing pinned there is nothing to add up. That is an empty state.
 */
export async function ProgressOverviewWidget({
  config,
}: WidgetProps<"progress-overview">) {
  const [{ sessions, taskCompletions }, pinned] = await Promise.all([
    fetchAnalyticsDataCached(),
    getPinnedTracksCached(),
  ]);
  const title = WIDGETS["progress-overview"].name;

  if (pinned.length === 0) {
    return (
      <>
        <WidgetHeader title={title} />
        <WidgetBody>
          <WidgetEmpty
            icon={Disc3}
            // Two rows tall there is room for the words, not for the icon and
            // the button as well.
            className="min-h-0 dash-stack:min-h-24 [&>span]:hidden widget-h3:[&>span]:flex dash-stack:[&>span]:flex [&>div]:hidden widget-h3:[&>div]:block dash-stack:[&>div]:block"
            title="Nothing pinned yet"
            hint="This adds up the hours left on your pinned songs."
            action={
              <Button asChild size="sm" variant="outline" className="dash-stack:h-9">
                <Link href="/tracks">Open tracks</Link>
              </Button>
            }
          />
        </WidgetBody>
      </>
    );
  }

  const now = new Date();
  const days = rangeToDays(config.range);
  const estimated = pinned.filter((t) => t.hoursRemaining != null);

  return (
    <>
      <WidgetHeader
        title={title}
        meta={RANGE_OPTIONS.find((o) => o.key === config.range)?.label}
      />
      <WidgetBody>
        <ProgressOverviewBody
          hours={
            estimated.length > 0
              ? estimated.reduce((sum, t) => sum + (t.hoursRemaining ?? 0), 0)
              : null
          }
          estimatedCount={estimated.length}
          trackCount={pinned.length}
          estimateLogs={pinned.map((t) => t.estimates)}
          range={config.range}
          sessions={trimSeriesToDays(sessions, (s) => s.startedAt, days, now)}
          taskCompletions={trimSeriesToDays(
            taskCompletions,
            (t) => t.completedAt,
            days,
            now,
          )}
        />
      </WidgetBody>
    </>
  );
}
