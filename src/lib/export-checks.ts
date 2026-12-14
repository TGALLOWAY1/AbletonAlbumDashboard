import { z } from "zod";

/**
 * The export checklist (migration 0044): what to check before a song is
 * called finished, and which of them a song has passed. Pure, like
 * `completion.ts`, which reads its result for the finish line's third step.
 *
 * Two things are stored and they are deliberately separate. The **list** is
 * the user's and is the same for every song — a habit, not a property of one
 * track. The **ticks** are per song. A tick points at a check by `key`, a
 * short stable string, never by row id or by label: the list is replaced
 * whole on every save, and renaming "Checked in mono" must not untick it on
 * the six songs that passed.
 *
 * Nothing stored is the same as the built-in list, so a database with no
 * rows — or without the table at all — still shows a checklist.
 */

export const MAX_EXPORT_CHECKS = 20;
export const MAX_EXPORT_CHECK_LABEL = 120;

export type ExportCheck = { key: string; label: string };

/**
 * The built-in list. The keys are permanent — they are what ticks point at —
 * so a label here can be reworded but a key cannot be renamed without
 * unticking it everywhere.
 */
export const DEFAULT_EXPORT_CHECKS: readonly ExportCheck[] = [
  { key: "mono", label: "Checked in mono — nothing important disappears" },
  { key: "clipping", label: "No clipping on the master; peaks under the ceiling" },
  { key: "loudness", label: "Loudness compared against a reference track" },
  { key: "heads_tails", label: "Clean start and end — no clicks, cut-off tails or dead air" },
  { key: "formats", label: "Exported in every format needed" },
  { key: "naming", label: "Files named with the song and the version" },
  { key: "collected", label: "Project saved with Collect All and Save" },
];

const KEY_PATTERN = /^[a-z0-9_-]{1,64}$/;

export function isExportCheckKey(value: unknown): value is string {
  return typeof value === "string" && KEY_PATTERN.test(value);
}

/** A key for a check the user just added. Never collides with a built-in. */
export function newExportCheckKey(): string {
  return `c_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
}

function cleanLabel(value: unknown): string {
  return typeof value === "string"
    ? value.replace(/\s+/g, " ").trim().slice(0, MAX_EXPORT_CHECK_LABEL)
    : "";
}

/**
 * Turn stored rows into a list that is safe to draw. Never throws.
 *
 * No rows (or nothing usable in them) is the built-in list. Otherwise rows
 * are taken in `sort_order`, and anything unreadable is dropped rather than
 * repaired: a blank label, a key that is not one, a second row with a key
 * already seen.
 */
export function readExportChecks(
  rows: readonly { key?: unknown; label?: unknown; sort_order?: unknown }[] | null | undefined,
): { checks: ExportCheck[]; custom: boolean } {
  const sorted = [...(rows ?? [])].sort(
    (a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0),
  );
  const seen = new Set<string>();
  const checks: ExportCheck[] = [];
  for (const row of sorted) {
    const label = cleanLabel(row.label);
    if (!label || !isExportCheckKey(row.key) || seen.has(row.key)) continue;
    seen.add(row.key);
    checks.push({ key: row.key, label });
    if (checks.length === MAX_EXPORT_CHECKS) break;
  }
  return checks.length > 0
    ? { checks, custom: true }
    : { checks: DEFAULT_EXPORT_CHECKS.map((c) => ({ ...c })), custom: false };
}

export type ExportCheckItem = ExportCheck & {
  /** When this song passed it, or null while it has not. */
  checkedAt: string | null;
};

export type ExportChecklist = {
  items: ExportCheckItem[];
  /** How many are unticked. */
  open: number;
  total: number;
  /** Whether the list is the user's own rather than the built-in one. */
  custom: boolean;
};

/**
 * One song's checklist: the list, with this song's ticks laid over it. A tick
 * for a check that is no longer on the list is left out — it is not lost,
 * and comes back if the check does.
 */
export function exportChecklist(
  list: { checks: readonly ExportCheck[]; custom: boolean },
  ticks: readonly { check_key: string; checked_at: string | null }[],
): ExportChecklist {
  const tickedAt = new Map<string, string>();
  for (const tick of ticks) {
    if (tick.checked_at) tickedAt.set(tick.check_key, tick.checked_at);
  }
  const items = list.checks.map((check) => ({
    ...check,
    checkedAt: tickedAt.get(check.key) ?? null,
  }));
  return {
    items,
    open: items.filter((i) => i.checkedAt == null).length,
    total: items.length,
    custom: list.custom,
  };
}

/** The checklist of a track nothing is known about: the built-ins, unticked. */
export function defaultExportChecklist(): ExportChecklist {
  return exportChecklist(readExportChecks(null), []);
}

/** Labels of what is still unticked, in list order — what the planner reads. */
export function openExportChecks(checklist: ExportChecklist): string[] {
  return checklist.items.filter((i) => i.checkedAt == null).map((i) => i.label);
}

// ---------------------------------------------------------------- editing ----

/**
 * What the editor sends: the whole list, in order. A check that was already
 * on the list carries its key so its ticks survive a rename; a new one has
 * none and is given one on the server.
 */
export const saveExportChecksSchema = z
  .array(
    z.object({
      key: z
        .string()
        .regex(KEY_PATTERN, "That check could not be saved. Remove it and add it again.")
        .optional(),
      label: z
        .string()
        .trim()
        .min(1, "A check needs a few words — or remove the empty one.")
        .max(
          MAX_EXPORT_CHECK_LABEL,
          `Keep a check under ${MAX_EXPORT_CHECK_LABEL} characters.`,
        ),
    }),
  )
  .min(1, "Keep at least one check — or reset to the built-in list.")
  .max(MAX_EXPORT_CHECKS, `Keep the list to ${MAX_EXPORT_CHECKS} checks.`);

export type SaveExportChecksInput = z.infer<typeof saveExportChecksSchema>;

/**
 * The rows to store for a saved list: every check keyed, keys unique. A
 * repeated key keeps its first holder and the rest are re-keyed as new — two
 * checks sharing a key would share a tick.
 */
export function toStoredExportChecks(
  input: SaveExportChecksInput,
  makeKey: () => string = newExportCheckKey,
): ExportCheck[] {
  const seen = new Set<string>();
  return input.map((item) => {
    let key = item.key && !seen.has(item.key) ? item.key : makeKey();
    while (seen.has(key)) key = makeKey();
    seen.add(key);
    return { key, label: item.label.replace(/\s+/g, " ").trim() };
  });
}

/** Move one entry of a list by one place; the same array if it cannot move. */
export function moveCheck<T>(list: readonly T[], index: number, delta: -1 | 1): T[] {
  const target = index + delta;
  if (index < 0 || index >= list.length || target < 0 || target >= list.length) {
    return list as T[];
  }
  const next = [...list];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}
