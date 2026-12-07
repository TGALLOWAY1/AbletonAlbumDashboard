"use client";

import { useId, useState, useTransition } from "react";
import { Minus, Plus } from "lucide-react";
import { recordEstimate } from "@/app/actions/completion";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  MAX_ESTIMATE_HOURS,
  formatHoursNumber,
  formatHoursRemaining,
  parseHours,
} from "@/lib/estimates";
import { formatMinutes } from "@/lib/task-details";
import { cn } from "@/lib/utils";

/**
 * Hours remaining, printed as the figure it is and pressable to change.
 *
 * An unestimated track reads "Unestimated", never "0 h". The dialog takes a
 * typed figure — the estimate is the user's judgement of the song, so the
 * task-estimate total is offered beside the field as a reference and never
 * written in for them.
 */
export function HoursRemainingButton({
  trackId,
  trackName,
  hours,
  taskMinutes = 0,
  className,
  children,
}: {
  trackId: string;
  trackName: string;
  hours: number | null;
  /** Sum of the open tasks' own estimates — a hint, shown only when positive. */
  taskMinutes?: number;
  className?: string;
  /** What the trigger shows. Defaults to the formatted figure. */
  children?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={
          hours == null
            ? `${trackName} is unestimated. Set hours remaining`
            : `${trackName}: ${formatHoursRemaining(hours)} remaining. Update`
        }
        title="Update hours remaining"
        className={cn(
          "rounded-md outline-none transition-opacity hover:opacity-80 focus-visible:ring-2 focus-visible:ring-ring",
          className,
        )}
      >
        {children ?? formatHoursRemaining(hours)}
      </button>
      {open && (
        <EstimateDialog
          trackId={trackId}
          trackName={trackName}
          hours={hours}
          taskMinutes={taskMinutes}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

function EstimateDialog({
  trackId,
  trackName,
  hours,
  taskMinutes,
  onClose,
}: {
  trackId: string;
  trackName: string;
  hours: number | null;
  taskMinutes: number;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(hours == null ? "" : formatHoursNumber(hours));
  const [pending, startTransition] = useTransition();
  const { toast } = useToast();
  const fieldId = useId();

  const typed = parseHours(draft);
  const invalid = draft.trim() !== "" && typed == null;
  const step = (delta: number) => {
    const next = Math.min(MAX_ESTIMATE_HOURS, Math.max(0, (typed ?? hours ?? 0) + delta));
    setDraft(formatHoursNumber(next));
  };

  const submit = () => {
    if (typed == null || pending) return;
    startTransition(async () => {
      const { error } = await recordEstimate({ trackId, hours: typed });
      if (error) {
        toast(error);
        return;
      }
      onClose();
    });
  };

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader className="pr-10">
          <DialogTitle>Hours remaining</DialogTitle>
          <DialogDescription>
            Your best guess at what {trackName} still needs before it is
            finished. It is yours to revise — up as well as down.
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor={fieldId}>Hours</Label>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="shrink-0"
                onClick={() => step(-0.5)}
                aria-label="Half an hour less"
              >
                <Minus className="h-4 w-4" aria-hidden />
              </Button>
              <Input
                id={fieldId}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                inputMode="decimal"
                placeholder="3.5"
                autoFocus
                aria-invalid={invalid}
                className="text-center tabular-nums"
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="shrink-0"
                onClick={() => step(0.5)}
                aria-label="Half an hour more"
              >
                <Plus className="h-4 w-4" aria-hidden />
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              {invalid ? (
                <span className="text-danger">Enter a number of hours, like 3.5.</span>
              ) : taskMinutes > 0 ? (
                `For reference, the open tasks you have estimated add up to ${formatMinutes(taskMinutes)}.`
              ) : hours == null ? (
                "Not estimated yet."
              ) : (
                `Currently ${formatHoursRemaining(hours)}.`
              )}
            </p>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={typed == null || pending}>
              {pending ? "Saving…" : "Save estimate"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
