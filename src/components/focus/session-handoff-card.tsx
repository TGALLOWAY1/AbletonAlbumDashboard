"use client";

import { useId } from "react";
import { Minus, Plus } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  MAX_ESTIMATE_HOURS,
  formatHoursNumber,
  formatHoursRemaining,
  parseHours,
} from "@/lib/estimates";
import { MAX_NEXT_ACTION_LENGTH } from "@/lib/next-action";

export type HandoffDraft = {
  whatChanged: string;
  nextAction: string;
  /** As typed. Empty means "leave the estimate as it is". */
  hours: string;
};

/**
 * The hand-off: three short answers that let the next session start without
 * remembering this one — what changed, what to do next, and how much is left.
 *
 * Every field is optional and the card can be skipped whole; it is a note to
 * your future self, not a journal. "Next action" does not write a flag: on
 * save it becomes the top of the track's task list (`planNextAction`), which
 * is where every surface already reads the next thing to do. The estimate is
 * carried forward untouched unless the figure is changed here.
 */
export function SessionHandoffCard({
  trackName,
  draft,
  onChange,
  openTasks,
  currentHours,
}: {
  trackName: string;
  draft: HandoffDraft;
  onChange: (patch: Partial<HandoffDraft>) => void;
  /** The track's open tasks, offered as suggestions for the next action. */
  openTasks: { id: string; description: string }[];
  /** The estimate before this session, or null when the track has none. */
  currentHours: number | null;
}) {
  const changedId = useId();
  const nextId = useId();
  const hoursId = useId();
  const listId = useId();

  const typed = parseHours(draft.hours);
  const invalid = draft.hours.trim() !== "" && typed == null;
  const step = (delta: number) => {
    const base = typed ?? currentHours ?? 0;
    const next = Math.min(MAX_ESTIMATE_HOURS, Math.max(0, base + delta));
    onChange({ hours: formatHoursNumber(next) });
  };

  return (
    <Card className="flex flex-col gap-4 p-5">
      <div>
        <h2 className="text-base font-semibold">Hand-off</h2>
        <p className="mt-0.5 text-sm text-muted-foreground">
          A note to your next session on {trackName}. Fill in what helps, skip
          the rest.
        </p>
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor={changedId}>What changed?</Label>
        <Textarea
          id={changedId}
          value={draft.whatChanged}
          onChange={(e) => onChange({ whatChanged: e.target.value })}
          rows={2}
          maxLength={2000}
          placeholder="Built the second drop from the first; new bass fill before the break"
          className="bg-surface"
        />
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor={nextId}>Next action</Label>
        <Input
          id={nextId}
          value={draft.nextAction}
          onChange={(e) => onChange({ nextAction: e.target.value })}
          list={listId}
          maxLength={MAX_NEXT_ACTION_LENGTH}
          placeholder="The first thing to do next time"
          autoComplete="off"
          className="bg-surface"
        />
        <datalist id={listId}>
          {openTasks.map((task) => (
            <option key={task.id} value={task.description} />
          ))}
        </datalist>
        <p className="text-xs text-muted-foreground">
          Goes to the top of this track&apos;s task list — pick an open task or
          type a new one.
        </p>
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor={hoursId}>Hours remaining</Label>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-9 w-9 shrink-0"
            onClick={() => step(-0.5)}
            aria-label="Half an hour less"
          >
            <Minus className="h-4 w-4" aria-hidden />
          </Button>
          <Input
            id={hoursId}
            value={draft.hours}
            onChange={(e) => onChange({ hours: e.target.value })}
            inputMode="decimal"
            placeholder={
              currentHours == null ? "Not estimated" : formatHoursNumber(currentHours)
            }
            aria-invalid={invalid}
            aria-describedby={`${hoursId}-hint`}
            className="w-28 bg-surface text-center tabular-nums"
          />
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-9 w-9 shrink-0"
            onClick={() => step(0.5)}
            aria-label="Half an hour more"
          >
            <Plus className="h-4 w-4" aria-hidden />
          </Button>
          <span className="text-sm text-muted-foreground">hours</span>
        </div>
        <p id={`${hoursId}-hint`} className="text-xs text-muted-foreground">
          {invalid ? (
            <span className="text-danger">
              Enter a number of hours, like 3.5 — or clear the field.
            </span>
          ) : currentHours == null ? (
            "Your best guess at what is left to finish the song. Leave it blank if you cannot say yet."
          ) : (
            <>
              Was {formatHoursRemaining(currentHours)}. Leave it to carry that
              forward; it can go up as well as down.
            </>
          )}
        </p>
      </div>
    </Card>
  );
}
