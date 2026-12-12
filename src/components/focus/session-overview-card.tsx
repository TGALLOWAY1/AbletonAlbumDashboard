"use client";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatMinutesPlain } from "@/lib/utils";

/**
 * The session in one line: what it was on, how long it ran and when it began,
 * with Discard beside it. It used to be a card with two stat tiles; on the
 * wrap-up page every line above the first question pushes Save further down.
 */
export function SessionOverviewCard({
  label,
  startedAt,
  durationMinutes,
  onDiscard,
}: {
  label: string;
  startedAt: Date | null;
  durationMinutes: number;
  onDiscard: () => void;
}) {
  return (
    <Card className="flex items-center gap-3 px-5 py-3">
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-semibold">{label}</div>
        <div className="text-xs tabular-nums text-muted-foreground">
          {formatMinutesPlain(durationMinutes)}
          {startedAt && <> · started {formatStarted(startedAt)}</>}
        </div>
      </div>
      <Button
        variant="ghost"
        size="sm"
        className="shrink-0 text-danger"
        onClick={onDiscard}
      >
        Discard
      </Button>
    </Card>
  );
}

function formatStarted(d: Date): string {
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const time = d.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
  return sameDay ? `today, ${time}` : `${d.toLocaleDateString()}, ${time}`;
}
