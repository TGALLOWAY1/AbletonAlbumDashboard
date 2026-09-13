"use client";
import {
  type ButtonHTMLAttributes,
  type ReactNode,
  useEffect,
  useRef,
} from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { type Rack } from "./model";
import { useReorderGesture } from "./reorder";
export function Action({
  children,
  primary,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      className={`mm-action ${primary ? "mm-primary" : ""} ${props.className ?? ""}`}
    >
      {children}
    </button>
  );
}
export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="mm-field">
      <span>{label}</span>
      {children}
    </label>
  );
}
// Keep one history entry across selector → add effect → mapping editor transitions.
const modalClosers = new Map<symbol, () => void>();
let historyEntry = false;
let historyTimer: ReturnType<typeof setTimeout> | undefined;
function closeFromHistory() {
  historyEntry = false;
  [...modalClosers.values()].at(-1)?.();
}
export function Modal({
  title,
  description,
  children,
  close,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  close: () => void;
}) {
  const closeRef = useRef(close);
  const launcher = useRef<HTMLElement | null>(null);
  useEffect(() => {
    closeRef.current = close;
  }, [close]);
  useEffect(() => {
    const token = Symbol();
    clearTimeout(historyTimer);
    modalClosers.set(token, () => closeRef.current());
    window.removeEventListener("popstate", closeFromHistory);
    window.addEventListener("popstate", closeFromHistory);
    historyTimer = setTimeout(() => {
      if (!historyEntry && modalClosers.size) {
        window.history.pushState(
          { ...window.history.state, macroMapEditor: true },
          "",
          window.location.href,
        );
        historyEntry = true;
      }
    }, 0);
    return () => {
      modalClosers.delete(token);
      clearTimeout(historyTimer);
      historyTimer = setTimeout(() => {
        if (!modalClosers.size) {
          window.removeEventListener("popstate", closeFromHistory);
          if (historyEntry && window.history.state?.macroMapEditor)
            window.history.back();
          historyEntry = false;
        }
      }, 0);
    };
  }, []);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent
        className="mm mm-modal"
        onOpenAutoFocus={() => {
          launcher.current =
            document.activeElement instanceof HTMLElement
              ? document.activeElement
              : null;
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          queueMicrotask(() => {
            if (document.querySelector('[role="dialog"]')) return;
            const target = launcher.current?.isConnected
              ? launcher.current
              : document.querySelector<HTMLElement>(
                  ".mm button:not(:disabled)",
                );
            target?.focus();
          });
        }}
      >
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>
          {description ?? "Changes are saved in this browser."}
        </DialogDescription>
        {children}
      </DialogContent>
    </Dialog>
  );
}
export function Knob({
  value,
  large = false,
}: {
  value: number;
  large?: boolean;
}) {
  const a = ((-135 + value * 270) * Math.PI) / 180;
  return (
    <svg
      viewBox="0 0 64 64"
      className={large ? "mm-knob mm-knob-large" : "mm-knob"}
      aria-hidden="true"
    >
      <circle
        cx="32"
        cy="32"
        r="23"
        fill="none"
        stroke="var(--mm-border)"
        strokeWidth="4"
        strokeDasharray="108.4 144.6"
        transform="rotate(135 32 32)"
      />
      <circle
        cx="32"
        cy="32"
        r="23"
        fill="none"
        stroke="var(--mm-accent)"
        strokeWidth="4"
        strokeDasharray={`${108.4 * value} 144.6`}
        transform="rotate(135 32 32)"
      />
      <circle cx="32" cy="32" r="17" fill="var(--mm-muted)" />
      <line
        x1="32"
        y1="32"
        x2={32 + Math.sin(a) * 20}
        y2={32 - Math.cos(a) * 20}
        stroke="var(--mm-text)"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}
export function MacroGrid({
  rack,
  selected,
  select,
  arrange = false,
  move,
  compact = false,
}: {
  rack: Rack;
  selected: string | null;
  select: (slot: number) => void;
  arrange?: boolean;
  move?: (id: string, slot: number) => void;
  compact?: boolean;
}) {
  const gesture = useReorderGesture((id, index) => {
    if (arrange && rack.slots.indexOf(id) !== index) move?.(id, index);
  });
  return (
    <div
      data-mm-reorder="macros"
      className={`mm-grid ${compact ? "mm-grid-compact" : ""}`}
      aria-label="16 macro slots, eight columns and two rows"
      data-testid="macro-grid"
    >
      {rack.slots.map((id, index) => {
        const m = rack.macros.find((m) => m.id === id);
        return (
          <button
            key={index}
            type="button"
            className={`mm-cell ${id && id === selected ? "mm-selected" : ""} ${gesture.over === index ? "mm-drop" : ""}`}
            data-mm-position={index}
            {...(arrange && id ? gesture.bind(id) : {})}
            aria-label={`Slot ${index + 1}: ${m?.name ?? "Empty"}`}
            aria-pressed={!!id && id === selected}
            onClick={() => select(index)}
          >
            <span className="mm-slot">{index + 1}</span>
            <span className="mm-macro-name" title={m?.name}>
              {m ? m.shortLabel || m.name : "—"}
            </span>
            <Knob value={m?.value ?? 0} />
            <span className="mm-value">
              {m ? `${Math.round(m.value * 100)}%` : "+"}
            </span>
          </button>
        );
      })}
    </div>
  );
}
