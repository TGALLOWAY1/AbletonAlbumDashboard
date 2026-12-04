"use client";

import * as React from "react";

/**
 * Press, drag and drop for pad cells, on Pointer Events so mouse, pen and
 * touch share one path (the reason `TrackTodoList` and the dashboard grid use
 * them). A press that never travels is a click; one that does picks the cell
 * up, and the cell under the pointer on release — in either view, anything
 * carrying `data-pad-note` — is where it is dropped.
 */

export type PadDrag = { from: number; over: number | null; x: number; y: number };

export type PadPressModifiers = { toggle: boolean; range: boolean };

const DRAG_THRESHOLD = 6;

function noteAt(x: number, y: number): number | null {
  const el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-pad-note]");
  if (!el) return null;
  const note = Number(el.dataset.padNote);
  return Number.isInteger(note) ? note : null;
}

export function usePadDrag(options: {
  onPress: (note: number, modifiers: PadPressModifiers) => void;
  onDrop: (from: number, to: number) => void;
}) {
  const [drag, setDrag] = React.useState<PadDrag | null>(null);
  const press = React.useRef<{
    note: number;
    pointerId: number;
    x: number;
    y: number;
    dragging: boolean;
  } | null>(null);

  const bind = React.useCallback(
    (note: number, opts?: { mouseOnly?: boolean }) => ({
      onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
        if (e.button !== 0) return;
        press.current = {
          note,
          pointerId: e.pointerId,
          x: e.clientX,
          y: e.clientY,
          dragging: false,
        };
        // A touch on a rack cell has to be free to scroll the rack.
        if (!(opts?.mouseOnly && e.pointerType !== "mouse")) {
          e.currentTarget.setPointerCapture(e.pointerId);
        }
      },
      onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
        const p = press.current;
        if (!p || p.pointerId !== e.pointerId) return;
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
        if (
          !p.dragging &&
          Math.hypot(e.clientX - p.x, e.clientY - p.y) < DRAG_THRESHOLD
        ) {
          return;
        }
        p.dragging = true;
        setDrag({
          from: p.note,
          over: noteAt(e.clientX, e.clientY),
          x: e.clientX,
          y: e.clientY,
        });
      },
      onPointerUp: (e: React.PointerEvent<HTMLElement>) => {
        const p = press.current;
        if (!p || p.pointerId !== e.pointerId) return;
        press.current = null;
        if (p.dragging) {
          const to = noteAt(e.clientX, e.clientY);
          setDrag(null);
          if (to !== null && to !== p.note) options.onDrop(p.note, to);
          return;
        }
        options.onPress(p.note, {
          toggle: e.metaKey || e.ctrlKey,
          range: e.shiftKey,
        });
      },
      onPointerCancel: () => {
        press.current = null;
        setDrag(null);
      },
      // Enter or Space on a focused cell: a click no pointer produced.
      onClick: (e: React.MouseEvent<HTMLElement>) => {
        if (e.detail === 0) {
          options.onPress(note, { toggle: e.metaKey || e.ctrlKey, range: e.shiftKey });
        }
      },
    }),
    [options],
  );

  return { drag, bind };
}

export type PadBind = ReturnType<typeof usePadDrag>["bind"];
