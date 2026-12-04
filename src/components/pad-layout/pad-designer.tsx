"use client";

import { flushSync } from "react-dom";
import * as React from "react";
import { useRouter } from "next/navigation";
import {
  ChevronDown,
  ChevronsDown,
  ChevronsUp,
  ChevronUp,
  Download,
  Eye,
  EyeOff,
  Redo2,
  Save,
  SquareStack,
  Undo2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useToast } from "@/components/toast";
import { cn } from "@/lib/utils";
import { deletePadLayout, savePadLayout } from "@/app/actions/pad-layouts";
import type { PadLayoutsStatus } from "@/lib/data/pad-layouts";
import {
  canRedo,
  canUndo,
  createHistory,
  pushHistory,
  redo,
  undo,
  type History,
} from "@/lib/pad-layout/history";
import {
  DEFAULT_PAD_LAYOUT_NAME,
  clearNotes,
  copyNotes,
  countAssigned,
  emptyPadLayout,
  exportPadLayoutJson,
  fileSlug,
  importPadLayoutJson,
  layoutTableCsv,
  padColor,
  padLayoutNameSchema,
  padTextColor,
  pasteClipboard,
  pushView,
  rackView,
  renameNotes,
  setBaseNote,
  setCategory,
  setColor,
  swapNotes,
  type PadClipboard,
  type PadLayoutDoc,
  type SavedPadLayout,
} from "@/lib/pad-layout/layout";
import {
  GRID_COLS,
  GRID_ROWS,
  PUSH_64_PADS,
  canShiftBaseNote,
  maxBaseNote,
  midiNoteName,
  noteToPad,
  padToNote,
  shiftBaseNote,
  visibleNotes,
} from "@/lib/pad-layout/mapping";
import { DrumRack } from "@/components/pad-layout/drum-rack";
import { PadInspector } from "@/components/pad-layout/pad-inspector";
import { PushGrid } from "@/components/pad-layout/push-grid";
import { usePadDrag, type PadPressModifiers } from "@/components/pad-layout/use-pad-drag";
import {
  downloadBlob,
  downloadText,
  renderLayoutImage,
} from "@/components/pad-layout/export-image";

/**
 * The Pad Layout Designer: one draft document, drawn twice (Push grid, Drum
 * Rack) and edited through the inspector.
 *
 * Like the dashboard's edit mode, the page edits a DRAFT: nothing reaches the
 * database until Save, which is what makes undo, Discard and "try something"
 * honest. Selection, hover and the clipboard are all in MIDI note numbers,
 * shared by both views — selecting a rack cell *is* selecting its Push pad.
 */

type Draft = {
  /**
   * Which draft this is, for the lifetime of the page. A save is slow and
   * the draft can be replaced while it is in flight (Duplicate, a switch);
   * its result must land on the draft that asked, or the copy would inherit
   * the original's row id and the next Save would overwrite the original.
   */
  key: number;
  /** null until the layout has a row. */
  id: string | null;
  name: string;
  history: History<PadLayoutDoc>;
  /** What the row held when it was last read or written; null = never saved. */
  saved: { name: string; json: string } | null;
  updatedAt: string | null;
};

let nextDraftKey = 1;

function draftFromSaved(layout: SavedPadLayout): Draft {
  return {
    key: nextDraftKey++,
    id: layout.id,
    name: layout.name,
    history: createHistory(layout.layout),
    saved: { name: layout.name, json: JSON.stringify(layout.layout) },
    updatedAt: layout.updatedAt,
  };
}

function newDraft(name: string, doc: PadLayoutDoc = emptyPadLayout()): Draft {
  return {
    key: nextDraftKey++,
    id: null,
    name,
    history: createHistory(doc),
    saved: null,
    updatedAt: null,
  };
}

type DialogState =
  | null
  | { kind: "name"; mode: "new" | "rename"; initial: string }
  | {
      kind: "confirm";
      title: string;
      body: string;
      confirmLabel: string;
      onConfirm: () => void;
      /** Offered beside the main choice, e.g. "Save first". */
      alternative?: { label: string; onChoose: () => void };
    };

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) ||
    target.closest("[role='dialog'], [role='menu']") !== null
  );
}

export function PadDesigner({
  layouts,
  status,
  initialId,
}: {
  layouts: SavedPadLayout[];
  status: PadLayoutsStatus;
  initialId: string | null;
}) {
  const router = useRouter();
  const { toast } = useToast();

  const [draft, setDraft] = React.useState<Draft>(() => {
    const picked =
      initialId === "new" ? null : (layouts.find((l) => l.id === initialId) ?? layouts[0]);
    return picked ? draftFromSaved(picked) : newDraft(DEFAULT_PAD_LAYOUT_NAME);
  });
  const [selection, setSelection] = React.useState<number[]>([]);
  const [hovered, setHovered] = React.useState<{ note: number; from: "push" | "rack" } | null>(null);
  const [renaming, setRenaming] = React.useState<number | null>(null);
  const [showLabels, setShowLabels] = React.useState(true);
  const [clipboard, setClipboard] = React.useState<PadClipboard | null>(null);
  const [dialog, setDialog] = React.useState<DialogState>(null);
  const [saving, setSaving] = React.useState(false);
  /** Taps add to the selection — what Shift/⌘ do for a mouse. */
  const [multi, setMulti] = React.useState(false);
  /** Tap-to-move: the cell waiting for a destination. */
  const [moveFrom, setMoveFrom] = React.useState<number | null>(null);

  const rootRef = React.useRef<HTMLDivElement>(null);
  const nameInputRef = React.useRef<HTMLInputElement>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const draftKeyRef = React.useRef(draft.key);
  React.useEffect(() => {
    draftKeyRef.current = draft.key;
  }, [draft.key]);

  const doc = draft.history.present;
  const docJson = React.useMemo(() => JSON.stringify(doc), [doc]);
  const dirty = draft.saved
    ? draft.saved.name !== draft.name || draft.saved.json !== docJson
    : countAssigned(doc) > 0;
  const canSave = status !== "failed" && (dirty || draft.id === null);

  const grid = React.useMemo(() => pushView(doc), [doc]);
  const blocks = React.useMemo(() => rackView(doc), [doc]);
  const selectionSet = React.useMemo(() => new Set(selection), [selection]);
  const anchor = selection.length > 0 ? selection[selection.length - 1] : null;

  /* ---------------------------- edits ---------------------------- */

  const apply = React.useCallback((edit: (doc: PadLayoutDoc) => PadLayoutDoc) => {
    setDraft((d) => ({ ...d, history: pushHistory(d.history, edit(d.history.present)) }));
  }, []);

  const doUndo = () => setDraft((d) => ({ ...d, history: undo(d.history) }));
  const doRedo = () => setDraft((d) => ({ ...d, history: redo(d.history) }));

  const focusPad = (note: number) => {
    requestAnimationFrame(() => {
      rootRef.current?.querySelector<HTMLElement>(`[data-push-pad="${note}"]`)?.focus();
    });
  };

  const press = (note: number, mods: PadPressModifiers) => {
    setRenaming(null);
    if (moveFrom !== null) {
      const from = moveFrom;
      setMoveFrom(null);
      if (from !== note) apply((d) => swapNotes(d, from, note));
      setSelection([note]);
      return;
    }
    if (mods.range && anchor !== null) {
      const a = noteToPad(anchor, doc.baseNote);
      const b = noteToPad(note, doc.baseNote);
      const picked: number[] = [];
      if (a && b) {
        // On the grid a range is the rectangle between the two pads.
        for (let row = Math.min(a.row, b.row); row <= Math.max(a.row, b.row); row++) {
          for (let col = Math.min(a.col, b.col); col <= Math.max(a.col, b.col); col++) {
            const n = padToNote(row, col, doc.baseNote);
            if (n !== null && n !== anchor) picked.push(n);
          }
        }
      } else {
        for (let n = Math.min(anchor, note); n <= Math.max(anchor, note); n++) {
          if (n !== anchor) picked.push(n);
        }
      }
      // The anchor stays last so a second Shift-click re-measures from it.
      setSelection([...picked, anchor]);
      return;
    }
    if (mods.toggle || multi) {
      setSelection((s) => (s.includes(note) ? s.filter((n) => n !== note) : [...s, note]));
      return;
    }
    setSelection([note]);
  };

  const startRename = (note: number) => {
    // Committed before the field is looked up: the inspector's field is
    // keyed by the selection, so a selection that changes after focus would
    // swap the focused field for a fresh, unfocused one.
    flushSync(() => setSelection([note]));
    // With a mouse the name is typed on the pad. On a touch screen the pad
    // is too small for a 16px field and would sit under the keyboard, so the
    // inspector's field (directly below the grid there) takes it — focused
    // in this same tap, or iOS will not raise the keyboard.
    const onPad =
      noteToPad(note, doc.baseNote) !== null &&
      !window.matchMedia("(pointer: coarse)").matches;
    if (onPad) {
      setRenaming(note);
      return;
    }
    const field = nameInputRef.current;
    if (field) {
      field.focus();
      field.select();
    } else {
      requestAnimationFrame(() => {
        nameInputRef.current?.focus();
        nameInputRef.current?.select();
      });
    }
  };

  const { drag, bind } = usePadDrag({
    onPress: press,
    onDoublePress: startRename,
    onDrop: (from, to) => {
      apply((d) => swapNotes(d, from, to));
      setSelection([to]);
    },
  });

  const copySelection = (): boolean => {
    const copied = copyNotes(doc, selection);
    if (!copied) return false;
    setClipboard(copied);
    return true;
  };

  const pasteAtSelection = () => {
    if (!clipboard || selection.length === 0) return;
    // A grid-shaped copy lands with its top-left pad on the top-left pad of
    // the selection; anything else starts at the lowest selected note.
    let target = Math.min(...selection);
    if (clipboard.hasShape) {
      const coords = selection
        .map((n) => noteToPad(n, doc.baseNote))
        .filter((c) => c !== null);
      if (coords.length === selection.length) {
        const row = Math.min(...coords.map((c) => c.row));
        const col = Math.min(...coords.map((c) => c.col));
        target = padToNote(row, col, doc.baseNote) ?? target;
      }
    }
    const result = pasteClipboard(doc, clipboard, target);
    if (result.pasted.length === 0) return;
    apply(() => result.doc);
    setSelection(result.pasted);
    if (result.pasted.length < clipboard.items.length) {
      toast("Some pads did not fit there and were left out.");
    }
  };

  const moveSelection = (dRow: number, dCol: number, extend: boolean) => {
    const from = (anchor !== null && noteToPad(anchor, doc.baseNote)) || null;
    const row = from ? Math.min(GRID_ROWS - 1, Math.max(0, from.row + dRow)) : GRID_ROWS - 1;
    const col = from ? Math.min(GRID_COLS - 1, Math.max(0, from.col + dCol)) : 0;
    const note = padToNote(row, col, doc.baseNote);
    if (note === null) return;
    setSelection((s) => (extend ? [...s.filter((n) => n !== note), note] : [note]));
    focusPad(note);
  };

  const shiftBase = (delta: number) => apply((d) => setBaseNote(d, shiftBaseNote(d.baseNote, delta)));

  const showOnPush = (note: number) => {
    let best: number | null = null;
    for (let base = 0; base <= maxBaseNote(); base += PUSH_64_PADS.baseStep) {
      if (!visibleNotes(base).has(note)) continue;
      if (best === null || Math.abs(base - doc.baseNote) < Math.abs(best - doc.baseNote)) {
        best = base;
      }
    }
    if (best !== null) apply((d) => setBaseNote(d, best));
  };

  /* ---------------------- layouts and saving ---------------------- */

  const setUrl = (id: string | null) => {
    router.replace(`/pad-layouts?layout=${id ?? "new"}`, { scroll: false });
  };

  const openDraft = (next: Draft) => {
    setDraft(next);
    setSelection([]);
    setRenaming(null);
    setMoveFrom(null);
    setUrl(next.id);
  };

  const save = async (force = false): Promise<boolean> => {
    if (saving) return false;
    const snapshot = { name: draft.name, json: docJson };
    const key = draft.key;
    setSaving(true);
    const result = await savePadLayout({
      id: draft.id,
      name: draft.name,
      layout: doc,
      expectedUpdatedAt: draft.updatedAt,
      force,
    });
    setSaving(false);
    // The draft was replaced while the save was in flight. Whatever came
    // back belongs to a draft that is no longer on screen: the row is saved
    // (the refreshed list shows it), and this draft must not take its id.
    const current = draftKeyRef.current === key;
    if (!current) {
      if (result.error) toast(`“${snapshot.name}” was not saved. ${result.error}`);
      else toast(`Saved “${snapshot.name}”.`);
      return !result.error;
    }
    if (result.conflict) {
      setDialog({
        kind: "confirm",
        title: "This layout changed somewhere else",
        body:
          "It was saved from another tab or device after you opened it here. " +
          "Replace that version with what is on this screen?",
        confirmLabel: "Replace it",
        onConfirm: () => void save(true),
      });
      return false;
    }
    if (result.error || !result.id) {
      toast(result.error ?? "Could not save the layout. Try again.");
      return false;
    }
    const created = draft.id === null;
    setDraft((d) =>
      d.key === key
        ? { ...d, id: result.id!, saved: snapshot, updatedAt: result.updatedAt ?? d.updatedAt }
        : d,
    );
    if (created) setUrl(result.id);
    toast(`Saved “${snapshot.name}”.`);
    return true;
  };

  /** Run `action` now, or after asking what to do with unsaved changes. */
  const guard = (action: () => void) => {
    if (!dirty) {
      action();
      return;
    }
    setDialog({
      kind: "confirm",
      title: "Discard unsaved changes?",
      body: `“${draft.name}” has changes that have not been saved.`,
      confirmLabel: "Discard changes",
      onConfirm: action,
      alternative:
        status === "failed"
          ? undefined
          : {
              label: "Save first",
              onChoose: () => {
                void save().then((ok) => {
                  if (ok) action();
                });
              },
            },
    });
  };

  const switchTo = (layout: SavedPadLayout) => {
    if (layout.id === draft.id) return;
    guard(() => openDraft(draftFromSaved(layout)));
  };

  const duplicate = () => {
    // The copy carries what is on screen, saved or not; the original keeps
    // whatever it last saved. "Save as", in other words.
    const name = `${draft.name} copy`.slice(0, 60);
    openDraft(newDraft(name, doc));
    toast(`Editing “${name}” — save to keep it.`);
  };

  const remove = () => {
    const after = (removedId: string | null) => {
      const next = layouts.find((l) => l.id !== removedId);
      openDraft(next ? draftFromSaved(next) : newDraft(DEFAULT_PAD_LAYOUT_NAME));
    };
    setDialog({
      kind: "confirm",
      title: `Delete “${draft.name}”?`,
      body: "The layout and its pad assignments are removed. This cannot be undone.",
      confirmLabel: "Delete layout",
      onConfirm: () => {
        const id = draft.id;
        if (id === null) {
          after(null);
          return;
        }
        void deletePadLayout({ id }).then((result) => {
          if (result.error) toast(result.error);
          else after(id);
        });
      },
    });
  };

  const submitName = (mode: "new" | "rename", raw: string): boolean => {
    const name = padLayoutNameSchema.safeParse(raw);
    if (!name.success) {
      toast(name.error.issues[0].message);
      return false;
    }
    if (mode === "rename") setDraft((d) => ({ ...d, name: name.data }));
    else openDraft(newDraft(name.data));
    return true;
  };

  /* --------------------------- exports --------------------------- */

  const slug = fileSlug(draft.name);

  const exportImage = () => {
    renderLayoutImage(draft.name, doc).toBlob((blob) => {
      if (blob) downloadBlob(blob, `${slug}.png`);
      else toast("Could not draw the image. Try again.");
    }, "image/png");
  };

  const importFile = async (file: File) => {
    const result = importPadLayoutJson(await file.text());
    if ("error" in result) {
      toast(result.error);
      return;
    }
    guard(() => {
      openDraft(newDraft(result.name, result.layout));
      toast(`Imported “${result.name}” — save to keep it.`);
    });
  };

  /* -------------------- keyboard and page guards -------------------- */

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target) || dialog) return;
      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      const handled = () => e.preventDefault();
      if (mod && key === "z") {
        handled();
        if (e.shiftKey) doRedo();
        else doUndo();
      } else if (mod && key === "y") {
        handled();
        doRedo();
      } else if (mod && key === "s") {
        handled();
        if (canSave) void save();
      } else if (mod && key === "c") {
        if (copySelection()) handled();
      } else if (mod && key === "x") {
        if (copySelection()) {
          handled();
          apply((d) => clearNotes(d, selection));
        }
      } else if (mod && key === "v") {
        if (clipboard && selection.length > 0) {
          handled();
          pasteAtSelection();
        }
      } else if (mod && key === "a") {
        handled();
        setSelection([...visibleNotes(doc.baseNote)]);
      } else if (mod || e.altKey) {
        return;
      } else if (key === "delete" || key === "backspace") {
        if (selection.length > 0) {
          handled();
          apply((d) => clearNotes(d, selection));
        }
      } else if (key === "escape") {
        setSelection([]);
        setRenaming(null);
        setMoveFrom(null);
      } else if (key === "f2" && anchor !== null) {
        handled();
        startRename(anchor);
      } else if (key === "arrowup") {
        handled();
        moveSelection(-1, 0, e.shiftKey);
      } else if (key === "arrowdown") {
        handled();
        moveSelection(1, 0, e.shiftKey);
      } else if (key === "arrowleft") {
        handled();
        moveSelection(0, -1, e.shiftKey);
      } else if (key === "arrowright") {
        handled();
        moveSelection(0, 1, e.shiftKey);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // A reload or leaving the site fires `beforeunload`; an in-app link is a
  // client-side route change and never does, so those are caught on the
  // click instead — the same pair of guards the dashboard's edit mode has.
  React.useEffect(() => {
    if (!dirty) return;
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const link = (e.target as HTMLElement | null)?.closest?.("a[href]");
      if (!(link instanceof HTMLAnchorElement) || link.target === "_blank" || link.download) return;
      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return;
      e.preventDefault();
      e.stopPropagation();
      setDialog({
        kind: "confirm",
        title: "Leave without saving?",
        body: `“${draft.name}” has changes that have not been saved.`,
        confirmLabel: "Leave",
        onConfirm: () => router.push(url.pathname + url.search + url.hash),
      });
    };
    window.addEventListener("beforeunload", onUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty, draft.name, router]);

  /* ----------------------------- view ----------------------------- */

  const lowest = doc.baseNote;
  const highest = Math.max(...visibleNotes(doc.baseNote));
  const dragged = drag ? (doc.pads[drag.from] ?? null) : null;

  return (
    <div ref={rootRef} className="pad-studio @container rounded-2xl p-3 sm:p-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2 pb-3">
        <h1 className="mr-1 text-base font-semibold tracking-tight">Pad Layout Designer</h1>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className="max-w-[16rem] min-w-0">
              <span className="truncate">{draft.name}</span>
              {dirty && (
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" aria-label="Unsaved changes" />
              )}
              <ChevronDown className="h-3.5 w-3.5 shrink-0" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="max-h-[70vh] w-64 overflow-y-auto">
            {layouts.map((l) => (
              <DropdownMenuItem key={l.id} onSelect={() => switchTo(l)}>
                <span className={cn("truncate", l.id === draft.id && "font-semibold")}>
                  {l.id === draft.id ? draft.name : l.name}
                </span>
              </DropdownMenuItem>
            ))}
            {draft.id === null && (
              <DropdownMenuItem disabled>
                <span className="truncate font-semibold">{draft.name}</span>
                <span className="ml-auto text-xs">not saved</span>
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onSelect={() => guard(() => setDialog({ kind: "name", mode: "new", initial: "" }))}
            >
              New layout…
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={duplicate}>Duplicate</DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => setDialog({ kind: "name", mode: "rename", initial: draft.name })}
            >
              Rename…
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={remove} className="text-danger">
              Delete…
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <div className="flex items-center gap-1">
          <Button
            variant="outline"
            size="icon"
            className="h-8 w-8"
            onClick={doUndo}
            disabled={!canUndo(draft.history)}
            aria-label="Undo"
            title="Undo (⌘Z)"
          >
            <Undo2 className="h-4 w-4" />
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="h-8 w-8"
            onClick={doRedo}
            disabled={!canRedo(draft.history)}
            aria-label="Redo"
            title="Redo (⇧⌘Z)"
          >
            <Redo2 className="h-4 w-4" />
          </Button>
        </div>

        <div className="ml-auto flex items-center gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm">
                <Download className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Export / Import</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuItem onSelect={exportImage}>Image — Push + Drum Rack (PNG)</DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => downloadText(layoutTableCsv(doc), `${slug}.csv`, "text/csv;charset=utf-8")}
              >
                Table — placement list (CSV)
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() =>
                  downloadText(exportPadLayoutJson(draft.name, doc), `${slug}.json`, "application/json")
                }
              >
                Layout file (JSON)
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => fileInputRef.current?.click()}>
                Import a layout file…
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            aria-label="Import a pad layout file"
            onChange={(e) => {
              const file = e.currentTarget.files?.[0];
              e.currentTarget.value = "";
              if (file) void importFile(file);
            }}
          />
          <Button size="sm" onClick={() => void save()} disabled={!canSave || saving}>
            <Save className="h-3.5 w-3.5" />
            {saving ? "Saving…" : dirty || draft.id === null ? "Save" : "Saved"}
          </Button>
        </div>
      </div>

      {status !== "ok" && (
        <p role="status" className="mb-3 rounded-lg border border-border bg-surface-2 px-3 py-2 text-sm">
          {status === "missing"
            ? "Saving is off until supabase/migrations/0039_pad_layouts.sql is applied. Everything else works — export a layout file to keep your work."
            : "Your saved layouts could not be loaded, so saving is off for now. Reload to try again; export a layout file to keep anything you make here."}
        </p>
      )}

      <div className="grid items-stretch gap-3 @3xl:grid-cols-[minmax(0,1fr)_15rem] @5xl:grid-cols-[minmax(0,1fr)_18rem_15rem]">
        {/* Push Layout */}
        <section aria-label="Push Layout" className="order-1 scroll-mt-20 rounded-xl border border-border bg-surface p-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pb-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Push Layout
            </h2>
            <div className="flex items-center gap-1" role="group" aria-label="Visible note range">
              <RangeButton label="Down 16 notes" onClick={() => shiftBase(-16)} disabled={!canShiftBaseNote(lowest, -16)}>
                <ChevronsDown className="h-4 w-4" />
              </RangeButton>
              <RangeButton label="Down one row (4 notes)" onClick={() => shiftBase(-4)} disabled={!canShiftBaseNote(lowest, -4)}>
                <ChevronDown className="h-4 w-4" />
              </RangeButton>
              <span className="min-w-[5.5rem] px-1 text-center font-mono text-xs" aria-live="polite">
                {midiNoteName(lowest)} – {midiNoteName(highest)}
              </span>
              <RangeButton label="Up one row (4 notes)" onClick={() => shiftBase(4)} disabled={!canShiftBaseNote(lowest, 4)}>
                <ChevronUp className="h-4 w-4" />
              </RangeButton>
              <RangeButton label="Up 16 notes" onClick={() => shiftBase(16)} disabled={!canShiftBaseNote(lowest, 16)}>
                <ChevronsUp className="h-4 w-4" />
              </RangeButton>
              {lowest !== PUSH_64_PADS.defaultBaseNote && (
                <button
                  type="button"
                  className="ml-1 rounded px-1.5 py-1 text-xs font-medium text-primary underline-offset-2 hover:underline"
                  onClick={() => apply((d) => setBaseNote(d, PUSH_64_PADS.defaultBaseNote))}
                >
                  Back to C1
                </button>
              )}
            </div>
            <button
              type="button"
              aria-pressed={multi}
              onClick={() => setMulti((v) => !v)}
              className={cn(
                "ml-auto hidden items-center gap-1.5 rounded-md border px-2 py-1 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:inline-flex",
                multi
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border text-muted-foreground",
              )}
            >
              <SquareStack className="h-3.5 w-3.5" />
              Select several
            </button>
            <button
              type="button"
              aria-pressed={showLabels}
              onClick={() => setShowLabels((v) => !v)}
              className="ml-auto inline-flex items-center gap-1.5 rounded-md border border-border px-2 py-1 text-xs text-muted-foreground outline-none pointer-coarse:ml-0 hover:bg-surface-2 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
            >
              {showLabels ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
              Note labels
            </button>
          </div>
          {moveFrom !== null && (
            <p
              role="status"
              className="mb-3 flex items-center justify-between gap-2 rounded-lg border border-primary/60 bg-primary/10 px-3 py-2 text-sm"
            >
              <span>
                Tap where{" "}
                <strong>{doc.pads[moveFrom]?.name || midiNoteName(moveFrom)}</strong> should go.
              </span>
              <button
                type="button"
                className="font-medium text-primary underline-offset-2 hover:underline"
                onClick={() => setMoveFrom(null)}
              >
                Cancel
              </button>
            </p>
          )}
          <PushGrid
            grid={grid}
            selection={selectionSet}
            hovered={hovered?.note ?? null}
            dragFrom={drag?.from ?? null}
            dragOver={drag?.over ?? null}
            moveFrom={moveFrom}
            showLabels={showLabels}
            renaming={renaming}
            bind={bind}
            onHover={(note) => setHovered(note === null ? null : { note, from: "push" })}
            onRename={(note, name) => {
              apply((d) => renameNotes(d, [note], name));
              setRenaming(null);
              focusPad(note);
            }}
            onCancelRename={() => setRenaming(null)}
          />
        </section>

        {/* Drum Rack */}
        <section
          aria-label="Drum Rack"
          className="order-3 rounded-xl border border-border bg-surface p-3 @3xl:relative @3xl:col-span-2 @3xl:h-[30rem] @3xl:p-0 @5xl:order-2 @5xl:col-span-1 @5xl:h-auto @5xl:min-h-[26rem]"
        >
          <div className="flex flex-col @3xl:absolute @3xl:inset-3">
            <h2 className="pb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Drum Rack <span className="font-normal normal-case tracking-normal">· 128 cells</span>
            </h2>
            <div className="min-h-0 @3xl:flex-1">
              <DrumRack
                blocks={blocks}
                selection={selectionSet}
                hovered={hovered?.note ?? null}
                dragFrom={drag?.from ?? null}
                dragOver={drag?.over ?? null}
                moveFrom={moveFrom}
                revealNote={hovered?.from === "push" ? hovered.note : null}
                baseNote={doc.baseNote}
                bind={bind}
                onHover={(note) => setHovered(note === null ? null : { note, from: "rack" })}
              />
            </div>
          </div>
        </section>

        {/* Pad Inspector */}
        <section
          aria-label="Pad Inspector"
          className="order-2 rounded-xl border border-border bg-surface p-3 @5xl:order-3"
        >
          <h2 className="pb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Pad Inspector
          </h2>
          <PadInspector
            doc={doc}
            selection={selection}
            canPaste={clipboard !== null && selection.length > 0}
            nameInputRef={nameInputRef}
            onRename={(name) => apply((d) => renameNotes(d, selection, name))}
            onCategory={(category) => apply((d) => setCategory(d, selection, category))}
            onColor={(color) => apply((d) => setColor(d, selection, color))}
            onMove={() => {
              setMoveFrom(selection[0] ?? null);
              // On a phone the grid may be off screen above the inspector;
              // the next tap has to land on it.
              const grid = rootRef.current?.querySelector('[aria-label="Push Layout"]');
              if (grid && grid.getBoundingClientRect().top < 0) {
                grid.scrollIntoView({ block: "start", behavior: "smooth" });
              }
            }}
            onCopy={copySelection}
            onCut={() => {
              if (copySelection()) apply((d) => clearNotes(d, selection));
            }}
            onPaste={pasteAtSelection}
            onClear={() => apply((d) => clearNotes(d, selection))}
            onShowOnPush={showOnPush}
          />
        </section>
      </div>

      {/* What is being carried, following the pointer. */}
      {drag && (
        <div
          aria-hidden
          className="pointer-events-none fixed z-50 max-w-[10rem] -translate-x-1/2 -translate-y-1/2 truncate rounded-lg px-2.5 py-1.5 text-xs font-semibold shadow-xl ring-2 ring-white/80"
          style={{
            left: drag.x,
            top: drag.y,
            backgroundColor: padColor(dragged),
            color: padTextColor(padColor(dragged)),
          }}
        >
          {dragged?.name || midiNoteName(drag.from)}
        </div>
      )}

      {/* Confirmations */}
      <Dialog open={dialog?.kind === "confirm"} onOpenChange={(open) => !open && setDialog(null)}>
        {dialog?.kind === "confirm" && (
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{dialog.title}</DialogTitle>
              <DialogDescription>{dialog.body}</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="ghost" onClick={() => setDialog(null)}>
                Cancel
              </Button>
              {dialog.alternative && (
                <Button
                  variant="outline"
                  onClick={() => {
                    const choose = dialog.alternative!.onChoose;
                    setDialog(null);
                    choose();
                  }}
                >
                  {dialog.alternative.label}
                </Button>
              )}
              <Button
                variant="danger"
                onClick={() => {
                  const confirm = dialog.onConfirm;
                  setDialog(null);
                  confirm();
                }}
              >
                {dialog.confirmLabel}
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>

      {/* New / rename */}
      <Dialog open={dialog?.kind === "name"} onOpenChange={(open) => !open && setDialog(null)}>
        {dialog?.kind === "name" && (
          <DialogContent>
            <form
              className="grid gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                const value = String(new FormData(e.currentTarget).get("name") ?? "");
                if (submitName(dialog.mode, value)) setDialog(null);
              }}
            >
              <DialogHeader>
                <DialogTitle>{dialog.mode === "new" ? "New pad layout" : "Rename layout"}</DialogTitle>
                <DialogDescription>
                  {dialog.mode === "new"
                    ? "Starts empty at C1. It is saved when you press Save."
                    : "The new name is kept when you next save."}
                </DialogDescription>
              </DialogHeader>
              <Input
                name="name"
                aria-label="Layout name"
                defaultValue={dialog.initial}
                placeholder="e.g. Live set — finger drums"
                maxLength={60}
                autoFocus
              />
              <DialogFooter>
                <Button type="button" variant="ghost" onClick={() => setDialog(null)}>
                  Cancel
                </Button>
                <Button type="submit">{dialog.mode === "new" ? "Create" : "Rename"}</Button>
              </DialogFooter>
            </form>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}

function RangeButton({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-border text-muted-foreground outline-none hover:bg-surface-2 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-35"
    >
      {children}
    </button>
  );
}
