"use client";

import { useId, useState, useTransition } from "react";
import Link from "next/link";
import {
  AudioWaveform,
  Blocks,
  CalendarPlus,
  FileAudio,
  Flag,
  Headphones,
  Lightbulb,
  ListPlus,
  Map as MapIcon,
  MoreHorizontal,
  Palette,
  Play,
  Plus,
  Rocket,
  SlidersHorizontal,
  Wand2,
  type LucideIcon,
} from "lucide-react";
import { addTrackTodo } from "@/app/actions/track-todos";
import { AddBouncesDialog } from "@/components/audio/add-bounces-dialog";
import { SessionFormDialog } from "@/components/sessions/session-form-dialog";
import { useToast } from "@/components/toast";
import type { PickableTrack } from "@/components/track-picker";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { QUICK_ACTION_LABELS, type QuickActionKey } from "@/lib/dashboard/widgets";
import { quickActionTarget } from "@/lib/quick-actions";
import type { SessionTypeRow } from "@/lib/types";
import { cn } from "@/lib/utils";

/** `addTrackTodo` refuses anything longer (its schema's `max(300)`). */
const TASK_MAX_LENGTH = 300;

const ICONS: Record<QuickActionKey, LucideIcon> = {
  "sound-design": AudioWaveform,
  arrangement: Blocks,
  listen: Headphones,
  refinement: Wand2,
  "map-reference": MapIcon,
  "session-starter": Rocket,
  "prepare-palette": Palette,
  "capture-idea": Lightbulb,
  "mixing-pass": SlidersHorizontal,
  "completion-sprint": Flag,
  "start-session": Play,
  "log-session": CalendarPlus,
  "add-track": Plus,
  "add-task": ListPlus,
  "add-bounces": FileAudio,
};

/*
 * Full class strings, not built from the count: Tailwind only emits classes
 * it can read whole in the source. The count includes the "More" tile.
 *
 * Two columns in a narrow box (an odd last tile spans both), one or two rows
 * from 28rem, and four across when stacked on a phone.
 */
const COLUMNS: Record<number, string> = {
  1: "grid-cols-1",
  2: "grid-cols-2",
  3: "grid-cols-2 @md/widget:grid-cols-3 dash-stack:grid-cols-3",
  4: "grid-cols-2 @md/widget:grid-cols-4 dash-stack:grid-cols-4",
  5: "grid-cols-2 @md/widget:grid-cols-3 dash-stack:grid-cols-3",
  6: "grid-cols-2 @md/widget:grid-cols-3 dash-stack:grid-cols-3",
  7: "grid-cols-2 @md/widget:grid-cols-4 dash-stack:grid-cols-4",
};

/**
 * An outlined tile, icon above label. Sized by the grid it sits in: the
 * tiles share the box's height, so a taller box gives taller tiles rather
 * than empty space under short ones.
 */
const TILE_CLASS =
  "flex min-h-0 min-w-0 flex-col items-center justify-center gap-1 rounded-lg border border-border bg-surface px-1 text-center text-xs font-medium leading-tight text-foreground outline-none transition-colors hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-ring last:odd:col-span-2 @md/widget:last:odd:col-span-1 dash-stack:min-h-14 dash-stack:py-2 dash-stack:text-[11px] dash-stack:last:odd:col-span-1 [&_svg]:size-4";

/** Up to four tiles have the room to grow with the box; more stay compact. */
const TILE_ROOMY_CLASS = "widget-h3:gap-2 widget-h3:text-sm widget-h3:[&_svg]:size-5";

/** Adding a track was the old header's one filled button; it keeps the emphasis. */
const TILE_PRIMARY_CLASS =
  "border-primary/30 bg-primary/10 text-primary hover:bg-primary/15";

type DialogKey = "log-session" | "add-task" | "capture-idea" | "add-bounces";

export function QuickActionsTiles({
  favorites,
  more,
  trackId,
  trackName,
  tracks,
  sessionTypes,
}: {
  /** The shortcuts drawn as tiles, already in display order. */
  favorites: QuickActionKey[];
  /** Every other shortcut, listed under "More". */
  more: QuickActionKey[];
  /** The track the dashboard is pointed at; the production actions act on it. */
  trackId: string | null;
  trackName: string | null;
  /** For the Log session dialog. */
  tracks: PickableTrack[];
  sessionTypes: SessionTypeRow[];
}) {
  const [dialog, setDialog] = useState<DialogKey | null>(null);
  const count = favorites.length + (more.length > 0 ? 1 : 0);
  const tileClass = cn(TILE_CLASS, count <= 4 && TILE_ROOMY_CLASS);

  return (
    <>
      <div
        className={cn(
          "grid h-full auto-rows-fr gap-2 dash-stack:gap-1.5",
          COLUMNS[count] ?? COLUMNS[7],
        )}
      >
        {favorites.map((key) => {
          const Icon = ICONS[key];
          const target = quickActionTarget(key, trackId);
          const content = (
            <>
              <Icon aria-hidden />
              {QUICK_ACTION_LABELS[key]}
            </>
          );
          return target.type === "link" ? (
            <Link
              key={key}
              href={target.href}
              className={cn(tileClass, key === "add-track" && TILE_PRIMARY_CLASS)}
            >
              {content}
            </Link>
          ) : (
            <button
              key={key}
              type="button"
              className={tileClass}
              onClick={() => setDialog(target.dialog)}
            >
              {content}
            </button>
          );
        })}

        {more.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className={cn(tileClass, "text-muted-foreground")}>
                <MoreHorizontal aria-hidden />
                More
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="max-h-80 overflow-y-auto">
              {more.map((key) => {
                const Icon = ICONS[key];
                const target = quickActionTarget(key, trackId);
                return target.type === "link" ? (
                  <DropdownMenuItem key={key} asChild>
                    <Link href={target.href}>
                      <Icon aria-hidden className="size-4" />
                      {QUICK_ACTION_LABELS[key]}
                    </Link>
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem key={key} onSelect={() => setDialog(target.dialog)}>
                    <Icon aria-hidden className="size-4" />
                    {QUICK_ACTION_LABELS[key]}
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      <SessionFormDialog
        open={dialog === "log-session"}
        onOpenChange={(open) => setDialog(open ? "log-session" : null)}
        tracks={tracks}
        sessionTypes={sessionTypes}
      />
      <AddTaskDialog
        mode="task"
        open={dialog === "add-task"}
        onOpenChange={(open) => setDialog(open ? "add-task" : null)}
        trackId={null}
        trackName={null}
      />
      <AddTaskDialog
        mode="idea"
        open={dialog === "capture-idea"}
        onOpenChange={(open) => setDialog(open ? "capture-idea" : null)}
        trackId={trackId}
        trackName={trackName}
      />
      <AddBouncesDialog
        open={dialog === "add-bounces"}
        onOpenChange={(open) => setDialog(open ? "add-bounces" : null)}
        // A finished song takes no more bounces from a shortcut; its own
        // track log still does.
        tracks={tracks.filter((t) => t.status !== "completed" && t.status !== "archived")}
      />
    </>
  );
}

/**
 * One field, two uses, both through the same `addTrackTodo` every task list
 * uses — so what is typed lands at the bottom of a list exactly as if it had
 * been typed there.
 *
 *   task   a studio task (no track — migration 0028).
 *   idea   a thought about the selected song, filed on that song's list
 *          under Ideation so it is out of your head without being in the way
 *          of the next action. With no song selected it is a studio task.
 *
 * It closes on success and stays open on failure with what was typed still
 * in the field — a jotted thought is the one thing this must not lose.
 */
function AddTaskDialog({
  mode,
  open,
  onOpenChange,
  trackId,
  trackName,
}: {
  mode: "task" | "idea";
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trackId: string | null;
  trackName: string | null;
}) {
  const [draft, setDraft] = useState("");
  const [pending, startTransition] = useTransition();
  const { toast } = useToast();
  const fieldId = useId();
  const description = draft.trim();
  const onTrack = mode === "idea" && trackId != null;

  const submit = () => {
    if (!description || pending) return;
    startTransition(async () => {
      try {
        await addTrackTodo(
          onTrack
            ? { trackId, description, category: "ideation" }
            : { trackId: null, description },
        );
      } catch {
        toast("Could not save that — nothing was added. Try again.");
        return;
      }
      setDraft("");
      onOpenChange(false);
    });
  };

  const title = mode === "idea" ? "Capture an idea" : "Add a studio task";
  const blurb =
    mode === "task"
      ? "Something for the studio rather than one song. It joins the bottom of your studio task list."
      : onTrack
        ? `Joins the bottom of ${trackName ?? "the selected track"}'s task list, tagged Ideation — kept, without jumping the queue.`
        : "No song is selected, so this joins the bottom of your studio task list.";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader className="pr-10">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{blurb}</DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor={fieldId}>{mode === "idea" ? "Idea" : "Task"}</Label>
            <Input
              id={fieldId}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={
                mode === "idea" ? "Try the hook an octave up in the last drop" : "Back up the project drive"
              }
              maxLength={TASK_MAX_LENGTH}
              autoComplete="off"
              enterKeyHint="done"
              autoFocus
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!description || pending}>
              {pending ? "Saving…" : mode === "idea" ? "Save idea" : "Add task"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
