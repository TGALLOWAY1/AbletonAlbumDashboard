"use client";

import * as React from "react";
import { ChevronDown, ChevronUp, LocateFixed } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  padTextColor,
  quadrantLabel,
  type RackBlockView,
} from "@/lib/pad-layout/layout";
import type { PadBind } from "@/components/pad-layout/use-pad-drag";

/**
 * All 128 Drum Rack cells, as Live draws them: 4×4 pages with the lowest note
 * at the bottom left, highest page on top, and the thin pad overview down the
 * side. Cells Push can reach right now are lit; the rest are dimmed. It is a
 * second drawing of the same document as the Push grid, so it never needs to
 * be told about an edit.
 */
export function DrumRack({
  blocks,
  selection,
  hovered,
  dragFrom,
  dragOver,
  moveFrom,
  revealNote,
  baseNote,
  bind,
  onHover,
}: {
  /** Lowest page first (as `rackView` returns them). */
  blocks: RackBlockView[];
  selection: ReadonlySet<number>;
  hovered: number | null;
  dragFrom: number | null;
  dragOver: number | null;
  moveFrom: number | null;
  /** A cell to bring into view — the pad under the pointer on Push. */
  revealNote: number | null;
  /** When this changes the rack scrolls back to what Push is showing. */
  baseNote: number;
  bind: PadBind;
  onHover: (note: number | null) => void;
}) {
  const scroller = React.useRef<HTMLDivElement>(null);
  const [showAll, setShowAll] = React.useState(false);
  const topFirst = React.useMemo(() => [...blocks].reverse(), [blocks]);

  /** Scroll inside the rack only — `scrollIntoView` would move the page too. */
  const scrollTo = React.useCallback((top: number, bottom: number, smooth: boolean) => {
    const box = scroller.current;
    if (!box) return;
    let next = box.scrollTop;
    if (top < box.scrollTop) next = top - 8;
    else if (bottom > box.scrollTop + box.clientHeight) next = bottom - box.clientHeight + 8;
    else return;
    box.scrollTo({ top: next, behavior: smooth ? "smooth" : "auto" });
  }, []);

  const offsets = React.useCallback((el: HTMLElement) => {
    const box = scroller.current!;
    const top = el.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    return { top, bottom: top + el.offsetHeight };
  }, []);

  const showWindow = React.useCallback(
    (smooth: boolean) => {
      const box = scroller.current;
      if (!box) return;
      const els = box.querySelectorAll<HTMLElement>("[data-on-push='true']");
      if (els.length === 0) return;
      const first = offsets(els[0]);
      const last = offsets(els[els.length - 1]);
      // Bottom-align the window: the low pages are where a kit starts.
      box.scrollTo({
        top: Math.max(0, Math.min(first.top - 8, last.bottom - box.clientHeight + 8)),
        behavior: smooth ? "smooth" : "auto",
      });
    },
    [offsets],
  );

  React.useEffect(() => {
    showWindow(false);
  }, [baseNote, showWindow]);

  React.useEffect(() => {
    if (revealNote === null) return;
    const el = scroller.current?.querySelector<HTMLElement>(
      `[data-rack-cell="${revealNote}"]`,
    );
    if (el) {
      const { top, bottom } = offsets(el);
      scrollTo(top, bottom, true);
    }
  }, [revealNote, offsets, scrollTo]);

  const page = (direction: 1 | -1) => {
    const box = scroller.current;
    if (!box) return;
    const block = box.querySelector<HTMLElement>("[data-rack-block]");
    const step = (block?.offsetHeight ?? 160) + 12;
    box.scrollBy({ top: -direction * step, behavior: "smooth" });
  };

  const jumpToBlock = (low: number) => {
    const el = scroller.current?.querySelector<HTMLElement>(`[data-rack-block="${low}"]`);
    if (!el) return;
    const { top, bottom } = offsets(el);
    scrollTo(top, bottom, true);
  };

  return (
    <div className="flex min-h-0 flex-col @3xl:h-full">
      <div className="flex items-center justify-between gap-2 pb-2">
        <p className="text-xs text-muted-foreground">
          <span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-sm border border-primary align-[-1px]" />
          On Push now
        </p>
        {/* Narrow, the rack is as tall as its pages and the page scrolls —
            a scroll box inside a scrolling page traps the thumb — so there
            is nothing for these to scroll. */}
        <button
          type="button"
          aria-pressed={showAll}
          onClick={() => setShowAll((v) => !v)}
          className="rounded-md border border-border px-2 py-1 text-xs text-muted-foreground outline-none hover:bg-surface-2 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring @3xl:hidden"
        >
          {showAll ? "Only what is on Push" : "Show all 128 cells"}
        </button>
        <div className="hidden items-center gap-1 @3xl:flex">
          <RackNavButton label="Scroll to higher notes" onClick={() => page(1)}>
            <ChevronUp className="h-4 w-4" />
          </RackNavButton>
          <RackNavButton label="Scroll to lower notes" onClick={() => page(-1)}>
            <ChevronDown className="h-4 w-4" />
          </RackNavButton>
          <RackNavButton label="Show the notes on Push" onClick={() => showWindow(true)}>
            <LocateFixed className="h-4 w-4" />
          </RackNavButton>
        </div>
      </div>

      <div className="flex min-h-0 gap-2 @3xl:flex-1">
        {/* Live's pad overview: every cell, four to a row, top note on top. */}
        <div
          className="hidden w-7 shrink-0 flex-col gap-px @3xl:flex"
          role="group"
          aria-label="Drum Rack overview"
        >
          {topFirst.map((block) => (
            <button
              key={block.low}
              type="button"
              onClick={() => jumpToBlock(block.low)}
              aria-label={`Show ${block.rows[block.rows.length - 1][0].noteName} to ${block.rows[0][block.rows[0].length - 1].noteName}`}
              title={`${block.rows[block.rows.length - 1][0].noteName} – ${block.rows[0][block.rows[0].length - 1].noteName}`}
              style={{ flexGrow: block.rows.length }}
              className={cn(
                "flex min-h-0 basis-0 flex-col gap-px rounded-[3px] p-px outline-none focus-visible:ring-2 focus-visible:ring-primary",
                block.rows.some((r) => r.some((c) => c.pad))
                  ? "bg-primary/70"
                  : "bg-transparent hover:bg-white/15",
              )}
            >
              {block.rows.map((row) => (
                <span key={row[0].note} className="flex min-h-0 flex-1 gap-px">
                  {row.map((cell) => (
                    <span
                      key={cell.note}
                      className="min-w-0 flex-1 rounded-[1px]"
                      style={{ backgroundColor: cell.color }}
                    />
                  ))}
                </span>
              ))}
            </button>
          ))}
        </div>

        <div
          ref={scroller}
          className="min-h-0 flex-1 space-y-3 @3xl:overflow-y-auto @3xl:overscroll-contain @3xl:pr-1"
          role="group"
          aria-label="Drum Rack cells"
        >
          {topFirst.map((block) => {
            const lowCell = block.rows[block.rows.length - 1][0];
            const highRow = block.rows[0];
            const highCell = highRow[highRow.length - 1];
            return (
              <section
                key={block.low}
                data-rack-block={block.low}
                data-on-push={block.onPush}
                className={cn(
                  "rounded-lg p-1.5",
                  !showAll && !block.rows.some((r) => r.some((c) => c.pad)) && "hidden @3xl:block",
                  block.onPush
                    ? "bg-white/[0.05] ring-1 ring-primary/60"
                    : "bg-white/[0.02] ring-1 ring-white/[0.06]",
                )}
              >
                <header className="flex items-baseline justify-between px-0.5 pb-1 text-[11px] leading-none">
                  <span className="font-mono text-foreground/80">
                    {lowCell.noteName} – {highCell.noteName}
                  </span>
                  {block.onPush && lowCell.pad && (
                    <span className="font-medium text-primary">
                      Push {quadrantLabel(lowCell.pad)}
                    </span>
                  )}
                </header>
                <div className="grid grid-cols-4 gap-1">
                  {block.rows.flat().map((cell) => {
                    const selected = selection.has(cell.note);
                    const assigned = cell.assignment !== null;
                    const name = cell.assignment?.name ?? "";
                    return (
                      <button
                        key={cell.note}
                        type="button"
                        data-pad-note={cell.note}
                        data-rack-cell={cell.note}
                        aria-pressed={selected}
                        aria-label={`Drum Rack cell ${cell.noteName}: ${name || "unassigned"}${cell.pad ? "" : ", not on Push at this range"}`}
                        title={`${name || "Unassigned"} · ${cell.noteName}${cell.pad ? "" : " · not on Push at this range"}`}
                        {...bind(cell.note)}
                        onPointerEnter={(e) => e.pointerType === "mouse" && onHover(cell.note)}
                        onPointerLeave={() => onHover(null)}
                        className={cn(
                          "flex h-10 min-w-0 touch-manipulation select-none [-webkit-touch-callout:none] flex-col justify-between overflow-hidden rounded-[5px] px-1 py-[3px] text-left outline-none transition-[opacity,box-shadow] focus-visible:ring-2 focus-visible:ring-white",
                          !assigned && "border border-white/[0.07]",
                          !cell.pad && "opacity-45 hover:opacity-90",
                          selected && "opacity-100 ring-2 ring-white",
                          !selected && hovered === cell.note && "opacity-100 ring-2 ring-primary",
                          dragFrom === cell.note && "opacity-30",
                          dragOver === cell.note && dragFrom !== cell.note && "opacity-100 ring-2 ring-primary",
                          moveFrom === cell.note && "animate-pulse opacity-100 ring-2 ring-primary",
                        )}
                        style={{
                          backgroundColor: cell.color,
                          color: padTextColor(cell.color),
                        }}
                      >
                        <span className="truncate text-[10.5px] font-semibold leading-tight">
                          {name || " "}
                        </span>
                        <span
                          className={cn(
                            "font-mono text-[10px] leading-none",
                            assigned ? "opacity-75" : "text-white/45",
                          )}
                        >
                          {cell.noteName}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function RackNavButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border text-muted-foreground outline-none hover:bg-surface-2 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
    >
      {children}
    </button>
  );
}
