"use client";

import Link from "next/link";
import { MoreVertical } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { TrackCardActions } from "@/components/track-card-actions";
import { DeleteTrackMenuItem } from "@/components/delete-track-menu-item";
import type { TrackWithDetails } from "@/lib/types";
import { cn } from "@/lib/utils";

/**
 * The per-track overflow menu, with its own trigger button.
 *
 * It used to take the trigger as `children` from the server components that
 * draw a track (list rows, gallery tiles, the card, the pipeline widget) and
 * hand it to Radix's `asChild` Slot. A Slot clones the element it is given,
 * and under the dev server an element arriving from a server component is
 * not yet one the Slot can clone while the page is rendered to HTML — so it
 * rendered nothing: the button was missing from the HTML of every row, React
 * found one on hydration that the server had not sent, and threw the whole
 * track list away to draw it again in the browser. A production build happens
 * to inline the element today, so this only ever showed while developing —
 * as a hydration error on `/tracks` that would have hidden a real one.
 * `AddResourceDialog` renders its own trigger for the same reason. Callers
 * pass only what differed between them: the size classes and, where the row
 * needs it, a label naming the track.
 *
 * `track` crosses to the browser, so pass the three fields and not the whole
 * `TrackWithDetails` — that would ship every row's notes and tasks with it.
 */
export function TrackActionsMenu({
  track,
  triggerClassName,
  triggerLabel = "Track actions",
}: {
  track: Pick<TrackWithDetails, "id" | "name" | "status">;
  triggerClassName?: string;
  triggerLabel?: string;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className={cn("h-8 w-8 shrink-0", triggerClassName)}
          aria-label={triggerLabel}
        >
          <MoreVertical className="h-4 w-4" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem asChild>
          <Link href={`/tracks/${track.id}`}>Open detail</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href={`/tracks/${track.id}/edit`}>Edit metadata</Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <TrackCardActions trackId={track.id} status={track.status} />
        <DropdownMenuSeparator />
        <DeleteTrackMenuItem trackId={track.id} trackName={track.name} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
