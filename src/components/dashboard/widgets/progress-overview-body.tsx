"use client";

import { useMemo } from "react";
import { CalendarCheck, CheckCircle2, Clock, Disc3, type LucideIcon } from "lucide-react";
import {
  RANGE_LONG_LABELS,
  getRangeStats,
  type AnalyticsSession,
  type AnalyticsTaskCompletion,
  type RangeKey,
} from "@/lib/analytics";
import { pipelineTrend, pipelineTrendText } from "@/lib/estimate-trend";
import { formatHoursRemaining, type EstimatePoint } from "@/lib/estimates";
import { useIsClient } from "@/lib/use-is-client";
import { cn, formatDuration } from "@/lib/utils";

/**
 * The headline block — hours left across the pinned songs. In a narrow box
 * four rows tall, or a wide one three rows tall, it stacks and centres above
 * (or beside) the figures; smaller, the figure sits beside its caption.
 * Tailwind has to see whole class names, so each rule is written once per
 * condition.
 */
const RING_BLOCK =
  "flex shrink-0 items-center gap-3 widget-h4:flex-col widget-h4:gap-1.5 widget-h4:text-center @md/widget:widget-h3:flex-col @md/widget:widget-h3:gap-1.5 @md/widget:widget-h3:text-center";


export function ProgressOverviewBody({
  hours,
  estimatedCount,
  trackCount,
  estimateLogs,
  range,
  sessions,
  taskCompletions,
}: {
  /** Sum of the pinned songs' estimates; null when none has one. */
  hours: number | null;
  /** How many of the pinned songs that sum covers. */
  estimatedCount: number;
  /** How many songs are pinned. */
  trackCount: number;
  /** Each pinned song's estimate log, oldest first — for the trend line. */
  estimateLogs: EstimatePoint[][];
  range: RangeKey;
  sessions: AnalyticsSession[];
  taskCompletions: AnalyticsTaskCompletion[];
}) {
  // The window is the reader's calendar, so it waits for the browser — see
  // `useIsClient`. Until then the figures hold their space with no value.
  //
  // The clock is read *inside* the memo, with the series as its inputs, not
  // once at mount: the window runs to now, so a mount-time "now" would shut
  // out everything logged afterwards. Ticking a task revalidates the
  // dashboard and hands this still-mounted component a fresh series;
  // re-reading the clock along with it is what lets that task count without
  // a reload.
  const isClient = useIsClient();
  const stats = useMemo(
    () =>
      isClient
        ? getRangeStats({ sessions, tasks: taskCompletions, range, now: new Date() })
        : null,
    [isClient, sessions, taskCompletions, range],
  );

  // Whether the pinned songs are getting closer, by the user's own estimates:
  // only songs estimated more than once take part, and the line says how
  // many that is. Compared against "now", so it waits for the browser too.
  const trend = useMemo(
    () =>
      isClient
        ? pipelineTrendText(
            pipelineTrend(
              estimateLogs.map((estimates) => ({ estimates })),
              new Date(),
            ),
          )
        : null,
    [isClient, estimateLogs],
  );

  const songs = (n: number) => `${n} pinned ${n === 1 ? "song" : "songs"}`;
  const unestimated = trackCount - estimatedCount;
  // The total never quietly stands for songs it does not include.
  const coverage =
    hours == null
      ? `Estimate hours remaining on your ${songs(trackCount)}`
      : unestimated === 0
        ? `Your estimate across ${songs(trackCount)}`
        : `Across ${estimatedCount} of ${songs(trackCount)} · ${unestimated} unestimated`;
  const time = stats ? (stats.totalSeconds > 0 ? formatDuration(stats.totalSeconds) : "0m") : null;
  const window = RANGE_LONG_LABELS[range].toLowerCase();

  return (
    // `min-h-full` + centring, not `h-full`: when the content is taller than
    // the box it grows and the body scrolls, instead of being centred out of
    // reach above the top edge.
    <div className="flex min-h-full flex-col justify-center gap-3 @md/widget:flex-row @md/widget:items-center @md/widget:justify-start @md/widget:gap-6">
      <div className={RING_BLOCK}>
        <div className="shrink-0">
          <p
            className={cn(
              "font-semibold leading-none tracking-tight tabular-nums text-primary",
              hours == null
                ? "text-base"
                : "text-2xl widget-h4:text-3xl @md/widget:widget-h3:text-3xl",
            )}
          >
            {formatHoursRemaining(hours)}
          </p>
        </div>

        <div className="min-w-0">
          <p className="text-sm font-medium">
            {hours == null ? "No estimates yet" : "Left to finish"}
          </p>
          {/* What the figure covers, in words, at every size. */}
          <p className="text-xs text-muted-foreground widget-h4:text-[11px] @md/widget:widget-h3:text-[11px]">
            {coverage}
          </p>
          {trend && (
            <p className="hidden text-xs text-muted-foreground widget-h3:block widget-h4:text-[11px] dash-stack:block @md/widget:block @md/widget:widget-h3:text-[11px]">
              <span className="font-medium text-foreground">{trend}</span> in the last 4 weeks
            </p>
          )}
          {/* The smallest box has no figures, so it gets one of them as a line. */}
          <p className="text-xs text-muted-foreground widget-h3:hidden dash-stack:hidden @md/widget:hidden">
            {time ? (
              <>
                <span className="font-medium text-foreground tabular-nums">{time}</span> in the{" "}
                {window}
              </>
            ) : (
              " "
            )}
          </p>
        </div>
      </div>

      <dl
        aria-label={`Over the ${window}`}
        // Two columns of label-over-value; beside the large ring in a wide box,
        // one column of rows with icons instead.
        className="hidden min-w-0 grid-cols-2 gap-x-4 gap-y-2 widget-h3:grid dash-stack:grid @md/widget:grid @md/widget:max-w-60 @md/widget:flex-1 @md/widget:widget-h3:grid-cols-1 @md/widget:widget-h3:gap-y-0"
      >
        <Figure icon={CheckCircle2} label="Tasks done">
          {stats?.tasksCompleted}
        </Figure>
        <Figure icon={Clock} label="Time logged">
          {time}
        </Figure>
        <Figure icon={CalendarCheck} label="Days worked">
          {stats && `${stats.activeDays} / ${stats.days}`}
        </Figure>
        {/* A count of what is open now, not something measured over the window. */}
        <Figure icon={Disc3} label="Songs pinned">
          {trackCount}
        </Figure>
      </dl>
    </div>
  );
}

/**
 * One figure. A label over its value by default; in the wide arrangement a
 * row — icon, label, value at the right edge — as in the design reference.
 */
function Figure({
  icon: Icon,
  label,
  children,
}: {
  icon: LucideIcon;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className="flex min-w-0 flex-col @md/widget:widget-h3:h-7 @md/widget:widget-h3:flex-row @md/widget:widget-h3:items-center @md/widget:widget-h3:gap-2"
    >
      <Icon
        className="hidden h-4 w-4 shrink-0 text-primary @md/widget:widget-h3:block"
        aria-hidden
      />
      <dt className="truncate text-[11px] leading-4 text-muted-foreground @md/widget:widget-h3:flex-1 @md/widget:widget-h3:text-xs">
        {label}
      </dt>
      <dd className="truncate text-sm font-semibold leading-5 tabular-nums">
        {children ?? " "}
      </dd>
    </div>
  );
}
