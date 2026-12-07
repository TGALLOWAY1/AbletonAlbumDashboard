"use client";

import { useMemo } from "react";
import Link from "next/link";
import { Check, Circle, CircleAlert, CircleDashed, Sparkle } from "lucide-react";
import {
  listeningStatus,
  listeningText,
  summarizeListening,
  type ListeningState,
  type ListeningStatus,
} from "@/lib/listening";
import { listenHref, refineHref } from "@/lib/track-links";
import { useIsClient } from "@/lib/use-is-client";
import { cn } from "@/lib/utils";

export type ListeningRow = {
  trackId: string;
  name: string;
  latestBounceAt: string | null;
  lastListenedAt: string | null;
  /** Observations still waiting on a decision. */
  pending: number;
};

const STATE_ICON: Record<ListeningState, typeof Check> = {
  heard_today: Check,
  new_bounce: Sparkle,
  due: Circle,
  overdue: CircleAlert,
  no_bounce: CircleDashed,
};

const STATE_CLASS: Record<ListeningState, string> = {
  heard_today: "bg-primary text-primary-foreground",
  new_bounce: "bg-accent/15 text-accent",
  due: "bg-surface-2 text-muted-foreground",
  overdue: "bg-warning/20 text-foreground",
  no_bounce: "bg-surface-2 text-muted-foreground/60",
};

/**
 * The pinned songs as a listening checklist, in pipeline order — the order
 * the rest of the dashboard uses, so a song is in the same place on every
 * card.
 *
 * Until the browser renders there is no "today" to judge against
 * (`useIsClient`), so the first paint shows the names and the observation
 * counts and leaves the listening state blank rather than guess it in UTC.
 */
export function ListeningList({
  rows,
  selectedTrackId,
}: {
  rows: ListeningRow[];
  selectedTrackId: string | null;
}) {
  const isClient = useIsClient();
  const statuses = useMemo<(ListeningStatus | null)[]>(
    () => rows.map((row) => (isClient ? listeningStatus(row, new Date()) : null)),
    [rows, isClient],
  );
  const known = statuses.filter((s): s is ListeningStatus => s != null);
  const summary = known.length > 0 ? summarizeListening(known) : null;
  const pendingTotal = rows.reduce((sum, row) => sum + row.pending, 0);

  return (
    <div className="flex h-full flex-col gap-1">
      <p className="text-xs text-muted-foreground">
        {summary == null ? (
          <span className="invisible">Heard today</span>
        ) : summary.listenable === 0 ? (
          "No bounces uploaded yet — nothing to listen to."
        ) : (
          <>
            <span className="font-semibold text-foreground">
              {summary.heardToday} of {summary.listenable}
            </span>{" "}
            heard today
            {summary.overdue > 0 ? ` · ${summary.overdue} overdue` : ""}
            {pendingTotal > 0 ? ` · ${pendingTotal} to decide` : ""}
          </>
        )}
      </p>
      <ul className="flex flex-col divide-y divide-border">
        {rows.map((row, index) => {
          const status = statuses[index];
          const Icon = status ? STATE_ICON[status.state] : Circle;
          return (
            <li key={row.trackId} className="flex items-center gap-2.5 py-1 dash-stack:py-2">
              <span
                className={cn(
                  "flex h-5 w-5 shrink-0 items-center justify-center rounded-full dash-stack:h-6 dash-stack:w-6",
                  status ? STATE_CLASS[status.state] : "bg-surface-2 text-transparent",
                )}
                aria-hidden
              >
                <Icon className="h-3 w-3 dash-stack:h-3.5 dash-stack:w-3.5" />
              </span>
              <Link
                href={listenHref(row.trackId)}
                // One line per song where the card is wide enough, so all five
                // fit a three-row box; two lines on a narrow card.
                className="flex min-w-0 flex-1 flex-col rounded outline-none hover:opacity-80 focus-visible:ring-2 focus-visible:ring-ring @xs/widget:flex-row @xs/widget:items-baseline @xs/widget:gap-2"
              >
                <span
                  className={cn(
                    "min-w-0 truncate text-sm font-medium",
                    row.trackId === selectedTrackId && "text-primary",
                  )}
                >
                  {row.name}
                </span>
                <span className="min-w-0 shrink-0 truncate text-xs text-muted-foreground">
                  {status ? listeningText(status) : " "}
                </span>
              </Link>
              {row.pending > 0 && (
                <Link
                  href={refineHref(row.trackId)}
                  title="Open the refinement workspace"
                  className="shrink-0 rounded-md border border-border bg-surface-2 px-1.5 py-0.5 text-[11px] font-medium tabular-nums outline-none hover:bg-surface focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:px-2.5 pointer-coarse:py-1.5"
                >
                  {row.pending} to decide
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
