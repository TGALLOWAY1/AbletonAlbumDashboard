"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileMusic } from "lucide-react";
import { importSections } from "@/app/actions/completion";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  locatorsToSections,
  planSectionImport,
  readAlsFile,
  type ImportedSection,
} from "@/lib/als-locators";
import { cn } from "@/lib/utils";

type Read = { fileName: string; sections: ImportedSection[]; tempo: number | null };

/**
 * "Import from an Ableton project": pick the song's `.als` file and its
 * arrangement locators become sections, so the map is not typed in twice.
 *
 * The file is opened in the browser (`readAlsFile`) and never uploaded; only
 * the section names and bar counts the user confirms are sent. A web page
 * cannot find or watch the project on disk, so the pick is the one manual
 * step — everything after it is read, not entered.
 *
 * Nothing is written until the preview is confirmed, and the preview says
 * exactly what will happen to each section: added, already there, or given a
 * bar count it lacked. An import never renames, reorders away, or removes a
 * section the user made (`planSectionImport`).
 */
export function ImportSections({
  trackId,
  sections,
  className,
}: {
  trackId: string;
  /** The song's sections as they stand, in order. */
  sections: { id: string; name: string; bars: number | null }[];
  className?: string;
}) {
  const router = useRouter();
  const { toast, toastError } = useToast();
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [reading, setReading] = useState(false);
  const [read, setRead] = useState<Read | null>(null);
  const [saving, startSaving] = useTransition();

  const open = async (file: File) => {
    setReading(true);
    try {
      const result = await readAlsFile(file);
      const found = locatorsToSections(result.locators);
      if (found.length === 0) {
        toast(
          "That project has no arrangement locators. Add locators in Live's Arrangement View (right-click the scrub area → Add Locator), save, and pick the file again.",
        );
        return;
      }
      setRead({ fileName: file.name, sections: found, tempo: result.tempo });
    } catch (e) {
      toastError(e, { fallback: "That file could not be read." });
    } finally {
      setReading(false);
    }
  };

  const plan = read ? planSectionImport(sections, read.sections) : null;
  const nothingToDo = plan != null && plan.added === 0 && plan.filled === 0;

  const confirm = () => {
    if (!read) return;
    startSaving(async () => {
      const result = await importSections({ trackId, sections: read.sections });
      if (result.error) {
        toast(result.error);
        return;
      }
      setRead(null);
      router.refresh();
    });
  };

  return (
    <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-1.5", className)}>
      <input
        ref={input}
        type="file"
        accept=".als"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          // Reset so picking the same file again (after re-saving it in
          // Live) still fires a change.
          e.target.value = "";
          if (file) void open(file);
        }}
      />
      <Button
        ref={trigger}
        type="button"
        variant="outline"
        size="sm"
        disabled={reading}
        onClick={() => input.current?.click()}
      >
        <FileMusic aria-hidden className="size-4" />
        {reading ? "Reading the project…" : "Import from an Ableton project…"}
      </Button>
      <p className="min-w-[12rem] flex-1 text-xs text-muted-foreground">
        Reads the locators from the song&apos;s .als file. The file is opened here in your browser
        and is not uploaded.
      </p>

      <Dialog
        open={read != null}
        onOpenChange={(next) => {
          if (!next && !saving) setRead(null);
        }}
      >
        {read && plan && (
          <DialogContent
            onCloseAutoFocus={(e) => {
              // The file input is not a sensible place for focus to return.
              e.preventDefault();
              trigger.current?.focus();
            }}
          >
            <DialogHeader>
              <DialogTitle>Import sections</DialogTitle>
              <DialogDescription className="wrap-anywhere">
                {read.sections.length} {read.sections.length === 1 ? "locator" : "locators"} in{" "}
                {read.fileName}
                {read.tempo != null && ` · ${read.tempo} BPM in the project`}
              </DialogDescription>
            </DialogHeader>

            <ol className="flex max-h-[45vh] flex-col divide-y divide-border overflow-y-auto rounded-lg border border-border">
              {plan.order.map((slot, index) => {
                const bars = slot.kind === "existing" ? (slot.fillBars ?? slot.bars) : slot.bars;
                const note =
                  slot.kind === "new"
                    ? "Will be added"
                    : slot.fillBars != null
                      ? "Gets its bar count"
                      : "Stays as it is";
                return (
                  <li
                    key={slot.kind === "existing" ? slot.id : `new-${index}`}
                    className="flex items-baseline gap-3 px-3 py-2 text-sm"
                  >
                    <span className="w-5 shrink-0 text-xs tabular-nums text-muted-foreground">
                      {index + 1}
                    </span>
                    <span className="min-w-0 flex-1 wrap-anywhere font-medium">{slot.name}</span>
                    <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                      {bars != null ? `${bars} bars` : "length not known"}
                    </span>
                    <span
                      className={cn(
                        "w-28 shrink-0 text-right text-xs",
                        slot.kind === "existing" && slot.fillBars == null
                          ? "text-muted-foreground"
                          : "font-medium text-primary",
                      )}
                    >
                      {note}
                    </span>
                  </li>
                );
              })}
            </ol>

            <p className="text-xs text-muted-foreground">
              {nothingToDo
                ? "The song already has every section in the project, with its bar counts. There is nothing to import."
                : `${plan.added} to add${plan.filled > 0 ? `, ${plan.filled} to get a bar count` : ""}${
                    plan.matched > 0 ? `, ${plan.matched} already here` : ""
                  }. New sections arrive as “not arranged”; nothing you have set is changed.`}{" "}
              Bar counts assume four beats to the bar, and the last locator has no length — the
              project does not say where the song ends.
            </p>

            <DialogFooter>
              <Button type="button" variant="outline" disabled={saving} onClick={() => setRead(null)}>
                {nothingToDo ? "Close" : "Cancel"}
              </Button>
              {!nothingToDo && (
                <Button type="button" disabled={saving} onClick={confirm}>
                  {saving ? "Importing…" : "Import"}
                </Button>
              )}
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
