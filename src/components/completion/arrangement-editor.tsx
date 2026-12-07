"use client";

import { useOptimistic, useState, useTransition } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  LayoutList,
  Plus,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { toggleTrackTodo } from "@/app/actions/track-todos";
import { addSectionTask, addSoundPlaceholder } from "@/app/actions/workflows";
import { SUGGESTED_PALETTE_CATEGORIES, type PaletteItem } from "@/lib/palette";
import { paletteHref } from "@/lib/track-links";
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

/** An open task that belongs to one section (`actions.section_id`, 0041). */
export type SectionTask = { id: string; description: string; sectionId: string };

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
 *
 * Each row opens onto what that section still needs: its note, its own
 * tasks, and the sounds it is waiting on. "Needs a sound" is the arranging
 * session's escape hatch — it files the gap in the palette and queues the
 * sound-design task, so a missing sound becomes a placeholder to arrange
 * around instead of a reason to stop arranging.
 */
export function ArrangementEditor({
  trackId,
  sections,
  tasks = [],
  sounds = [],
}: {
  trackId: string;
  sections: TrackSection[];
  /** Open tasks tied to a section, in list order. */
  tasks?: SectionTask[];
  /** Palette items tied to a section — the sounds it is waiting on. */
  sounds?: PaletteItem[];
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
              trackId={trackId}
              tasks={tasks.filter((t) => t.sectionId === section.id)}
              sounds={sounds.filter((p) => p.sectionId === section.id)}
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
  trackId,
  tasks,
  sounds,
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
  trackId: string;
  tasks: SectionTask[];
  sounds: PaletteItem[];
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
  const waiting = sounds.filter((p) => p.status === "missing");
  const [notesOpen, setNotesOpen] = useState(
    section.notes.trim() !== "" || tasks.length > 0 || waiting.length > 0,
  );
  const [taskDraft, setTaskDraft] = useState("");
  const [soundName, setSoundName] = useState("");
  const [soundCategory, setSoundCategory] = useState<string>(SUGGESTED_PALETTE_CATEGORIES[0]);
  const [working, startWork] = useTransition();

  const addTask = (e: React.FormEvent) => {
    e.preventDefault();
    const description = taskDraft.trim();
    if (!description) return;
    startWork(async () => {
      const { error } = await addSectionTask({ trackId, sectionId: section.id, description });
      if (error) return onInvalid(error);
      setTaskDraft("");
    });
  };
  const addSound = (e: React.FormEvent) => {
    e.preventDefault();
    const sound = soundName.trim();
    if (!sound) return;
    startWork(async () => {
      const { error } = await addSoundPlaceholder({
        trackId,
        sectionId: section.id,
        category: soundCategory,
        name: sound,
      });
      if (error) return onInvalid(error);
      setSoundName("");
    });
  };
  const tick = (taskId: string) =>
    startWork(async () => {
      try {
        await toggleTrackTodo(taskId, true, trackId);
      } catch {
        onInvalid("Could not tick that task off. Try again.");
      }
    });
  const extras = tasks.length + waiting.length;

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
            size="sm"
            className="h-9 gap-1 px-2 text-xs"
            aria-label={`${notesOpen ? "Hide" : "Show"} notes, tasks and sounds for ${section.name}`}
            aria-expanded={notesOpen}
            disabled={busy}
            onClick={() => setNotesOpen((open) => !open)}
          >
            {extras > 0 ? (
              <span className={cn("tabular-nums", waiting.length > 0 && "text-warning")}>
                {extras}
              </span>
            ) : (
              <span className={cn(section.notes ? "text-primary" : "text-muted-foreground")}>
                {section.notes ? "Note" : "Details"}
              </span>
            )}
            <ChevronDown
              className={cn("h-4 w-4 transition-transform", notesOpen && "rotate-180")}
              aria-hidden
            />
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
        <div className="flex flex-col gap-3 border-t border-border pt-3">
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

          <div className="flex flex-col gap-1.5">
            <p className="text-xs font-medium">Tasks for this section</p>
            {tasks.length > 0 && (
              <ul className="flex flex-col">
                {tasks.map((task) => (
                  <li key={task.id} className="flex items-start gap-2 py-1 text-sm">
                    <input
                      type="checkbox"
                      aria-label={`Mark "${task.description}" done`}
                      className="mt-0.5 size-4 shrink-0 accent-[var(--color-primary)] pointer-coarse:size-5"
                      disabled={working}
                      onChange={() => tick(task.id)}
                    />
                    <span className="min-w-0 wrap-anywhere">{task.description}</span>
                  </li>
                ))}
              </ul>
            )}
            <form onSubmit={addTask} className="flex gap-2">
              <Input
                aria-label={`New task for ${section.name}`}
                className="min-w-0 flex-1"
                placeholder="e.g. Write the fill into this section"
                maxLength={300}
                value={taskDraft}
                disabled={busy || working}
                onChange={(e) => setTaskDraft(e.target.value)}
              />
              <Button type="submit" variant="outline" disabled={busy || working || !taskDraft.trim()}>
                Add task
              </Button>
            </form>
          </div>

          <div className="flex flex-col gap-1.5">
            <p className="text-xs font-medium">
              Needs a sound you don&apos;t have yet?{" "}
              <span className="font-normal text-muted-foreground">
                Note it and keep arranging with a placeholder.
              </span>
            </p>
            {sounds.length > 0 && (
              <ul className="flex flex-wrap gap-1.5">
                {sounds.map((sound) => (
                  <li
                    key={sound.id}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-xs",
                      sound.status === "ready"
                        ? "border-primary/25 bg-primary/10"
                        : "border-dashed border-warning/50 bg-warning/10",
                    )}
                  >
                    {sound.name}
                    <span className="text-muted-foreground">
                      · {sound.category} · {sound.status === "ready" ? "ready" : "placeholder"}
                    </span>
                  </li>
                ))}
                <li>
                  <Link
                    href={paletteHref(trackId)}
                    className="inline-flex items-center px-1 py-0.5 text-xs font-medium text-primary hover:underline"
                  >
                    Open palette
                  </Link>
                </li>
              </ul>
            )}
            <form onSubmit={addSound} className="flex flex-wrap gap-2">
              <select
                aria-label="Sound category"
                className={SELECT_CLASS}
                value={soundCategory}
                disabled={busy || working}
                onChange={(e) => setSoundCategory(e.target.value)}
              >
                {SUGGESTED_PALETTE_CATEGORIES.map((category) => (
                  <option key={category} value={category}>
                    {category}
                  </option>
                ))}
              </select>
              <Input
                aria-label={`Missing sound for ${section.name}`}
                className="min-w-32 flex-1"
                placeholder="e.g. Riser, Vocal chop"
                maxLength={60}
                value={soundName}
                disabled={busy || working}
                onChange={(e) => setSoundName(e.target.value)}
              />
              <Button type="submit" variant="outline" disabled={busy || working || !soundName.trim()}>
                Add placeholder
              </Button>
            </form>
          </div>
        </div>
      )}
    </li>
  );
}
