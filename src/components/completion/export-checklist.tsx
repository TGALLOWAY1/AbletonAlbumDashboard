"use client";

import { useId, useOptimistic, useState, useTransition } from "react";
import { ArrowDown, ArrowUp, Check, ListChecks, Plus, X } from "lucide-react";
import {
  resetExportChecks,
  saveExportChecks,
  setExportCheck,
} from "@/app/actions/export-checks";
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
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  MAX_EXPORT_CHECK_LABEL,
  MAX_EXPORT_CHECKS,
  moveCheck,
  type ExportCheckItem,
  type ExportChecklist as Checklist,
} from "@/lib/export-checks";
import { cn } from "@/lib/utils";

const EDIT_BUTTON_ID = "export-checks-edit";

/**
 * The export checklist on the finish line: this song's ticks over the user's
 * own list (migration 0044).
 *
 * Ticking is optimistic and per song. The list itself is edited in a dialog
 * and is the same for every song — the page says so, because "I removed it
 * here and it vanished everywhere" would otherwise be a surprise.
 *
 * It renders its own "Edit checklist" trigger (see CLAUDE.md: a trigger
 * handed in from a server component through a Slot is left out of the
 * server's HTML).
 */
export function ExportChecklist({
  trackId,
  checklist,
  readOnly = false,
}: {
  trackId: string;
  checklist: Checklist;
  /** A finished song's checklist is a record; ticks stay, the boxes rest. */
  readOnly?: boolean;
}) {
  const { toast } = useToast();
  const [, startTransition] = useTransition();
  const [editing, setEditing] = useState(false);
  const [items, applyTick] = useOptimistic<
    ExportCheckItem[],
    { key: string; checked: boolean }
  >(checklist.items, (state, change) =>
    state.map((item) =>
      item.key === change.key
        ? { ...item, checkedAt: change.checked ? new Date().toISOString() : null }
        : item,
    ),
  );
  const done = items.filter((i) => i.checkedAt != null).length;

  const toggle = (item: ExportCheckItem) => {
    const checked = item.checkedAt == null;
    startTransition(async () => {
      applyTick({ key: item.key, checked });
      try {
        const { error } = await setExportCheck(trackId, item.key, checked);
        if (error) toast(error);
      } catch {
        toast("Could not reach the server. Please try again.");
      }
    });
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p className="text-sm text-muted-foreground tabular-nums">
          {done} of {items.length} checked
        </p>
        <Button
          id={EDIT_BUTTON_ID}
          variant="ghost"
          size="sm"
          className="-mr-2 pointer-coarse:h-11"
          onClick={() => setEditing(true)}
        >
          <ListChecks className="h-4 w-4" aria-hidden />
          Edit checklist
        </Button>
      </div>

      <ul className="flex flex-col divide-y divide-border">
        {items.map((item) => {
          const checked = item.checkedAt != null;
          return (
            <li key={item.key}>
              <button
                type="button"
                role="checkbox"
                aria-checked={checked}
                disabled={readOnly}
                onClick={() => toggle(item)}
                className="flex min-h-11 w-full items-center gap-3 rounded-md py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring enabled:hover:bg-surface-2/60 disabled:cursor-default"
              >
                <span
                  aria-hidden
                  className={cn(
                    "flex h-5 w-5 shrink-0 items-center justify-center rounded border",
                    checked
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-surface-2",
                  )}
                >
                  {checked && <Check className="h-3.5 w-3.5" />}
                </span>
                <span
                  className={cn(
                    "min-w-0 flex-1 text-sm wrap-anywhere",
                    checked && "text-muted-foreground",
                  )}
                >
                  {item.label}
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      <p className="text-xs text-muted-foreground">
        The list is yours and is the same for every song; the ticks belong to this one.
      </p>

      {editing && (
        <EditChecklistDialog
          items={checklist.items}
          custom={checklist.custom}
          onClose={() => setEditing(false)}
        />
      )}
    </div>
  );
}

type DraftItem = { id: string; key?: string; label: string };

/**
 * Rewrite the list: reword, reorder, remove, add. Edits a draft — nothing is
 * written until Save, which is what makes Cancel honest. A check that keeps
 * its place in the draft keeps its key, so rewording one does not untick it.
 */
function EditChecklistDialog({
  items,
  custom,
  onClose,
}: {
  items: ExportCheckItem[];
  custom: boolean;
  onClose: () => void;
}) {
  const id = useId();
  const { toast } = useToast();
  const [pending, startTransition] = useTransition();
  const [draft, setDraft] = useState<DraftItem[]>(() =>
    items.map((item) => ({ id: item.key, key: item.key, label: item.label })),
  );
  const [adding, setAdding] = useState("");
  const [serial, setSerial] = useState(0);
  const full = draft.length >= MAX_EXPORT_CHECKS;

  const add = () => {
    const label = adding.trim();
    if (!label || full) return;
    setDraft((prev) => [...prev, { id: `new-${serial}`, label }]);
    setSerial((n) => n + 1);
    setAdding("");
  };

  const save = () => {
    // A line typed but not yet added is saved too — pressing Save with text
    // in the field means "and this one".
    const typed = adding.trim();
    const list = typed && !full ? [...draft, { id: "typed", label: typed }] : draft;
    startTransition(async () => {
      try {
        const { error } = await saveExportChecks(
          list.map((item) => ({ key: item.key, label: item.label })),
        );
        if (error) {
          toast(error);
          return;
        }
        onClose();
      } catch {
        toast("Could not reach the server. Please try again.");
      }
    });
  };

  const reset = () => {
    startTransition(async () => {
      try {
        const { error } = await resetExportChecks();
        if (error) {
          toast(error);
          return;
        }
        onClose();
      } catch {
        toast("Could not reach the server. Please try again.");
      }
    });
  };

  return (
    <Dialog open onOpenChange={(next) => !next && !pending && onClose()}>
      <DialogContent
        className="max-w-lg"
        // Focus the dialog itself, not its first field: on a phone that
        // raised the keyboard over the list before anything had been read.
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          (e.currentTarget as HTMLElement).focus();
        }}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          document.getElementById(EDIT_BUTTON_ID)?.focus();
        }}
      >
        <DialogHeader className="pr-10">
          <DialogTitle>Export checklist</DialogTitle>
          <DialogDescription>
            What you check before calling a song finished. One list for every song — rewording a
            check keeps the ticks it already has.
          </DialogDescription>
        </DialogHeader>

        <ul className="flex max-h-[50vh] flex-col gap-2 overflow-y-auto pr-1">
          {draft.map((item, index) => (
            <li key={item.id} className="flex items-start gap-1.5">
              {/* A textarea, not an input: a check is a sentence, and on a
                  phone an input showed its first twenty characters. It grows
                  with its text where the browser can size a field by content
                  and is two lines where it cannot. Line breaks are folded to
                  spaces on save. */}
              <Textarea
                value={item.label}
                rows={2}
                maxLength={MAX_EXPORT_CHECK_LABEL}
                aria-label={`Check ${index + 1}`}
                onChange={(e) =>
                  setDraft((prev) =>
                    prev.map((d) => (d.id === item.id ? { ...d, label: e.target.value } : d)),
                  )
                }
                className="min-h-9 min-w-0 flex-1 resize-none py-1.5 field-sizing-content"
              />
              <Button
                variant="ghost"
                size="icon"
                className="h-9 w-8 shrink-0 pointer-coarse:h-11"
                disabled={index === 0}
                onClick={() => setDraft((prev) => moveCheck(prev, index, -1))}
                aria-label={`Move "${item.label}" up`}
              >
                <ArrowUp className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-9 w-8 shrink-0 pointer-coarse:h-11"
                disabled={index === draft.length - 1}
                onClick={() => setDraft((prev) => moveCheck(prev, index, 1))}
                aria-label={`Move "${item.label}" down`}
              >
                <ArrowDown className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-9 w-8 shrink-0 pointer-coarse:h-11"
                disabled={draft.length === 1}
                onClick={() => setDraft((prev) => prev.filter((d) => d.id !== item.id))}
                aria-label={`Remove "${item.label}"`}
              >
                <X className="h-4 w-4" />
              </Button>
            </li>
          ))}
        </ul>

        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <Input
            id={`${id}-add`}
            value={adding}
            maxLength={MAX_EXPORT_CHECK_LABEL}
            placeholder={full ? `The list is full (${MAX_EXPORT_CHECKS})` : "Add a check…"}
            aria-label="New check"
            disabled={full}
            onChange={(e) => setAdding(e.target.value)}
            className="min-w-0 flex-1 pointer-coarse:h-11"
          />
          <Button
            type="submit"
            variant="outline"
            disabled={full || !adding.trim()}
            className="shrink-0 pointer-coarse:h-11"
          >
            <Plus className="h-4 w-4" aria-hidden />
            Add
          </Button>
        </form>

        <DialogFooter className="gap-2 sm:justify-between">
          <Button
            variant="ghost"
            onClick={reset}
            disabled={pending || !custom}
            title={custom ? undefined : "This is already the built-in list"}
            className="pointer-coarse:h-11"
          >
            Reset to the built-in list
          </Button>
          <div className="flex gap-2">
            <Button
              variant="ghost"
              onClick={onClose}
              disabled={pending}
              className="pointer-coarse:h-11"
            >
              Cancel
            </Button>
            <Button onClick={save} disabled={pending} className="pointer-coarse:h-11">
              {pending ? "Saving…" : "Save"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
