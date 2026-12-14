"use client";

import { useId, useState } from "react";
import { ChevronDown, Sparkles } from "lucide-react";
import { SunoPanel } from "@/components/suno/suno-panel";
import { SunoStatusToggle } from "@/components/suno-status-toggle";
import type { SunoTrackMeta } from "@/components/suno/suno-experiment-dialog";
import type { SunoExperimentWithCandidates } from "@/lib/data/suno";
import { sunoSectionSummary } from "@/lib/suno";
import type { SunoStatus, VersionRow } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * Everything Suno on a track page, behind one row.
 *
 * The status buttons and the round-trip card used to stand open above the
 * track log on every track — some 370px of a column whose job is the log, on
 * songs that were never going to Suno. Now it is a single row that says where
 * the track stands, and it opens itself only when there is something waiting
 * to be done: an experiment that has not been closed. A standing status alone
 * ("Complete") is finished business and stays shut.
 *
 * Shared by `/tracks/[id]` and `/m/[trackId]`; `variant` is sizing only.
 */
export function TrackSunoSection({
  meta,
  status,
  experiment,
  versions,
  variant = "desktop",
}: {
  meta: SunoTrackMeta;
  status: SunoStatus;
  experiment: SunoExperimentWithCandidates | null;
  versions: VersionRow[];
  variant?: "desktop" | "mobile";
}) {
  const mobile = variant === "mobile";
  // Whether the user has opened or shut the row themselves. Until they do,
  // it follows the experiment — so starting one from a bounce's row in the
  // log opens the section that now has something in it.
  const [choice, setChoice] = useState<boolean | null>(null);
  const open = choice ?? experiment !== null;
  const bodyId = useId();
  const summary = sunoSectionSummary({
    status,
    experiment: experiment
      ? {
          status: experiment.status,
          unreviewedCount: experiment.candidates.filter(
            (c) => c.decision === "unreviewed",
          ).length,
        }
      : null,
  });

  const panel = (
    <SunoPanel
      meta={meta}
      variant={variant}
      experiment={experiment}
      versions={versions}
    />
  );

  return (
    <section aria-label="Suno">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => setChoice(!open)}
        className={cn(
          "flex w-full items-center gap-2 text-left outline-none hover:bg-surface-2/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
          mobile ? "min-h-11 px-4 py-2" : "min-h-10 px-5 py-2",
        )}
      >
        <Sparkles
          className={cn(
            "h-3.5 w-3.5 shrink-0",
            summary.active ? "text-primary" : "text-muted-foreground",
          )}
          aria-hidden
        />
        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Suno
        </span>
        <span
          className={cn(
            "min-w-0 flex-1 truncate text-xs",
            summary.active ? "font-medium text-foreground" : "text-muted-foreground",
          )}
        >
          {summary.text}
        </span>
        <ChevronDown
          className={cn(
            "h-4 w-4 shrink-0 text-muted-foreground transition-transform",
            open && "rotate-180",
          )}
          aria-hidden
        />
      </button>
      {/* Hidden rather than unmounted: an upload of Suno results in flight
          should not lose its place because the row was folded. */}
      <div
        id={bodyId}
        hidden={!open}
        className={cn("flex flex-col gap-3 pb-3", mobile ? "px-4" : "px-5")}
      >
        {/* An open experiment is the thing in hand, so it leads; the standing
            marker leads only when there is no experiment to show. */}
        {experiment && panel}
        <SunoStatusToggle trackId={meta.trackId} status={status} variant="field" />
        {!experiment && panel}
      </div>
    </section>
  );
}
