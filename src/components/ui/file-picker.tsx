"use client";

import * as React from "react";
import { Paperclip } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * A file input that looks like the app's other buttons.
 *
 * A bare `<input type="file">` is drawn by the browser — "Choose File  No
 * file chosen" in the system's own type, a different shape on every platform
 * and unreadable once the column it sits in gets narrow. This is the same
 * control with its drawing replaced: the input is still there (visually
 * hidden inside the label, so it keeps its keyboard focus, its accessible
 * name and the system picker), and the label is the button.
 *
 * It reports files and then forgets them — the value is cleared as soon as
 * the pick is handed over, so choosing the same file twice in a row still
 * fires. What was picked is the caller's state to show; pass it back as
 * `label` if the button should name the file.
 */
export function FilePicker({
  onFiles,
  label = "Choose file",
  accept,
  multiple = false,
  disabled = false,
  size = "md",
  icon,
  className,
  id,
  "aria-label": ariaLabel,
}: {
  onFiles: (files: File[]) => void;
  label?: React.ReactNode;
  accept?: string;
  multiple?: boolean;
  disabled?: boolean;
  /** `lg` is the 44px tap height for phone surfaces. */
  size?: "sm" | "md" | "lg";
  icon?: React.ReactNode;
  className?: string;
  id?: string;
  "aria-label"?: string;
}) {
  return (
    <label
      className={cn(
        "inline-flex min-w-0 cursor-pointer items-center justify-center gap-2 rounded-md border border-border bg-surface font-medium text-foreground transition-colors hover:bg-surface-2 focus-within:outline-none focus-within:ring-2 focus-within:ring-ring",
        size === "sm" && "h-8 px-3 text-xs",
        size === "md" && "h-9 px-4 text-sm",
        size === "lg" && "h-11 px-4 text-base",
        disabled && "pointer-events-none opacity-50",
        className,
      )}
    >
      <input
        id={id}
        type="file"
        className="sr-only"
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        aria-label={ariaLabel}
        onChange={(e) => {
          // Copy before clearing: the FileList is live and empties with the
          // value.
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (files.length > 0) onFiles(files);
        }}
      />
      {icon ?? <Paperclip className="h-4 w-4 shrink-0" aria-hidden />}
      <span className="min-w-0 truncate">{label}</span>
    </label>
  );
}
