"use client";

import { useState, useTransition } from "react";
import { Plus, Trash2 } from "lucide-react";
import {
  addMissingSections,
  addReferenceSection,
  deleteReferenceSection,
  setReferenceName,
  updateReferenceSection,
  type WorkflowResult,
} from "@/app/actions/workflows";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { TrackSection } from "@/lib/arrangement";
import {
  compareToReference,
  ENERGY_LABELS,
  MAX_REFERENCE_SECTIONS,
  type ReferenceSection,
} from "@/lib/reference";
import { cn } from "@/lib/utils";

const SELECT_CLASS =
  "h-9 rounded-md border border-border bg-surface-2 px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-10";

function readBars(raw: string): number | null | undefined {
  const text = raw.trim();
  if (text === "") return null;
  const value = Number(text);
  if (!Number.isInteger(value) || value < 1 || value > 999) return undefined;
  return value;
}

const BARS_MESSAGE = "Bars is a whole number between 1 and 999, or leave it empty.";

/**
 * The reference blueprint: a finished song's structure, written down so this
 * one has something to be measured against.
 *
 * It lives here, in the arrangement workspace, and nowhere on the dashboard —
 * the dashboard's map is only ever the song's own sections. What it gives
 * back is a comparison, phrased as fact: which of the reference's sections
 * the song does not have yet (each can be added as an empty placeholder,
 * slotted in where the reference has it) and where lengths differ. Nothing
 * here says the song is wrong for differing.
 */
export function ReferenceBlueprint({
  trackId,
  referenceName,
  reference,
  sections,
}: {
  trackId: string;
  referenceName: string;
  reference: ReferenceSection[];
  sections: TrackSection[];
}) {
  const { toast } = useToast();
  const [pending, startTransition] = useTransition();
  const [title, setTitle] = useState(referenceName);
  const [name, setName] = useState("");
  const [bars, setBars] = useState("");
  const [energy, setEnergy] = useState("");

  const run = (action: () => Promise<WorkflowResult>, after?: () => void) =>
    startTransition(async () => {
      const { error } = await action();
      if (error) return toast(error);
      after?.();
    });

  const commitTitle = () => {
    if (title.trim() !== referenceName.trim()) run(() => setReferenceName(trackId, title));
  };

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    const length = readBars(bars);
    if (length === undefined) return toast(BARS_MESSAGE);
    run(
      () =>
        addReferenceSection({
          trackId,
          name: trimmed,
          bars: length,
          energy: energy ? Number(energy) : null,
        }),
      () => {
        setName("");
        setBars("");
        setEnergy("");
      },
    );
  };

  const addMissing = (referenceSectionId?: string) =>
    startTransition(async () => {
      const { error, added } = await addMissingSections(trackId, referenceSectionId);
      if (error) return toast(error);
      if (added === 0) toast("Nothing to add — the song already has those sections.");
    });

  const comparison = compareToReference(sections, reference);
  const full = reference.length >= MAX_REFERENCE_SECTIONS;
  const totalBars = comparison.referenceBars;

  return (
    <section id="reference" className="flex scroll-mt-20 flex-col gap-4">
      <header className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold tracking-tight">Reference structure</h2>
        <p className="text-sm text-muted-foreground">
          Map a finished song you want this one to move like. It is a blueprint for section
          lengths and energy — it never appears in the song&apos;s own arrangement map.
        </p>
      </header>

      <label className="flex flex-col gap-1 text-xs font-medium">
        Reference track
        <Input
          value={title}
          maxLength={120}
          placeholder="Artist — Title"
          onChange={(e) => setTitle(e.target.value)}
          onBlur={commitTitle}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        />
      </label>

      {reference.length > 0 && (
        <>
          <EnergyContour reference={reference} />
          <ol className="flex flex-col gap-2">
            {reference.map((section, index) => (
              <ReferenceRow
                key={`${section.id}:${section.name}:${section.bars ?? ""}`}
                section={section}
                index={index}
                missing={comparison.matches[index] == null}
                disabled={pending}
                onPatch={(patch) =>
                  run(() => updateReferenceSection({ trackId, sectionId: section.id, ...patch }))
                }
                onDelete={() => run(() => deleteReferenceSection(trackId, section.id))}
                onAdd={() => addMissing(section.id)}
                onInvalid={toast}
              />
            ))}
          </ol>
          {totalBars != null && (
            <p className="text-xs text-muted-foreground">
              {reference.length} sections · {totalBars} bars mapped
            </p>
          )}
        </>
      )}

      <form onSubmit={add} className="flex flex-wrap items-end gap-2 rounded-lg border border-border bg-surface p-3">
        <label className="flex min-w-40 flex-1 flex-col gap-1 text-xs font-medium">
          Reference section
          <Input
            value={name}
            maxLength={60}
            placeholder="e.g. Intro, Build, Drop"
            disabled={full}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label className="flex w-20 flex-col gap-1 text-xs font-medium">
          Bars
          <Input
            value={bars}
            inputMode="numeric"
            placeholder="—"
            disabled={full}
            onChange={(e) => setBars(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium">
          Energy
          <select
            className={SELECT_CLASS}
            value={energy}
            disabled={full}
            onChange={(e) => setEnergy(e.target.value)}
          >
            <option value="">—</option>
            {[1, 2, 3, 4, 5].map((level) => (
              <option key={level} value={level}>
                {level} · {ENERGY_LABELS[level]}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit" disabled={full || pending || name.trim() === ""}>
          <Plus className="h-4 w-4" aria-hidden />
          Add
        </Button>
      </form>

      {reference.length > 0 && (
        <div className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-3">
          <h3 className="text-sm font-semibold">Against your arrangement</h3>
          {comparison.missing.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Every section in the reference has a counterpart in the song.
            </p>
          ) : (
            <>
              <p className="text-sm">
                Not in the song yet:{" "}
                <span className="font-medium">
                  {comparison.missing.map((m) => m.name).join(", ")}
                </span>
              </p>
              <div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={pending}
                  onClick={() => addMissing()}
                >
                  {sections.length === 0
                    ? "Copy this structure into the song"
                    : `Add ${comparison.missing.length === 1 ? "it" : `all ${comparison.missing.length}`} as placeholders`}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Placeholders are added as &ldquo;not arranged&rdquo;, in the reference&apos;s order — a
                whole structure to fill in, before every sound exists.
              </p>
            </>
          )}
          {comparison.lengthDiffs.length > 0 && (
            <ul className="flex flex-col gap-0.5 text-xs text-muted-foreground">
              {comparison.lengthDiffs.map((diff, i) => (
                <li key={`${diff.name}-${i}`}>
                  {diff.name} is {diff.bars} bars; the reference&apos;s is {diff.referenceBars}.
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

/**
 * The reference's shape at a glance: one bar per section, as wide as its
 * length and as tall as its energy. Sections with no length share the width
 * of an average one; sections with no energy are drawn flat and hollow.
 */
function EnergyContour({ reference }: { reference: ReferenceSection[] }) {
  const known = reference.filter((r) => r.bars != null).map((r) => r.bars as number);
  const typical = known.length > 0 ? known.reduce((a, b) => a + b, 0) / known.length : 8;
  return (
    <div
      role="img"
      aria-label={`Energy by section: ${reference
        .map((r) => `${r.name} ${r.energy != null ? ENERGY_LABELS[r.energy].toLowerCase() : "not noted"}`)
        .join(", ")}`}
      className="flex h-20 items-end gap-1 rounded-lg border border-border bg-surface p-2"
    >
      {reference.map((section) => (
        <div
          key={section.id}
          style={{ flexGrow: section.bars ?? typical, flexBasis: 0 }}
          className="flex h-full min-w-0 flex-col justify-end gap-0.5"
        >
          <div
            style={{ height: `${((section.energy ?? 1) / 5) * 100}%` }}
            className={cn(
              "min-h-1.5 rounded-sm",
              section.energy != null ? "bg-primary/60" : "border border-dashed border-border",
            )}
          />
          <span className="truncate text-center text-[10px] leading-none text-muted-foreground">
            {section.name}
          </span>
        </div>
      ))}
    </div>
  );
}

function ReferenceRow({
  section,
  index,
  missing,
  disabled,
  onPatch,
  onDelete,
  onAdd,
  onInvalid,
}: {
  section: ReferenceSection;
  index: number;
  /** The song has no section by this name. */
  missing: boolean;
  disabled: boolean;
  onPatch: (patch: { name?: string; bars?: number | null; energy?: number | null }) => void;
  onDelete: () => void;
  onAdd: () => void;
  onInvalid: (message: string) => void;
}) {
  const [name, setName] = useState(section.name);
  const [bars, setBars] = useState(section.bars == null ? "" : String(section.bars));

  const commitName = () => {
    const trimmed = name.trim();
    if (!trimmed) return setName(section.name);
    if (trimmed !== section.name) onPatch({ name: trimmed });
  };
  const commitBars = () => {
    const next = readBars(bars);
    if (next === undefined) {
      onInvalid(BARS_MESSAGE);
      return setBars(section.bars == null ? "" : String(section.bars));
    }
    if (next !== section.bars) onPatch({ bars: next });
  };
  const blurOnEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") e.currentTarget.blur();
  };

  return (
    <li className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-surface p-3">
      <Input
        aria-label={`Reference section ${index + 1} name`}
        className="min-w-32 flex-1 font-medium"
        value={name}
        maxLength={60}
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
          onChange={(e) => setBars(e.target.value)}
          onBlur={commitBars}
          onKeyDown={blurOnEnter}
        />
        <span className="text-xs text-muted-foreground">bars</span>
      </div>
      <select
        aria-label={`${section.name} energy`}
        className={SELECT_CLASS}
        value={section.energy ?? ""}
        onChange={(e) => onPatch({ energy: e.target.value ? Number(e.target.value) : null })}
      >
        <option value="">Energy —</option>
        {[1, 2, 3, 4, 5].map((level) => (
          <option key={level} value={level}>
            {level} · {ENERGY_LABELS[level]}
          </option>
        ))}
      </select>
      <div className="ml-auto flex items-center gap-1">
        {missing && (
          <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={onAdd}>
            Add to song
          </Button>
        )}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={`Remove ${section.name} from the reference`}
          disabled={disabled}
          onClick={onDelete}
        >
          <Trash2 className="h-4 w-4" aria-hidden />
        </Button>
      </div>
    </li>
  );
}
