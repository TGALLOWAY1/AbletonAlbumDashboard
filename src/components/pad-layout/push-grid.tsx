"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import {
  MAX_PAD_NAME_LENGTH,
  padTextColor,
  type PushPad,
} from "@/lib/pad-layout/layout";
import type { PadBind } from "@/components/pad-layout/use-pad-drag";

/**
 * Push's 8×8 grid in 64 Pads mode, drawn as its four quadrants — each one is
 * a 4×4 page of the Drum Rack, which is the whole point of the picture. The
 * pad look (rounded, colour-filled, name over a mono note line) is ported
 * from PushFlow's `PadGrid`.
 */
export function PushGrid({
  grid,
  selection,
  hovered,
  dragFrom,
  dragOver,
  moveFrom,
  showLabels,
  renaming,
  bind,
  onHover,
  onRename,
  onCancelRename,
}: {
  grid: PushPad[][];
  selection: ReadonlySet<number>;
  hovered: number | null;
  dragFrom: number | null;
  dragOver: number | null;
  /** The pad waiting for a destination in tap-to-move, if any. */
  moveFrom: number | null;
  showLabels: boolean;
  renaming: number | null;
  bind: PadBind;
  onHover: (note: number | null) => void;
  onRename: (note: number, name: string) => void;
  onCancelRename: () => void;
}) {
  const quadrants = [0, 1].flatMap((qRow) =>
    [0, 1].map((qCol) => ({
      key: `${qRow}-${qCol}`,
      pads: grid
        .slice(qRow * 4, qRow * 4 + 4)
        .flatMap((row) => row.slice(qCol * 4, qCol * 4 + 4)),
      rowStart: qRow * 4,
      colStart: qCol * 4,
    })),
  );

  return (
    <div
      role="grid"
      aria-label="Push 64 Pads layout"
      className="@container mx-auto grid aspect-square w-full max-w-[46rem] grid-cols-2 grid-rows-2 gap-[2.4%]"
    >
      {quadrants.map((q) => (
        <div
          key={q.key}
          role="presentation"
          className="grid grid-cols-4 grid-rows-4 gap-[3.2%] rounded-xl bg-white/[0.035] p-[3.2%] ring-1 ring-white/[0.06]"
        >
          {q.pads.map((pad, i) => {
            const row = q.rowStart + Math.floor(i / 4);
            const col = q.colStart + (i % 4);
            if (!pad) {
              return (
                <div
                  key={`${row}-${col}`}
                  role="gridcell"
                  aria-label="No Drum Rack cell behind this pad at this range"
                  title="No Drum Rack cell behind this pad at this range"
                  className="rounded-lg border border-dashed border-white/10 bg-black/30"
                />
              );
            }
            const assigned = pad.assignment !== null;
            const selected = selection.has(pad.note);
            const text = padTextColor(pad.color);
            const name = pad.assignment?.name ?? "";
            return (
              <div key={pad.note} role="gridcell" className="relative min-h-0 min-w-0">
                <button
                  type="button"
                  data-pad-note={pad.note}
                  data-push-pad={pad.note}
                  aria-pressed={selected}
                  aria-label={`${name || "Unassigned"}, ${pad.noteName}`}
                  title={`${name || "Unassigned"} · ${pad.noteName}`}
                  tabIndex={selected || (selection.size === 0 && row === 7 && col === 0) ? 0 : -1}
                  {...bind(pad.note)}
                  onPointerEnter={(e) => e.pointerType === "mouse" && onHover(pad.note)}
                  onPointerLeave={() => onHover(null)}
                  onFocus={() => onHover(pad.note)}
                  onBlur={() => onHover(null)}
                  className={cn(
                    "flex h-full w-full touch-manipulation select-none [-webkit-touch-callout:none] pointer-fine:touch-none flex-col justify-between overflow-hidden rounded-lg p-[7%] text-left transition-[transform,box-shadow,opacity] duration-100",
                    "outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#131313]",
                    assigned
                      ? "shadow-[inset_0_-3px_0_rgba(0,0,0,0.22),inset_0_1px_0_rgba(255,255,255,0.35)]"
                      : "border border-white/[0.07]",
                    selected && "ring-2 ring-white ring-offset-2 ring-offset-[#131313]",
                    !selected && hovered === pad.note && "ring-2 ring-primary/80",
                    dragFrom === pad.note && "opacity-40",
                    dragOver === pad.note && dragFrom !== pad.note && "scale-[1.06] ring-2 ring-primary",
                    moveFrom === pad.note && "animate-pulse ring-2 ring-primary",
                  )}
                  style={{ backgroundColor: pad.color, color: text }}
                >
                  <span
                    className={cn(
                      "line-clamp-2 text-[clamp(10px,2.4cqw,16px)] font-semibold leading-[1.15] wrap-anywhere",
                      !assigned && "opacity-0",
                    )}
                  >
                    {name || " "}
                  </span>
                  {showLabels && (
                    <span
                      className={cn(
                        "font-mono text-[clamp(10px,2.1cqw,13px)] leading-none",
                        assigned ? "opacity-80" : "text-white/60",
                      )}
                    >
                      {pad.noteName}
                    </span>
                  )}
                </button>
                {renaming === pad.note && (
                  <RenameField
                    initial={name}
                    label={`Name for ${pad.noteName}`}
                    onCommit={(value) => onRename(pad.note, value)}
                    onCancel={onCancelRename}
                  />
                )}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function RenameField({
  initial,
  label,
  onCommit,
  onCancel,
}: {
  initial: string;
  label: string;
  onCommit: (value: string) => void;
  onCancel: () => void;
}) {
  const done = React.useRef(false);
  return (
    <input
      autoFocus
      aria-label={label}
      defaultValue={initial}
      maxLength={MAX_PAD_NAME_LENGTH}
      onFocus={(e) => e.currentTarget.select()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") {
          done.current = true;
          onCommit(e.currentTarget.value);
        } else if (e.key === "Escape") {
          done.current = true;
          onCancel();
        }
      }}
      onBlur={(e) => {
        if (!done.current) onCommit(e.currentTarget.value);
      }}
      className="absolute inset-x-0 top-1/2 z-10 w-full -translate-y-1/2 rounded-md border border-primary bg-[#0e0e0e] px-1.5 py-1 text-sm text-white shadow-lg outline-none"
    />
  );
}
