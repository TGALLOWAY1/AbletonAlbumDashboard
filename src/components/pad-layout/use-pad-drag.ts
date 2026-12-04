"use client";

import * as React from "react";

/**
 * Press, double-press, drag and drop for pad cells, on Pointer Events so
 * mouse, pen and touch share one path (the reason `TrackTodoList` and the
 * dashboard grid use them).
 *
 * The two kinds of pointer pick a cell up differently, because a finger has
 * a second job:
 *
 *   mouse, pen   a press that travels a few pixels is a drag.
 *   touch        a press that travels is a SCROLL — the grid is most of a
 *                phone's screen and must not trap the page. Holding still for
 *                a moment picks the pad up instead (the home-screen gesture),
 *                and from then on the page is held still under the finger.
 *
 * Either way, the cell under the pointer on release — in either view,
 * anything carrying `data-pad-note` — is where it is dropped.
 *
 * A second press on the same cell soon after the first is a double press.
 * It is detected here rather than left to `dblclick`, which a touch screen
 * does not reliably fire (and which iOS would rather spend on zooming).
 */

export type PadDrag = { from: number; over: number | null; x: number; y: number };

export type PadPressModifiers = { toggle: boolean; range: boolean };

const DRAG_THRESHOLD = 6;
/** How far a finger may wander and still be "holding still". */
const HOLD_SLOP = 10;
const HOLD_MS = 350;
const DOUBLE_PRESS_MS = 400;

function noteAt(x: number, y: number): number | null {
  const el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-pad-note]");
  if (!el) return null;
  const note = Number(el.dataset.padNote);
  return Number.isInteger(note) ? note : null;
}

const preventScroll = (e: TouchEvent) => {
  if (e.cancelable) e.preventDefault();
};

export function usePadDrag(options: {
  onPress: (note: number, modifiers: PadPressModifiers) => void;
  onDoublePress: (note: number) => void;
  onDrop: (from: number, to: number) => void;
}) {
  const [drag, setDrag] = React.useState<PadDrag | null>(null);
  const press = React.useRef<{
    note: number;
    pointerId: number;
    touch: boolean;
    x: number;
    y: number;
    dragging: boolean;
    hold: ReturnType<typeof setTimeout> | null;
  } | null>(null);
  const lastPress = React.useRef<{ note: number; at: number } | null>(null);
  const droppedAt = React.useRef(-Infinity);

  const end = React.useCallback(() => {
    const p = press.current;
    if (p?.hold) clearTimeout(p.hold);
    press.current = null;
    document.removeEventListener("touchmove", preventScroll);
    setDrag(null);
  }, []);

  // A drag in progress when the component goes away must not leave the page
  // unable to scroll.
  React.useEffect(() => end, [end]);

  const bind = React.useCallback(
    (note: number) => ({
      onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
        if (e.button !== 0) return;
        const touch = e.pointerType === "touch";
        const p = {
          note,
          pointerId: e.pointerId,
          touch,
          x: e.clientX,
          y: e.clientY,
          dragging: false,
          hold: null as ReturnType<typeof setTimeout> | null,
        };
        press.current = p;
        if (touch) {
          p.hold = setTimeout(() => {
            if (press.current !== p) return;
            p.dragging = true;
            // From here the finger moves the pad, not the page. The listener
            // must be non-passive to be allowed to say so.
            document.addEventListener("touchmove", preventScroll, { passive: false });
            navigator.vibrate?.(10);
            setDrag({ from: note, over: note, x: p.x, y: p.y });
          }, HOLD_MS);
        } else {
          e.currentTarget.setPointerCapture(e.pointerId);
        }
      },
      onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
        const p = press.current;
        if (!p || p.pointerId !== e.pointerId) return;
        const travelled = Math.hypot(e.clientX - p.x, e.clientY - p.y);
        if (!p.dragging) {
          if (p.touch) {
            // Moved before the hold completed: this is a scroll, not ours.
            if (travelled > HOLD_SLOP) end();
            return;
          }
          if (travelled < DRAG_THRESHOLD) return;
          p.dragging = true;
        }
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
        const dragging = p.dragging;
        end();
        if (!dragging) return; // a press: the click that follows handles it
        lastPress.current = null;
        droppedAt.current = e.timeStamp;
        const to = noteAt(e.clientX, e.clientY);
        if (to !== null && to !== p.note) options.onDrop(p.note, to);
      },
      onPointerCancel: end,
      // A long press on Android opens a context menu over the pad being held.
      onContextMenu: (e: React.MouseEvent<HTMLElement>) => {
        if (press.current?.touch) e.preventDefault();
      },
      // Presses are handled on `click`, not `pointerup`: a touch is followed
      // by a compatibility mousedown that moves focus to the cell, which
      // would take it straight back from a field a double press focused.
      // `click` comes after that, is still a user gesture (so iOS raises the
      // keyboard), and is also what Enter and Space on a focused cell fire.
      onClick: (e: React.MouseEvent<HTMLElement>) => {
        // The click a mouse emits at the end of a drag is not a press.
        if (e.timeStamp - droppedAt.current < 50) return;
        const modified = e.metaKey || e.ctrlKey || e.shiftKey;
        const last = lastPress.current;
        if (
          !modified &&
          e.detail !== 0 &&
          last &&
          last.note === note &&
          e.timeStamp - last.at < DOUBLE_PRESS_MS
        ) {
          lastPress.current = null;
          options.onDoublePress(note);
          return;
        }
        lastPress.current = { note, at: e.timeStamp };
        options.onPress(note, { toggle: e.metaKey || e.ctrlKey, range: e.shiftKey });
      },
    }),
    [options, end],
  );

  return { drag, bind };
}

export type PadBind = ReturnType<typeof usePadDrag>["bind"];
