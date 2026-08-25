"use client";

import { useState, useTransition, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowUpToLine, GripVertical } from "lucide-react";
import { reorderTracks } from "@/app/actions/tracks";
import { Button } from "@/components/ui/button";
import type { TrackStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

type ReorderableTrack = {
  id: string;
  name: string;
  card: ReactNode;
};

export function ReorderableTrackList({
  tracks: initialTracks,
  status,
}: {
  tracks: ReorderableTrack[];
  status: TrackStatus;
}) {
  const [tracks, setTracks] = useState(initialTracks);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTargetId, setDropTargetId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function moveTrack(trackId: string, targetIndex: number) {
    const sourceIndex = tracks.findIndex((track) => track.id === trackId);
    if (sourceIndex < 0) return;

    const boundedTarget = Math.max(0, Math.min(targetIndex, tracks.length - 1));
    if (sourceIndex === boundedTarget) return;

    const previousTracks = tracks;
    const nextTracks = [...tracks];
    const [movedTrack] = nextTracks.splice(sourceIndex, 1);
    nextTracks.splice(boundedTarget, 0, movedTrack);
    setTracks(nextTracks);
    setError(null);

    startTransition(async () => {
      try {
        await reorderTracks(
          status,
          nextTracks.map((track) => track.id),
        );
      } catch {
        setTracks(previousTracks);
        setError("Could not save the new order. Please try again.");
      }
    });
  }

  return (
    <div className="flex flex-col gap-3">
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}

      {tracks.map((track, index) => (
        <div
          key={track.id}
          onDragOver={(event) => {
            if (!draggingId || draggingId === track.id) return;
            event.preventDefault();
            setDropTargetId(track.id);
          }}
          onDragLeave={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node)) {
              setDropTargetId(null);
            }
          }}
          onDrop={(event) => {
            event.preventDefault();
            if (draggingId) moveTrack(draggingId, index);
            setDraggingId(null);
            setDropTargetId(null);
          }}
          className={cn(
            "flex items-stretch gap-2 rounded-lg transition-all",
            draggingId === track.id && "opacity-50",
            dropTargetId === track.id &&
              "ring-2 ring-primary ring-offset-2 ring-offset-background",
          )}
        >
          <div className="flex w-9 shrink-0 flex-col items-center justify-center gap-1 rounded-lg border border-border bg-surface px-1 py-2 shadow-sm">
            <button
              type="button"
              draggable={!isPending}
              onDragStart={(event) => {
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData("text/plain", track.id);
                setDraggingId(track.id);
              }}
              onDragEnd={() => {
                setDraggingId(null);
                setDropTargetId(null);
              }}
              className="hidden cursor-grab touch-none rounded p-1 text-muted-foreground hover:bg-surface-2 hover:text-foreground active:cursor-grabbing sm:block"
              aria-label={`Drag ${track.name} to reorder`}
              title="Drag to reorder"
            >
              <GripVertical className="h-4 w-4" />
            </button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => moveTrack(track.id, 0)}
              disabled={isPending || index === 0}
              aria-label={`Move ${track.name} to top priority`}
              title="Move to top priority"
            >
              <ArrowUpToLine className="h-3.5 w-3.5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => moveTrack(track.id, index - 1)}
              disabled={isPending || index === 0}
              aria-label={`Move ${track.name} up`}
              title="Move up"
            >
              <ArrowUp className="h-3.5 w-3.5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              onClick={() => moveTrack(track.id, index + 1)}
              disabled={isPending || index === tracks.length - 1}
              aria-label={`Move ${track.name} down`}
              title="Move down"
            >
              <ArrowDown className="h-3.5 w-3.5" />
            </Button>
          </div>

          <div className="min-w-0 flex-1">
            {track.card}
          </div>
        </div>
      ))}
    </div>
  );
}
