"use client";

import { useOptimistic, useTransition } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { updateSection } from "@/app/actions/completion";
import { useToast } from "@/components/toast";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  SECTION_STATUSES,
  SECTION_STATUS_CLASSES,
  SECTION_STATUS_DOT_CLASSES,
  SECTION_STATUS_LABELS,
  sectionCaption,
  type SectionStatus,
  type TrackSection,
} from "@/lib/arrangement";
import { arrangementHref } from "@/lib/track-links";
import { cn } from "@/lib/utils";

/**
 * The compact arrangement map: a song's own sections in order, each a chip
 * that says its name, its length and where it stands.
 *
 * Chips share the row in proportion to their length in bars, so the strip
 * reads as the shape of the song; a section of unknown length takes an
 * average share rather than vanishing. A chip is a menu — the status is the
 * one thing worth changing from here — and everything else about a section is
 * edited in the arrangement workspace the strip links to.
 *
 * It only ever shows this track's sections. A reference structure never
 * appears here.
 */
export function ArrangementStrip({
  trackId,
  sections,
  markers,
  showEditLink = true,
  className,
}: {
  trackId: string;
  sections: TrackSection[];
  /** Open improvement notes per section id, where there are any. */
  markers?: Record<string, number>;
  /**
   * Off on the arrangement page itself, where the menu's "Edit arrangement"
   * would link to the page it is on — and where there is always room for the
   * caption line, so it is not left to a widget's width to decide.
   */
  showEditLink?: boolean;
  className?: string;
}) {
  const [optimistic, setOptimistic] = useOptimistic<
    TrackSection[],
    { id: string; status: SectionStatus }
  >(sections, (state, change) =>
    state.map((s) => (s.id === change.id ? { ...s, status: change.status } : s)),
  );
  const [, startTransition] = useTransition();
  const { toast } = useToast();

  const setStatus = (section: TrackSection, status: SectionStatus) => {
    if (status === section.status) return;
    startTransition(async () => {
      setOptimistic({ id: section.id, status });
      const { error } = await updateSection({ trackId, sectionId: section.id, status });
      if (error) toast(error);
    });
  };

  const known = optimistic.filter((s) => s.bars != null);
  const average =
    known.length > 0
      ? known.reduce((sum, s) => sum + (s.bars ?? 0), 0) / known.length
      : 8;

  return (
    <div
      role="group"
      aria-label="Arrangement"
      className={cn("flex min-w-0 gap-1", className)}
    >
      {optimistic.map((section) => {
        const marks = markers?.[section.id] ?? 0;
        return (
          <DropdownMenu key={section.id}>
            <DropdownMenuTrigger
              aria-label={`${section.name}, ${sectionCaption(section)}${
                marks > 0 ? `, ${marks} improvement ${marks === 1 ? "note" : "notes"}` : ""
              }. Change status`}
              style={{ flexGrow: section.bars ?? average }}
              className={cn(
                "relative flex min-w-0 basis-0 flex-col items-center justify-center rounded-md border px-1 py-1 text-center outline-none transition-colors hover:brightness-95 focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:py-1.5",
                SECTION_STATUS_CLASSES[section.status],
              )}
            >
              <span className="w-full truncate text-xs font-semibold leading-tight">
                {section.name}
              </span>
              <span
                className={cn(
                  "w-full truncate text-[10px] leading-tight opacity-80",
                  showEditLink ? "hidden @md/widget:block" : "hidden sm:block",
                )}
              >
                {sectionCaption(section)}
              </span>
              {marks > 0 && (
                <span
                  aria-hidden
                  className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-semibold leading-none text-accent-foreground"
                >
                  {marks}
                </span>
              )}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-48">
              {SECTION_STATUSES.map((status) => (
                <DropdownMenuItem
                  key={status}
                  onSelect={() => setStatus(section, status)}
                  className="flex items-center gap-2"
                >
                  <span
                    aria-hidden
                    className={cn("h-2.5 w-2.5 rounded-full", SECTION_STATUS_DOT_CLASSES[status])}
                  />
                  <span className="flex-1">{SECTION_STATUS_LABELS[status]}</span>
                  {status === section.status && (
                    <Check className="h-4 w-4 text-primary" aria-hidden />
                  )}
                </DropdownMenuItem>
              ))}
              {showEditLink && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild>
                    <Link href={arrangementHref(trackId)}>Edit arrangement</Link>
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        );
      })}
    </div>
  );
}
