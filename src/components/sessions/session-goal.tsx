import { cn } from "@/lib/utils";

/**
 * A session's goal and whether it was reached, as one line in a history
 * entry.
 *
 * Until migration 0040 the goal was a "**Goal:** …" line at the top of the
 * session's notes, so every list that printed the notes printed the goal.
 * 0040 gave it its own columns (`sessions.goal`, `goal_achieved`) and took it
 * out of the notes — this line is what keeps it readable where the notes
 * are. Sessions saved before 0040 still carry the old line in their notes
 * and have no `goal`, so nothing is shown twice.
 *
 * Renders nothing without a goal. "Not said" (null) prints no verdict: it is
 * not the same as "not reached".
 */
export function SessionGoal({
  goal,
  achieved,
  className,
}: {
  goal: string | null | undefined;
  achieved: boolean | null | undefined;
  className?: string;
}) {
  const text = goal?.trim();
  if (!text) return null;
  return (
    <p className={cn("wrap-anywhere text-xs text-muted-foreground", className)}>
      <span className="font-medium text-foreground">Goal:</span> {text}
      {achieved != null && (
        <span className={achieved ? "font-medium text-primary" : undefined}>
          {achieved ? " — reached" : " — not reached"}
        </span>
      )}
    </p>
  );
}
