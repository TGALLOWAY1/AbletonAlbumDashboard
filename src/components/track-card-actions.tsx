"use client";

import Link from "next/link";
import { useTransition } from "react";
import { setTrackStatus } from "@/app/actions/tracks";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { useToast } from "@/components/toast";
import { finishHref } from "@/lib/track-links";

export function TrackCardActions({
  trackId,
  status,
}: {
  trackId: string;
  status: string;
}) {
  const [pending, start] = useTransition();
  const { toast } = useToast();

  const run = (next: string) => {
    start(async () => {
      try {
        await setTrackStatus(trackId, next);
      } catch (e) {
        toast((e as Error).message);
      }
    });
  };

  return (
    <>
      {/* Album lives in the metadata editor — link there instead of
          duplicating the album select in the dropdown. */}
      <DropdownMenuItem asChild>
        <Link href={`/tracks/${trackId}/edit`}>Change album…</Link>
      </DropdownMenuItem>
      {/* Finishing has one door: the finish line, where the export is
          confirmed. A menu item that flipped the status would skip that. */}
      {status !== "completed" && (
        <DropdownMenuItem asChild>
          <Link href={finishHref(trackId)}>Finish this song…</Link>
        </DropdownMenuItem>
      )}
      {status !== "backlog" && (
        <DropdownMenuItem
          disabled={pending}
          onSelect={(e) => {
            e.preventDefault();
            run("backlog");
          }}
        >
          Move to backlog
        </DropdownMenuItem>
      )}
      {status !== "active" && (
        <DropdownMenuItem
          disabled={pending}
          onSelect={(e) => {
            e.preventDefault();
            run("active");
          }}
        >
          Activate
        </DropdownMenuItem>
      )}
      {status !== "archived" && (
        <DropdownMenuItem
          disabled={pending}
          onSelect={(e) => {
            e.preventDefault();
            run("archived");
          }}
        >
          Archive
        </DropdownMenuItem>
      )}
    </>
  );
}
