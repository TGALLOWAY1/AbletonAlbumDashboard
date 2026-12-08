"use client";

import { useId, useOptimistic, useState, useTransition } from "react";
import Link from "next/link";
import { Check, ListPlus, Plus, Trash2 } from "lucide-react";
import {
  addPaletteItem,
  addStarterPalette,
  createGapTask,
  deletePaletteItem,
  updatePaletteItem,
  type WorkflowResult,
} from "@/app/actions/workflows";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  groupPalette,
  MAX_PALETTE_CATEGORY_LENGTH,
  MAX_PALETTE_ITEMS,
  MAX_PALETTE_NAME_LENGTH,
  MAX_PALETTE_SOURCE_LENGTH,
  STARTER_PALETTE,
  SUGGESTED_PALETTE_CATEGORIES,
  type PaletteItem,
  type PaletteStatus,
} from "@/lib/palette";
import { STUDIO_ASSET_LABELS, type StudioAsset } from "@/lib/studio-assets";
import { cn } from "@/lib/utils";

type Change =
  | { kind: "patch"; id: string; patch: Partial<PaletteItem> }
  | { kind: "remove"; id: string }
  | { kind: "add"; item: PaletteItem };

function apply(state: PaletteItem[], change: Change): PaletteItem[] {
  switch (change.kind) {
    case "patch":
      return state.map((i) => (i.id === change.id ? { ...i, ...change.patch } : i));
    case "remove":
      return state.filter((i) => i.id !== change.id);
    case "add":
      return [...state, change.item];
  }
}

/**
 * The palette itself: every sound the song needs, grouped by category, each
 * one a toggle between **missing** and **ready**.
 *
 * Required and optional are kept visibly apart because they answer different
 * questions. Required sounds decide whether the song can be arranged at all;
 * optional ones are polish, and never count against readiness. A missing
 * sound can be turned into a sound-design task with one press — that is how
 * a gap leaves this page and enters the work.
 *
 * `source` is a free note of where a ready sound lives ("Serum · Glass Pad",
 * a rack, a sample folder). It is a note, not a link into Ableton: the app
 * does not read the project.
 */
export function PaletteEditor({
  trackId,
  items,
  sectionNames,
  matches,
}: {
  trackId: string;
  items: PaletteItem[];
  /** Section id → name, for sounds added as arranging placeholders. */
  sectionNames: Record<string, string>;
  /**
   * Palette item id → what the studio already has that answers it (presets,
   * loop stacks, starters, layouts, templates), matched on the server by
   * `assetsForNeed`. Only read for a sound that is still missing.
   */
  matches?: Record<string, StudioAsset[]>;
}) {
  const [optimistic, change] = useOptimistic(items, apply);
  const [pending, startTransition] = useTransition();
  const [name, setName] = useState("");
  const [category, setCategory] = useState<string>(SUGGESTED_PALETTE_CATEGORIES[0]);
  const [required, setRequired] = useState(true);
  const { toast } = useToast();
  const listId = useId();

  const run = (optimisticChange: Change | null, action: () => Promise<WorkflowResult>) =>
    startTransition(async () => {
      if (optimisticChange) change(optimisticChange);
      const { error } = await action();
      if (error) toast(error);
    });

  const patch = (
    item: PaletteItem,
    next: { status?: PaletteStatus; required?: boolean; source?: string; name?: string },
  ) =>
    run({ kind: "patch", id: item.id, patch: next }, () =>
      updatePaletteItem({ trackId, itemId: item.id, ...next }),
    );

  const makeTask = (item: PaletteItem) =>
    startTransition(async () => {
      const { error, created } = await createGapTask(trackId, item.id);
      if (error) return toast(error);
      toast(
        created
          ? `Added "Create ${item.name}" to this track's tasks.`
          : `"Create ${item.name}" is already on this track's task list.`,
      );
    });

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    const group = category.trim();
    if (!trimmed || !group) return;
    setName("");
    run(
      {
        kind: "add",
        item: {
          id: `temp-${Date.now()}`,
          category: group,
          name: trimmed,
          required,
          status: "missing",
          source: "",
          sectionId: null,
        },
      },
      () => addPaletteItem({ trackId, category: group, name: trimmed, required }),
    );
  };

  const groups = groupPalette(optimistic);
  const categories = [
    ...new Set([...SUGGESTED_PALETTE_CATEGORIES, ...groups.map((g) => g.category)]),
  ];
  const full = optimistic.length >= MAX_PALETTE_ITEMS;

  return (
    <div className="flex flex-col gap-4">
      {optimistic.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-border bg-surface px-4 py-8 text-center">
          <div>
            <p className="text-sm font-medium">No sounds listed yet</p>
            <p className="mx-auto mt-1 max-w-sm text-xs text-muted-foreground">
              Add what this song needs below, or start from a common set (
              {SUGGESTED_PALETTE_CATEGORIES.join(", ")}) with everything marked missing, then
              tick what you already have and remove what the song does not need.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={pending}
            onClick={() => run(null, () => addStarterPalette(trackId))}
          >
            Start from a common palette ({STARTER_PALETTE.length} sounds)
          </Button>
        </div>
      ) : (
        <div className="grid gap-3 @2xl:grid-cols-2">
          {groups.map((group) => (
            <section
              key={group.category}
              className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-3"
            >
              <h2 className="flex items-baseline justify-between gap-2 text-sm font-semibold">
                {group.category}
                <span className="text-xs font-normal text-muted-foreground tabular-nums">
                  {group.items.filter((i) => i.status === "ready").length}/{group.items.length} ready
                </span>
              </h2>
              <ul className="flex flex-col divide-y divide-border">
                {group.items.map((item) => (
                  <PaletteRow
                    key={`${item.id}:${item.source}`}
                    item={item}
                    busy={item.id.startsWith("temp-")}
                    sectionName={item.sectionId ? sectionNames[item.sectionId] : undefined}
                    assets={matches?.[item.id] ?? NO_ASSETS}
                    onPatch={(next) => patch(item, next)}
                    onTask={() => makeTask(item)}
                    onDelete={() =>
                      run({ kind: "remove", id: item.id }, () => deletePaletteItem(trackId, item.id))
                    }
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      <form
        onSubmit={add}
        className="flex flex-wrap items-end gap-2 rounded-lg border border-border bg-surface p-3"
      >
        <label className="flex w-32 flex-col gap-1 text-xs font-medium">
          Category
          <Input
            list={listId}
            value={category}
            maxLength={MAX_PALETTE_CATEGORY_LENGTH}
            disabled={full}
            onChange={(e) => setCategory(e.target.value)}
          />
          <datalist id={listId}>
            {categories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </label>
        <label className="flex min-w-36 flex-1 flex-col gap-1 text-xs font-medium">
          Sound
          <Input
            value={name}
            maxLength={MAX_PALETTE_NAME_LENGTH}
            placeholder="e.g. Kick, Hook, Riser"
            disabled={full}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label className="flex h-9 items-center gap-2 text-xs font-medium pointer-coarse:h-10">
          <input
            type="checkbox"
            className="size-4 accent-[var(--color-primary)] pointer-coarse:size-5"
            checked={required}
            onChange={(e) => setRequired(e.target.checked)}
          />
          Required
        </label>
        <Button type="submit" disabled={full || !name.trim() || !category.trim()}>
          <Plus className="h-4 w-4" aria-hidden />
          Add
        </Button>
        {full && (
          <p className="w-full text-xs text-muted-foreground">
            That is {MAX_PALETTE_ITEMS} sounds — the most one palette lists.
          </p>
        )}
      </form>
    </div>
  );
}

const NO_ASSETS: StudioAsset[] = [];

function PaletteRow({
  item,
  busy,
  sectionName,
  assets,
  onPatch,
  onTask,
  onDelete,
}: {
  item: PaletteItem;
  /** Still being created — its id is not real yet. */
  busy: boolean;
  sectionName?: string;
  /** Things already in the studio that could be this sound. */
  assets: StudioAsset[];
  onPatch: (next: { status?: PaletteStatus; required?: boolean; source?: string }) => void;
  onTask: () => void;
  onDelete: () => void;
}) {
  const [source, setSource] = useState(item.source);
  const ready = item.status === "ready";

  const commitSource = () => {
    if (source.trim() !== item.source.trim()) onPatch({ source: source.trim() });
  };

  return (
    <li className={cn("flex flex-col gap-1.5 py-2", busy && "opacity-60")}>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          role="switch"
          aria-checked={ready}
          aria-label={`${item.name}: ${ready ? "ready" : "missing"}`}
          disabled={busy}
          onClick={() => onPatch({ status: ready ? "missing" : "ready" })}
          className={cn(
            "inline-flex h-8 min-w-0 items-center gap-1.5 rounded-md border px-2 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-10",
            ready
              ? "border-primary/30 bg-primary/10 text-foreground"
              : "border-dashed border-border bg-surface text-muted-foreground hover:bg-surface-2",
          )}
        >
          {ready ? (
            <Check className="size-3.5 shrink-0 text-primary" aria-hidden />
          ) : (
            <Plus className="size-3.5 shrink-0" aria-hidden />
          )}
          <span className="truncate">{item.name}</span>
        </button>
        <button
          type="button"
          aria-pressed={item.required}
          disabled={busy}
          onClick={() => onPatch({ required: !item.required })}
          className={cn(
            "h-6 rounded-full border px-2 text-[11px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-9",
            item.required
              ? "border-foreground/20 text-foreground"
              : "border-border text-muted-foreground",
          )}
        >
          {item.required ? "Required" : "Optional"}
        </button>
        {sectionName && (
          <span className="text-[11px] text-muted-foreground">for {sectionName}</span>
        )}
        <div className="ml-auto flex items-center">
          {!ready && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 gap-1 px-2 text-xs"
              disabled={busy}
              onClick={onTask}
            >
              <ListPlus className="h-3.5 w-3.5" aria-hidden />
              Make task
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Remove ${item.name}`}
            disabled={busy}
            onClick={onDelete}
          >
            <Trash2 className="h-4 w-4" aria-hidden />
          </Button>
        </div>
      </div>
      {!ready && assets.length > 0 && (
        // What is already made, before anything new is: the link opens the
        // asset on its own page, "Use" marks the sound ready with that asset
        // noted as where it lives.
        <ul className="flex flex-col gap-1 rounded-md bg-surface-2/60 px-2 py-1.5">
          <li className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Already in your studio
          </li>
          {assets.map((asset) => (
            <li key={`${asset.type}:${asset.id}`} className="flex items-center gap-2 text-xs">
              <Link
                href={asset.href}
                className="max-w-[55%] shrink-0 truncate font-medium text-primary hover:underline"
              >
                {asset.name}
              </Link>
              <span className="min-w-0 flex-1 truncate text-muted-foreground">
                {STUDIO_ASSET_LABELS[asset.type]}
                {asset.detail && ` · ${asset.detail}`}
              </span>
              {/* Only something that *is* a sound can be the sound: a preset
                  or a loop stack. A starter, layout or template is a way to
                  make it, so it is a link and nothing more. */}
              {(asset.type === "preset" || asset.type === "loopStack") && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-6 shrink-0 px-2 text-xs pointer-coarse:h-9"
                  disabled={busy}
                  aria-label={`Use ${asset.name} for ${item.name}`}
                  onClick={() =>
                    onPatch({
                      status: "ready",
                      source: `${STUDIO_ASSET_LABELS[asset.type]}: ${asset.name}`.slice(
                        0,
                        MAX_PALETTE_SOURCE_LENGTH,
                      ),
                    })
                  }
                >
                  Use
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {ready && (
        <Input
          aria-label={`Where ${item.name} lives`}
          className="h-8 text-xs"
          placeholder="Where it lives — preset, rack or sample (optional)"
          maxLength={MAX_PALETTE_SOURCE_LENGTH}
          value={source}
          disabled={busy}
          onChange={(e) => setSource(e.target.value)}
          onBlur={commitSource}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        />
      )}
    </li>
  );
}
