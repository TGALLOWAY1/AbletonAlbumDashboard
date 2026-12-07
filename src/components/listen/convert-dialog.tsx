"use client";

import { useId, useState, useTransition } from "react";
import { convertObservations } from "@/app/actions/listening";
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
import { MILESTONE_LABELS } from "@/lib/milestones";
import {
  formatTimestamp,
  MAX_TASK_DESCRIPTION_LENGTH,
  sortByTime,
  stageForObservations,
  suggestTaskDescription,
  TASK_PRIORITIES,
  TASK_PRIORITY_LABELS,
  type Observation,
  type TaskPriority,
} from "@/lib/observations";
import { cn } from "@/lib/utils";

const ESTIMATE_CHIPS = [10, 15, 20, 30, 45];

/**
 * Turn one or several observations into a single task.
 *
 * Everything in it is the user's call. The description is a suggestion to
 * edit; the priority starts on "not decided" rather than "required", because
 * the roadmap's whole point here is that hearing something does not make it
 * mandatory; and the estimate is typed or left off — the app has no idea how
 * long a drum fill takes this person.
 *
 * The observations are listed underneath so it is plain what is being folded
 * together, and that their timestamps come along.
 */
export function ConvertDialog({
  trackId,
  observations,
  onClose,
  onDone,
}: {
  trackId: string;
  observations: Observation[];
  onClose: () => void;
  onDone?: () => void;
}) {
  const id = useId();
  const { toast } = useToast();
  const [pending, startTransition] = useTransition();
  const sources = sortByTime(observations);
  const [description, setDescription] = useState(() => suggestTaskDescription(sources));
  const [priority, setPriority] = useState<TaskPriority | null>(null);
  const [minutes, setMinutes] = useState("");
  const stage = stageForObservations(sources);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = description.trim();
    if (!text) {
      toast("Say what the task is.");
      return;
    }
    const parsedMinutes = minutes.trim() === "" ? null : Number(minutes);
    if (parsedMinutes != null && (!Number.isInteger(parsedMinutes) || parsedMinutes < 1)) {
      toast("An estimate is a whole number of minutes.");
      return;
    }
    startTransition(async () => {
      const { error } = await convertObservations({
        trackId,
        observationIds: sources.map((o) => o.id),
        description: text,
        priority,
        estimatedMinutes: parsedMinutes,
      });
      if (error) {
        toast(error);
        return;
      }
      onDone?.();
      onClose();
    });
  };

  return (
    <Dialog open onOpenChange={(next) => !next && !pending && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader className="pr-10">
          <DialogTitle>
            {sources.length === 1 ? "Make a task" : `Make one task from ${sources.length} observations`}
          </DialogTitle>
          <DialogDescription>
            Filed under {MILESTONE_LABELS[stage]}. The{" "}
            {sources.length === 1 ? "observation stays" : "observations stay"} attached, so the
            task keeps {sources.length === 1 ? "its timestamp" : "their timestamps"}.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${id}-description`}>Task</Label>
            <Input
              id={`${id}-description`}
              value={description}
              maxLength={MAX_TASK_DESCRIPTION_LENGTH}
              onChange={(e) => setDescription(e.target.value)}
              autoFocus
            />
          </div>

          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1.5 text-sm font-medium">Does the song need it?</legend>
            <div role="radiogroup" aria-label="Priority" className="grid grid-cols-3 gap-1.5">
              {([...TASK_PRIORITIES, null] as (TaskPriority | null)[]).map((value) => {
                const on = priority === value;
                return (
                  <button
                    key={value ?? "unset"}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setPriority(value)}
                    className={cn(
                      "h-9 rounded-md border px-2 text-xs font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-10",
                      on
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-surface-2/60 text-muted-foreground hover:bg-surface-2 hover:text-foreground",
                    )}
                  >
                    {value ? TASK_PRIORITY_LABELS[value] : "Not decided"}
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-muted-foreground">
              Required: the song is not finished without it. Optional: it would be better with it.
            </p>
          </fieldset>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${id}-minutes`}>Estimate in minutes (optional)</Label>
            <div className="flex flex-wrap items-center gap-1.5">
              {ESTIMATE_CHIPS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  aria-pressed={minutes === String(chip)}
                  onClick={() => setMinutes(minutes === String(chip) ? "" : String(chip))}
                  className={cn(
                    "h-9 rounded-md border px-2.5 text-xs font-medium tabular-nums outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-10",
                    minutes === String(chip)
                      ? "border-primary bg-primary/10 text-foreground"
                      : "border-border bg-surface-2/60 text-muted-foreground hover:bg-surface-2 hover:text-foreground",
                  )}
                >
                  {chip}m
                </button>
              ))}
              <Input
                id={`${id}-minutes`}
                type="number"
                inputMode="numeric"
                min={1}
                max={600}
                placeholder="Other"
                value={minutes}
                onChange={(e) => setMinutes(e.target.value)}
                className="w-24"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <p className="text-xs font-medium text-muted-foreground">
              From {sources.length === 1 ? "this observation" : "these observations"}
            </p>
            <ul className="flex max-h-32 flex-col gap-0.5 overflow-y-auto text-xs">
              {sources.map((o) => (
                <li key={o.id} className="flex gap-2">
                  <span className="w-10 shrink-0 tabular-nums text-muted-foreground">
                    {formatTimestamp(o.timeSeconds)}
                  </span>
                  <span className="min-w-0 wrap-anywhere">
                    {o.label}
                    {o.note && o.category !== "note" ? ` — ${o.note}` : ""}
                    {o.sectionName ? (
                      <span className="text-muted-foreground"> · {o.sectionName}</span>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Saving…" : "Create task"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
