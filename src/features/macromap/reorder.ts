"use client";
import {
  useRef,
  useState,
  useEffect,
  type PointerEvent,
  type MouseEvent,
} from "react";

// Pointer capture supports mouse, pen and touch. Only explicit Arrange controls
// use touch-action:none; normal rack scrolling leaves ordering unchanged.
export function useReorderGesture(
  drop: (id: string, position: number) => void,
) {
  const drag = useRef<{
    id: string;
    pointerId: number;
    root: Element;
    x: number;
    y: number;
    moved: boolean;
    target: number | null;
  } | null>(null);
  const suppressClick = useRef(false);
  const [over, setOver] = useState<number | null>(null);
  useEffect(() => {
    const cancel = (event: KeyboardEvent) => {
      if (event.key === "Escape" && drag.current) {
        drag.current = null;
        suppressClick.current = true;
        setOver(null);
      }
    };
    window.addEventListener("keydown", cancel);
    return () => window.removeEventListener("keydown", cancel);
  }, []);
  function locate(e: PointerEvent<HTMLElement>) {
    const current = drag.current;
    if (!current || current.pointerId !== e.pointerId) return;
    if (Math.hypot(e.clientX - current.x, e.clientY - current.y) > 6)
      current.moved = true;
    const node = document
      .elementFromPoint(e.clientX, e.clientY)
      ?.closest<HTMLElement>("[data-mm-position]");
    current.target =
      node?.closest("[data-mm-reorder]") === current.root
        ? Number(node.dataset.mmPosition)
        : null;
    setOver(current.moved ? current.target : null);
  }
  return {
    over,
    bind: (id: string) => ({
      style: { touchAction: "none" },
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        const root = e.currentTarget.closest("[data-mm-reorder]");
        if (!root || !e.isPrimary || e.button !== 0 || drag.current) return;
        suppressClick.current = false;
        drag.current = {
          id,
          pointerId: e.pointerId,
          root,
          x: e.clientX,
          y: e.clientY,
          moved: false,
          target: null,
        };
        e.currentTarget.setPointerCapture(e.pointerId);
      },
      onPointerMove: locate,
      onPointerUp: (e: PointerEvent<HTMLElement>) => {
        if (drag.current?.pointerId !== e.pointerId) return;
        locate(e);
        const current = drag.current;
        drag.current = null;
        setOver(null);
        if (current?.moved) {
          suppressClick.current = true;
          if (current.target !== null) drop(current.id, current.target);
        }
      },
      onPointerCancel: (e: PointerEvent<HTMLElement>) => {
        if (drag.current?.pointerId !== e.pointerId) return;
        drag.current = null;
        setOver(null);
      },
      onLostPointerCapture: (e: PointerEvent<HTMLElement>) => {
        if (drag.current?.pointerId !== e.pointerId) return;
        drag.current = null;
        setOver(null);
      },
      onClickCapture: (e: MouseEvent<HTMLElement>) => {
        if (suppressClick.current) {
          suppressClick.current = false;
          e.preventDefault();
          e.stopPropagation();
        }
      },
    }),
  };
}
