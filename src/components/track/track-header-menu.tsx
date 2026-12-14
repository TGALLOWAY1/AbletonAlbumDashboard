"use client";

import { useOptimistic, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { MoreHorizontal, Pencil, Pin, PinOff, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SessionFormDialog } from "@/components/sessions/session-form-dialog";
import { useToast } from "@/components/toast";
import { setTrackPinned } from "@/app/actions/tracks";
import { MAX_PINNED_TRACKS, type SessionTypeRow } from "@/lib/types";

/**
 * The phone header's overflow menu: the things you do to a track now and
 * then, so they do not each hold a row of the first screen.
 *
 * The desktop header has the width to keep Pin and "Log past session" as
 * buttons; on a phone they, the album picker and the edit link were a whole
 * extra row above the tabs. Same actions, same server calls — only where
 * they sit differs, which is what `variant` is allowed to change.
 *
 * It renders its own trigger (see CLAUDE.md: a trigger passed in from a
 * server component through Radix's Slot is left out of the server's HTML).
 * The session dialog is a sibling of the menu, not a child of it: the menu's
 * content unmounts when it closes, and would take the dialog with it.
 */
export function TrackHeaderMenu({
  trackId,
  trackName,
  pinned,
  canPin,
  sessionTypes,
}: {
  trackId: string;
  trackName: string;
  pinned: boolean;
  /** Finished and archived tracks cannot be pinned, so it is not offered. */
  canPin: boolean;
  sessionTypes: SessionTypeRow[];
}) {
  const [optimisticPinned, setOptimisticPinned] = useOptimistic(pinned);
  const [pending, startTransition] = useTransition();
  const [logOpen, setLogOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const { toast } = useToast();

  const togglePin = () => {
    const next = !optimisticPinned;
    startTransition(async () => {
      setOptimisticPinned(next);
      const { error } = await setTrackPinned(trackId, next);
      // The menu has closed by now, so the toast is the only confirmation.
      toast(
        error ??
          (next ? "Pinned to the dashboard" : "Unpinned from the dashboard"),
      );
    });
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            ref={triggerRef}
            variant="outline"
            size="icon"
            className="h-11 w-11 shrink-0"
            aria-label={`More for ${trackName}`}
          >
            <MoreHorizontal className="h-4 w-4" aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-56">
          <DropdownMenuItem asChild className="min-h-11">
            <Link href={`/tracks/${trackId}/edit`}>
              <Pencil className="h-4 w-4" aria-hidden />
              Edit details and album
            </Link>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          {canPin && (
            <DropdownMenuItem
              className="min-h-11"
              disabled={pending}
              onSelect={togglePin}
            >
              {optimisticPinned ? (
                <PinOff className="h-4 w-4" aria-hidden />
              ) : (
                <Pin className="h-4 w-4" aria-hidden />
              )}
              {optimisticPinned
                ? "Unpin from the dashboard"
                : `Pin to the dashboard (up to ${MAX_PINNED_TRACKS})`}
            </DropdownMenuItem>
          )}
          <DropdownMenuItem
            className="min-h-11"
            onSelect={() => setLogOpen(true)}
          >
            <Plus className="h-4 w-4" aria-hidden />
            Log past session
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <SessionFormDialog
        open={logOpen}
        onOpenChange={setLogOpen}
        tracks={[]}
        sessionTypes={sessionTypes}
        fixedTrackId={trackId}
        // The menu item that opened it is gone by the time it closes.
        returnFocusTo={() => triggerRef.current}
      />
    </>
  );
}
