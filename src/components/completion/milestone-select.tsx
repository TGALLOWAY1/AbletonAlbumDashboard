"use client";

import { useOptimistic, useTransition } from "react";
import { Check, ChevronDown } from "lucide-react";
import { setTrackMilestone } from "@/app/actions/completion";
import { useToast } from "@/components/toast";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  MILESTONE_DONE_WHEN,
  MILESTONE_KEYS,
  MILESTONE_LABELS,
  type MilestoneKey,
} from "@/lib/milestones";
import { cn } from "@/lib/utils";

/**
 * The milestone a track is at, as a control: it prints the current one and
 * opens the six to move between.
 *
 * Any milestone can be chosen from any other. Each row says what being done
 * with that kind of work means, because that — not a position on a ladder —
 * is what the user is deciding when they move the pointer.
 */
export function MilestoneSelect({
  trackId,
  trackName,
  milestone,
  className,
  tone = "light",
}: {
  trackId: string;
  trackName: string;
  milestone: MilestoneKey;
  className?: string;
  /** `dark` sits on artwork; `light` on a card. */
  tone?: "light" | "dark";
}) {
  const [optimistic, setOptimistic] = useOptimistic(milestone);
  const [, startTransition] = useTransition();
  const { toast } = useToast();

  const choose = (next: MilestoneKey) => {
    if (next === optimistic) return;
    startTransition(async () => {
      setOptimistic(next);
      const { error } = await setTrackMilestone(trackId, next);
      if (error) toast(error);
    });
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Milestone for ${trackName}: ${MILESTONE_LABELS[optimistic]}. Change`}
        className={cn(
          "inline-flex h-7 max-w-full items-center gap-1 rounded-md border px-2 text-xs font-medium outline-none transition-colors focus-visible:ring-2 pointer-coarse:h-9 pointer-coarse:px-2.5",
          tone === "dark"
            ? "border-white/25 bg-white/10 text-white hover:bg-white/20 focus-visible:ring-white"
            : "border-border bg-surface text-foreground hover:bg-surface-2 focus-visible:ring-ring",
          className,
        )}
      >
        <span className="truncate">{MILESTONE_LABELS[optimistic]}</span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-70" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72">
        {MILESTONE_KEYS.map((key) => (
          <DropdownMenuItem
            key={key}
            onSelect={() => choose(key)}
            className="flex items-start gap-2 py-2"
          >
            <Check
              className={cn(
                "mt-0.5 h-4 w-4 shrink-0 text-primary",
                key === optimistic ? "opacity-100" : "opacity-0",
              )}
              aria-hidden
            />
            <span className="flex min-w-0 flex-col">
              <span className="text-sm font-medium">{MILESTONE_LABELS[key]}</span>
              <span className="text-xs text-muted-foreground">
                Done when: {MILESTONE_DONE_WHEN[key].toLowerCase()}
              </span>
            </span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
