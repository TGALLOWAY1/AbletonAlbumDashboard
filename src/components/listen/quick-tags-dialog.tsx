"use client";

import { useId, useState, useTransition } from "react";
import { ArrowDown, ArrowUp, X } from "lucide-react";
import { resetQuickTags, saveQuickTags } from "@/app/actions/listening";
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
import { Label } from "@/components/ui/label";
import {
  DEFAULT_QUICK_TAGS,
  MAX_QUICK_TAGS,
  MAX_TAG_LABEL_LENGTH,
  OBSERVATION_CATEGORY_INFO,
  sameQuickTags,
  TAG_CATEGORIES,
  type ObservationCategory,
  type QuickTag,
} from "@/lib/observations";
import { cn } from "@/lib/utils";

const SELECT_CLASS =
  "h-9 min-w-0 rounded-md border border-border bg-surface-2 px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-10";

const CUSTOM = "__custom";

/**
 * Choose the capture row: which tags get a button, and in what order.
 *
 * The row is the user's — the buttons they reach for while the song plays —
 * but the *categories* stay a list in code, so an observation always belongs
 * to one of the eleven kinds the refinement workspace can group by. A custom
 * button is a new label under an existing category, never a new category.
 *
 * Edits a draft; nothing is written until Save, and Reset puts the built-in
 * six back.
 */
export function QuickTagsDialog({ tags, onClose }: { tags: QuickTag[]; onClose: () => void }) {
  const id = useId();
  const { toast } = useToast();
  const [pending, startTransition] = useTransition();
  const [draft, setDraft] = useState<QuickTag[]>(tags);
  const [category, setCategory] = useState<ObservationCategory>("fills");
  const [choice, setChoice] = useState<string>(OBSERVATION_CATEGORY_INFO.fills.tags[0]);
  const [custom, setCustom] = useState("");

  const full = draft.length >= MAX_QUICK_TAGS;
  const isDefault = sameQuickTags(draft, DEFAULT_QUICK_TAGS);

  const move = (index: number, delta: number) => {
    const to = index + delta;
    if (to < 0 || to >= draft.length) return;
    const next = [...draft];
    [next[index], next[to]] = [next[to], next[index]];
    setDraft(next);
  };

  const add = () => {
    const label = (choice === CUSTOM ? custom : choice).trim();
    if (!label) {
      toast("Give the button a name.");
      return;
    }
    if (draft.some((tag) => tag.label.toLowerCase() === label.toLowerCase())) {
      toast("That button is already in the row.");
      return;
    }
    setDraft([...draft, { category, label }]);
    setCustom("");
  };

  const finish = (action: () => Promise<{ error: string | null }>) => {
    startTransition(async () => {
      const { error } = await action();
      if (error) {
        toast(error);
        return;
      }
      onClose();
    });
  };

  return (
    <Dialog open onOpenChange={(next) => !next && !pending && onClose()}>
      <DialogContent
        className="max-w-md"
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          document.getElementById("quick-tags-customize")?.focus();
        }}
      >
        <DialogHeader className="pr-10">
          <DialogTitle>Capture buttons</DialogTitle>
          <DialogDescription>
            Up to {MAX_QUICK_TAGS} buttons, in the order they appear. Every other tag stays one tap
            away under &ldquo;More tags&rdquo;.
          </DialogDescription>
        </DialogHeader>

        <ul className="flex flex-col divide-y divide-border rounded-lg border border-border">
          {draft.map((tag, index) => (
            <li key={`${tag.category}:${tag.label}`} className="flex items-center gap-2 px-2 py-1.5">
              <span className="w-4 text-center text-xs tabular-nums text-muted-foreground">{index + 1}</span>
              <span className={cn("h-2 w-2 shrink-0 rounded-full", OBSERVATION_CATEGORY_INFO[tag.category].dot)} />
              <span className="min-w-0 flex-1 truncate text-sm">
                {tag.label}
                <span className="text-muted-foreground"> · {OBSERVATION_CATEGORY_INFO[tag.category].label}</span>
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                disabled={index === 0}
                aria-label={`Move ${tag.label} up`}
                onClick={() => move(index, -1)}
              >
                <ArrowUp className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                disabled={index === draft.length - 1}
                aria-label={`Move ${tag.label} down`}
                onClick={() => move(index, 1)}
              >
                <ArrowDown className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                disabled={draft.length === 1}
                aria-label={`Remove ${tag.label}`}
                onClick={() => setDraft(draft.filter((_, i) => i !== index))}
              >
                <X className="h-4 w-4" />
              </Button>
            </li>
          ))}
        </ul>

        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-category`}>Add a button</Label>
          <div className="flex flex-wrap gap-2">
            <select
              id={`${id}-category`}
              aria-label="Category"
              className={SELECT_CLASS}
              value={category}
              disabled={full}
              onChange={(e) => {
                const next = e.target.value as ObservationCategory;
                setCategory(next);
                setChoice(OBSERVATION_CATEGORY_INFO[next].tags[0] ?? CUSTOM);
              }}
            >
              {TAG_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {OBSERVATION_CATEGORY_INFO[c].label}
                </option>
              ))}
            </select>
            <select
              aria-label="Tag"
              className={cn(SELECT_CLASS, "flex-1")}
              value={choice}
              disabled={full}
              onChange={(e) => setChoice(e.target.value)}
            >
              {OBSERVATION_CATEGORY_INFO[category].tags.map((label) => (
                <option key={label} value={label}>
                  {label}
                </option>
              ))}
              <option value={CUSTOM}>Your own…</option>
            </select>
            <Button type="button" variant="outline" disabled={full} onClick={add}>
              Add
            </Button>
          </div>
          {choice === CUSTOM && (
            <Input
              aria-label="Your own tag"
              placeholder="e.g. Tighten the kick"
              value={custom}
              maxLength={MAX_TAG_LABEL_LENGTH}
              disabled={full}
              onChange={(e) => setCustom(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  add();
                }
              }}
            />
          )}
          {full && (
            <p className="text-xs text-muted-foreground">
              The row is full. Remove a button to add another.
            </p>
          )}
        </div>

        <DialogFooter className="gap-2 sm:justify-between">
          <Button
            type="button"
            variant="ghost"
            disabled={pending || isDefault}
            onClick={() => finish(resetQuickTags)}
          >
            Reset to defaults
          </Button>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose} disabled={pending}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={pending || sameQuickTags(draft, tags)}
              onClick={() => finish(() => (isDefault ? resetQuickTags() : saveQuickTags(draft)))}
            >
              {pending ? "Saving…" : "Save"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
