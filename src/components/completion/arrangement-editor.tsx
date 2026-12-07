"use client";

import { useOptimistic, useState, useTransition } from "react";
import { ArrowDown, ArrowUp, LayoutList, Plus, StickyNote, Trash2 } from "lucide-react";
import {
  addSection,
  addStarterSections,
  deleteSection,
  reorderSections,
  updateSection,
  type CompletionResult,
} from "@/app/actions/completion";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  MAX_SECTIONS,
  MAX_SECTION_BARS,
  MAX_SECTION_NAME_LENGTH,
  SECTION_STATUSES,
  SECTION_STATUS_DOT_CLASSES,
  SECTION_STATUS_LABELS,
  STARTER_SECTIONS,
  type SectionStatus,
  type TrackSection,
} from "@/lib/arrangement";
import { cn } from "@/lib/utils";

type Change =
  | { kind: "patch"; id: string; patch: Partial<TrackSection> }
  | { kind: "remove"; id: string }
  | { kind: "order"; ids: string[] }
  | { kind: "add"; section: TrackSection };

function apply(state: TrackSection[], change: Change): TrackSection[] {
  switch (change.kind) {
    case "patch":
      return state.map((s) => (s.id === change.id ? { ...s, ...change.patch } : s));
    case "remove":
      return state.filter((s) => s.id !== change.id);
    case "order": {
      const byId = new Map(state.map((s) => [s.id, s]));
      return change.ids.flatMap((id) => byId.get(id) ?? []);
    }
    case "add":
      return [...state, change.section];
  }
}

/** "16" → 16, "" → null (length unknown), anything else → undefined (refuse). */
function readBars(raw: string): number | null | undefined {
  const text = raw.trim();
  if (text === "") return null;
  const value = Number(text);
  if (!Number.isInteger(value) || value < 1 || value > MAX_SECTION_BARS) return undefined;
  return value;
}

const SELECT_CLASS =
  "h-9 rounded-md border border-border bg-surface-2 px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-10";

/**
 * The section list behind the arrangement strip: add, rename, set a length,
 * set a status, keep a note, reorder, remove.
 *
 * Order is moved with up/down buttons rather than a drag: a list of at most a
 * few dozen short rows is quicker to nudge than to drag on a phone, and the
 * same two buttons are the keyboard path. Every field saves when it is left,
 * so there is no Save button to forget.
 */
export function ArrangementEditor({
  trackId,
  sections,
}: {
  trackId: string;
  sections: TrackSection[];
}) {
  const [optimistic, change] = useOptimistic(sections, apply);
  const [pending, startTransition] = useTransition();
  const [name, setName] = useState("");
  const [bars, setBars] = useState("");
  const { toast } = useToast();

  const run = (optimisticChange: Change | null, action: () => Promise<CompletionResult>) =>
    startTransition(async () => {
      if (optimisticChange) change(optimisticChange);
      const { error } = await action();
      if (error) toast(error);
    });

  const patch = (
    section: TrackSection,
    next: { name?: string; bars?: number | null; status?: SectionStatus; notes?: string },
  ) => run({ kind: "patch", id: section.id, patch: next }, () =>
      updateSection({ trackId, sectionId: section.id, ...next }),
    );

  const move = (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= optimistic.length) return;
    const ids = optimistic.map((s) => s.id);
    [ids[index], ids[target]] = [ids[target], ids[index]];
    run({ kind: "order", ids }, () => reorderSections({ trackId, orderedIds: ids }));
  };

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    const length = readBars(bars);
    if (length === undefined) {
      toast("Bars is a whole number between 1 and 999, or leave it empty.");
      return;
    }
    setName("");
    setBars("");
    run(
      {
        kind: "add",
        section: {
          id: `temp-${Date.now()}`,
          name: trimmed,
          bars: length,
          status: "not_arranged",
          notes: "",
        },
      },
      () => addSection({ trackId, name: trimmed, bars: length }),
    );
  };

  const full = optimistic.length >= MAX_SECTIONS;

  return (
    <div className="flex flex-col gap-4">
      {optimistic.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-border bg-surface px-4 py-8 text-center">
          <LayoutList className="h-6 w-6 text-muted-foreground" aria-hidden />
          <div>
            <p className="text-sm font-medium">No sections yet</p>
            <p className="mx-auto mt-1 max-w-sm text-xs text-muted-foreground">
              Add the song&apos;s sections below, or start from a common shape (
              {STARTER_SECTIONS.map((s) => s.name).join(", ")}) and rename, resize or remove
              them to match what is actually in the project.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={pending}
            onClick={() => run(null, () => addStarterSections(trackId))}
          >
            Start from a common shape
          </Button>
        </div>
      ) : (
        <ol className="flex flex-col gap-2">
          {optimistic.map((section, index) => (
            <SectionRow
              // Keyed by id and by the saved values, so a row re-seeds its
              // fields when the server's copy changes under it.
              key={`${section.id}:${section.name}:${section.bars ?? ""}`}
              section={section}
              index={index}
              count={optimistic.length}
              busy={section.id.startsWith("temp-")}
              onPatch={(next) => patch(section, next)}
              onMove={(delta) => move(index, delta)}
              onDelete={() =>
                run({ kind: "remove", id: section.id }, () => deleteSection(trackId, section.id))
              }
              onInvalid={toast}
            />
          ))}
        </ol>
      )}

      <form onSubmit={add} className="flex flex-wrap items-end gap-2 rounded-lg border border-border bg-surface p-3">
        <label className="flex min-w-40 flex-1 flex-col gap-1 text-xs font-medium">
          New section
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Drop, Verse 2, Bridge"
            maxLength={MAX_SECTION_NAME_LENGTH}
            disabled={full}
          />
        </label>
        <label className="flex w-24 flex-col gap-1 text-xs font-medium">
          Bars
          <Input
            value={bars}
            onChange={(e) => setBars(e.target.value)}
            inputMode="numeric"
            placeholder="—"
            disabled={full}
          />
        </label>
        <Button type="submit" disabled={full || name.trim() === ""}>
          <Plus className="h-4 w-4" aria-hidden />
          Add
        </Button>
        {full && (
          <p className="w-full text-xs text-muted-foreground">
            That is {MAX_SECTIONS} sections — the most one arrangement holds.
          </p>
        )}
      </form>
    </div>
  );
}

function SectionRow({
  section,
  index,
  count,
  busy,
  onPatch,
  onMove,
  onDelete,
  onInvalid,
}: {
  section: TrackSection;
  index: number;
  count: number;
  /** Still being created — its id is not real yet, so nothing can target it. */
  busy: boolean;
  onPatch: (next: {
    name?: string;
    bars?: number | null;
    status?: SectionStatus;
    notes?: string;
  }) => void;
  onMove: (delta: number) => void;
  onDelete: () => void;
  onInvalid: (message: string) => void;
}) {
  const [name, setName] = useState(section.name);
  const [bars, setBars] = useState(section.bars == null ? "" : String(section.bars));
  const [notes, setNotes] = useState(section.notes);
  const [notesOpen, setNotesOpen] = useState(section.notes.trim() !== "");

  const commitName = () => {
    const trimmed = name.trim();
    if (!trimmed) return setName(section.name);
    if (trimmed !== section.name) onPatch({ name: trimmed });
  };
  const commitBars = () => {
    const next = readBars(bars);
    if (next === undefined) {
      onInvalid("Bars is a whole number between 1 and 999, or leave it empty.");
      return setBars(section.bars == null ? "" : String(section.bars));
    }
    if (next !== section.bars) onPatch({ bars: next });
  };
  const commitNotes = () => {
    if (notes.trim() !== section.notes.trim()) onPatch({ notes: notes.trim() });
  };
  const blurOnEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") e.currentTarget.blur();
  };

  return (
    <li
      className={cn(
        "flex flex-col gap-2 rounded-lg border border-border bg-surface p-3",
        busy && "opacity-60",
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span
          aria-hidden
          className={cn(
            "h-2.5 w-2.5 shrink-0 rounded-full",
            SECTION_STATUS_DOT_CLASSES[section.status],
          )}
        />
        <Input
          aria-label={`Section ${index + 1} name`}
          className="min-w-32 flex-1 font-medium"
          value={name}
          maxLength={MAX_SECTION_NAME_LENGTH}
          disabled={busy}
          onChange={(e) => setName(e.target.value)}
          onBlur={commitName}
          onKeyDown={blurOnEnter}
        />
        <div className="flex items-center gap-1.5">
          <Input
            aria-label={`${section.name} length in bars`}
            className="w-16 text-center tabular-nums"
            inputMode="numeric"
            placeholder="—"
            value={bars}
            disabled={busy}
            onChange={(e) => setBars(e.target.value)}
            onBlur={commitBars}
            onKeyDown={blurOnEnter}
          />
          <span className="text-xs text-muted-foreground">bars</span>
        </div>
        <select
          aria-label={`${section.name} status`}
          className={SELECT_CLASS}
          value={section.status}
          disabled={busy}
          onChange={(e) => onPatch({ status: e.target.value as SectionStatus })}
        >
          {SECTION_STATUSES.map((status) => (
            <option key={status} value={status}>
              {SECTION_STATUS_LABELS[status]}
            </option>
          ))}
        </select>

        <div className="ml-auto flex items-center">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`${notesOpen ? "Hide" : "Add"} note for ${section.name}`}
            aria-expanded={notesOpen}
            disabled={busy}
            onClick={() => setNotesOpen((open) => !open)}
          >
            <StickyNote className={cn("h-4 w-4", section.notes && "text-primary")} aria-hidden />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Move ${section.name} earlier`}
            disabled={busy || index === 0}
            onClick={() => onMove(-1)}
          >
            <ArrowUp className="h-4 w-4" aria-hidden />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Move ${section.name} later`}
            disabled={busy || index === count - 1}
            onClick={() => onMove(1)}
          >
            <ArrowDown className="h-4 w-4" aria-hidden />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Remove ${section.name}`}
            disabled={busy}
            onClick={onDelete}
          >
            <Trash2 className="h-4 w-4" aria-hidden />
          </Button>
        </div>
      </div>

      {notesOpen && (
        <Textarea
          aria-label={`Note for ${section.name}`}
          placeholder="What does this section still need?"
          rows={2}
          maxLength={2000}
          value={notes}
          disabled={busy}
          onChange={(e) => setNotes(e.target.value)}
          onBlur={commitNotes}
        />
      )}
    </li>
  );
}
