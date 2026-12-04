"use client";

import * as React from "react";
import { ClipboardPaste, Copy, Eraser, Move, Scissors } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  MAX_PAD_NAME_LENGTH,
  PAD_CATEGORIES,
  PAD_COLOR_SWATCHES,
  UNASSIGNED_COLOR,
  padColor,
  quadrantLabel,
  type PadCategory,
  type PadLayoutDoc,
} from "@/lib/pad-layout/layout";
import { GRID_ROWS, midiNoteName, noteToPad } from "@/lib/pad-layout/mapping";

/**
 * Edits whatever is selected — one cell or many, picked in either view. With
 * nothing selected it is the legend: the eight colours and how many cells
 * wear each.
 */
export function PadInspector({
  doc,
  selection,
  canPaste,
  nameInputRef,
  onRename,
  onCategory,
  onColor,
  onMove,
  onCopy,
  onCut,
  onPaste,
  onClear,
  onShowOnPush,
}: {
  doc: PadLayoutDoc;
  selection: number[];
  canPaste: boolean;
  nameInputRef: React.RefObject<HTMLInputElement | null>;
  onRename: (name: string) => void;
  onCategory: (category: PadCategory) => void;
  onColor: (color: string | null) => void;
  onMove: () => void;
  onCopy: () => void;
  onCut: () => void;
  onPaste: () => void;
  onClear: () => void;
  onShowOnPush: (note: number) => void;
}) {
  const assignments = selection.map((note) => doc.pads[note] ?? null);
  const first = assignments[0] ?? null;
  const single = selection.length === 1 ? selection[0] : null;
  const shared = <T,>(pick: (i: number) => T): T | undefined => {
    const value = pick(0);
    return selection.every((_, i) => pick(i) === value) ? value : undefined;
  };
  const sharedName = shared((i) => assignments[i]?.name ?? "") ?? "";
  const sharedCategory = shared((i) => assignments[i]?.category ?? "none");
  const sharedColor = shared((i) => padColor(assignments[i]));
  const anyAssigned = assignments.some(Boolean);
  const hasOverride = assignments.some((a) => a?.color);

  if (selection.length === 0) {
    const counts = new Map<PadCategory, number>();
    for (const a of Object.values(doc.pads)) {
      counts.set(a.category, (counts.get(a.category) ?? 0) + 1);
    }
    const assigned = Object.keys(doc.pads).length;
    return (
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">
          <span className="pointer-coarse:hidden">
            Select a pad to name and colour it. Double-click to rename, drag
            one pad onto another to swap them, Shift- or ⌘-click to select
            several.
          </span>
          <span className="hidden pointer-coarse:inline">
            Tap a pad to name and colour it here. To move one, hold it until
            it lifts and drag it — or tap it, then Move, then where it goes.
          </span>
        </p>
        <ul className="space-y-1.5 text-sm">
          {PAD_CATEGORIES.map((c) => (
            <li key={c.key} className="flex items-center gap-2">
              <span className="h-3.5 w-3.5 shrink-0 rounded-[3px]" style={{ backgroundColor: c.color }} />
              <span className="min-w-0 flex-1 truncate">{c.label}</span>
              <span className="font-mono text-xs text-muted-foreground">{counts.get(c.key) ?? 0}</span>
            </li>
          ))}
          <li className="flex items-center gap-2">
            <span
              className="h-3.5 w-3.5 shrink-0 rounded-[3px] border border-white/15"
              style={{ backgroundColor: UNASSIGNED_COLOR }}
            />
            <span className="min-w-0 flex-1 truncate">Unassigned</span>
            <span className="font-mono text-xs text-muted-foreground">{128 - assigned}</span>
          </li>
        </ul>
      </div>
    );
  }

  const pad = single !== null ? noteToPad(single, doc.baseNote) : null;

  return (
    <div className="space-y-4">
      {single !== null ? (
        <div>
          <p className="font-mono text-lg font-semibold leading-tight">
            {midiNoteName(single)}
          </p>
          {pad ? (
            <p className="mt-1 text-xs text-muted-foreground">
              Push {quadrantLabel(pad)} · row {GRID_ROWS - pad.row} from the bottom, pad {pad.col + 1}
            </p>
          ) : (
            <p className="mt-1 text-xs text-muted-foreground">
              Not on Push at this range.{" "}
              <button
                type="button"
                className="font-medium text-primary underline-offset-2 hover:underline"
                onClick={() => onShowOnPush(single)}
              >
                Show it
              </button>
            </p>
          )}
        </div>
      ) : (
        <p className="text-sm font-semibold">{selection.length} cells selected</p>
      )}

      <div className="space-y-1.5">
        <label htmlFor="pad-name" className="text-xs font-medium text-muted-foreground">
          {single !== null ? "Instrument" : "Instrument (all selected)"}
        </label>
        {/* Keyed so the field follows the selection and outside edits (undo,
            a rename on the pad) without an effect copying props to state. */}
        <Input
          key={`${selection.join(",")}:${sharedName}`}
          id="pad-name"
          ref={nameInputRef}
          defaultValue={sharedName}
          maxLength={MAX_PAD_NAME_LENGTH}
          placeholder={first ? "" : "e.g. Kick"}
          onBlur={(e) => {
            if (e.currentTarget.value.trim() !== sharedName) onRename(e.currentTarget.value);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
            if (e.key === "Escape") {
              e.currentTarget.value = sharedName;
              e.currentTarget.blur();
            }
          }}
        />
      </div>

      {/* Above the pickers: on a phone these are what a tap on a pad is
          usually followed by, and they should not need a scroll. */}
      <div className="grid grid-cols-2 gap-1.5">
        <Button
          variant="outline"
          size="sm"
          className="col-span-2"
          onClick={onMove}
          disabled={single === null || !anyAssigned}
        >
          <Move className="h-3.5 w-3.5" /> Move to another pad
        </Button>
        <Button variant="outline" size="sm" onClick={onCopy} disabled={!anyAssigned}>
          <Copy className="h-3.5 w-3.5" /> Copy
        </Button>
        <Button variant="outline" size="sm" onClick={onPaste} disabled={!canPaste}>
          <ClipboardPaste className="h-3.5 w-3.5" /> Paste
        </Button>
        <Button variant="outline" size="sm" onClick={onCut} disabled={!anyAssigned}>
          <Scissors className="h-3.5 w-3.5" /> Cut
        </Button>
        <Button variant="outline" size="sm" onClick={onClear} disabled={!anyAssigned}>
          <Eraser className="h-3.5 w-3.5" /> Clear
        </Button>
      </div>

      <fieldset className="space-y-1.5">
        <legend className="text-xs font-medium text-muted-foreground">Category</legend>
        <div className="grid grid-cols-2 gap-1.5">
          {[...PAD_CATEGORIES, { key: "none" as const, label: "Unassigned", color: UNASSIGNED_COLOR }].map((c) => (
            <button
              key={c.key}
              type="button"
              aria-pressed={sharedCategory === c.key}
              onClick={() => onCategory(c.key)}
              className={cn(
                "flex min-w-0 items-center gap-1.5 rounded-md border px-2 py-1.5 text-left text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring",
                sharedCategory === c.key
                  ? "border-foreground bg-surface-2 text-foreground"
                  : "border-border text-muted-foreground hover:bg-surface-2 hover:text-foreground",
              )}
            >
              <span
                className="h-3 w-3 shrink-0 rounded-[3px] border border-white/15"
                style={{ backgroundColor: c.color }}
              />
              <span className="truncate">{c.label}</span>
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset className="space-y-1.5">
        <legend className="text-xs font-medium text-muted-foreground">Colour</legend>
        <div className="grid grid-cols-8 gap-1.5">
          {PAD_COLOR_SWATCHES.map((s) => (
            <button
              key={s.color}
              type="button"
              aria-label={s.name}
              title={s.name}
              aria-pressed={sharedColor === s.color}
              onClick={() => onColor(s.color)}
              className={cn(
                "aspect-square rounded-md border border-white/15 outline-none focus-visible:ring-2 focus-visible:ring-ring",
                sharedColor === s.color && "ring-2 ring-white ring-offset-2 ring-offset-[#1c1b1b]",
              )}
              style={{ backgroundColor: s.color }}
            />
          ))}
        </div>
        {hasOverride && (
          <button
            type="button"
            className="text-xs font-medium text-primary underline-offset-2 hover:underline"
            onClick={() => onColor(null)}
          >
            Use the category colour
          </button>
        )}
      </fieldset>

    </div>
  );
}
