"use client";

import * as React from "react";

/**
 * A button on a toast — "Undo" after a delete. Pressing it runs `onClick` and
 * dismisses the toast; letting the toast time out does nothing.
 */
export type ToastAction = { label: string; onClick: () => void };

export type ToastOptions = {
  action?: ToastAction;
  /** How long the toast stays, in milliseconds. */
  duration?: number;
};

type Toast = { id: number; message: string; action?: ToastAction };

type ToastContextValue = {
  toast: (message: string, options?: ToastOptions) => void;
};

const DEFAULT_DURATION_MS = 3000;

const ToastContext = React.createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = React.useState<Toast[]>([]);

  const dismiss = React.useCallback((id: number) => {
    setItems((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const toast = React.useCallback(
    (message: string, options?: ToastOptions) => {
      const id = Date.now() + Math.random();
      setItems((prev) => [...prev, { id, message, action: options?.action }]);
      setTimeout(() => dismiss(id), options?.duration ?? DEFAULT_DURATION_MS);
    },
    [dismiss],
  );

  // One object for the life of the provider. A fresh `{ toast }` each render
  // re-rendered every consumer whenever a toast appeared or left.
  const value = React.useMemo(() => ({ toast }), [toast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      {/* bottom-24 keeps toasts clear of the mobile bottom nav. z-[100] puts
          them above dialogs: a dialog's overlay is z-50 and comes later in
          the document, so at z-50 a toast raised from inside a dialog — which
          is where most validation errors are raised — was painted under the
          dimmed backdrop and the action looked like it had done nothing.
          Above a dialog a toast is "outside" it, so `data-toast-region` is
          what `DialogContent` checks to keep a tap on a toast from
          dismissing the dialog (and dropping its edits). Toasts still catch
          their own taps rather than passing them through: they share the
          bottom-right corner with the focus pill and the starter page's
          Start bar, and a tap on a message must not press those. */}
      <div
        data-toast-region
        className="pointer-events-none fixed bottom-24 right-4 z-[100] flex max-w-[calc(100vw-2rem)] flex-col items-end gap-2 md:bottom-6 md:right-6"
        aria-live="polite"
      >
        {items.map((t) => (
          <div
            key={t.id}
            className="pointer-events-auto flex max-w-full items-center gap-3 rounded-md border border-border bg-surface px-4 py-2.5 text-sm text-foreground shadow-md"
          >
            <span className="min-w-0 wrap-anywhere">{t.message}</span>
            {t.action && (
              // A real button with a full-height tap target: the toast is
              // only on screen for a few seconds, and a miss is the delete
              // going through.
              <button
                type="button"
                className="-my-2.5 -mr-2 shrink-0 rounded-md px-2 py-2.5 font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => {
                  t.action?.onClick();
                  dismiss(t.id);
                }}
              >
                {t.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

/**
 * Whether a pointer event landed on a toast. Toasts are drawn above dialogs
 * and sheets, so to Radix they are "outside" them; the overlay components
 * check this so tapping a message does not dismiss the dialog under it.
 */
export function isToastTarget(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest("[data-toast-region]") != null;
}

export function useToast() {
  const ctx = React.useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used inside <ToastProvider>");
  return ctx;
}
