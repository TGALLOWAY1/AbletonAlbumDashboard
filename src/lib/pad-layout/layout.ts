import { z } from "zod";
import {
  GRID_COLS,
  GRID_ROWS,
  PUSH_64_PADS,
  clampBaseNote,
  isValidNote,
  midiNoteName,
  noteToPad,
  padToNote,
  rackBlocks,
  type PadCoord,
  type PadMapping,
} from "@/lib/pad-layout/mapping";

/**
 * The Pad Layout Designer's document, and every edit that can be made to it.
 *
 * A layout says which instrument sits on which Drum Rack cell. It is keyed by
 * **MIDI note number**, never by where a pad is on screen: `pads[36]` is the
 * cell at C1 whatever Push happens to be showing. That is why scrolling the
 * visible range (`baseNote`) is a change of view and cannot move, drop or
 * duplicate an assignment — the Push grid and the Drum Rack are two drawings
 * of this one record (`pushView`, `rackView`), which is also what keeps them
 * in step without any syncing code.
 *
 * Every edit is a pure function that returns a new document, or the *same*
 * object when it changed nothing — the undo history relies on that to skip
 * no-op steps. Like `task-order.ts` and `dashboard/grid.ts`, nothing here
 * touches React or the database.
 */

export const PAD_LAYOUT_VERSION = 1;
export const MAX_PAD_LAYOUTS = 50;
export const MAX_PAD_NAME_LENGTH = 40;
export const DEFAULT_PAD_LAYOUT_NAME = "Untitled layout";

export const PAD_CATEGORIES = [
  { key: "drums", label: "Drums", colorName: "Orange", color: "#ff8a1f" },
  { key: "cymbals", label: "Cymbals", colorName: "Peach", color: "#ffbf99" },
  { key: "bass", label: "Bass", colorName: "Purple", color: "#a36bf2" },
  { key: "melodic", label: "Melodic", colorName: "Green", color: "#3fd47a" },
  { key: "backing", label: "Backing tracks", colorName: "Blue", color: "#3d9bff" },
  { key: "fx", label: "FX", colorName: "Yellow", color: "#ffd83d" },
  { key: "control", label: "Performance controls", colorName: "White", color: "#f4f4f2" },
] as const;

export type PadCategory = (typeof PAD_CATEGORIES)[number]["key"] | "none";

export const UNASSIGNED_COLOR = "#3a3a3d";
export const UNASSIGNED_LABEL = "Unassigned";

const CATEGORY_KEYS = new Set<string>(PAD_CATEGORIES.map((c) => c.key));

export function isPadCategory(value: unknown): value is PadCategory {
  return value === "none" || (typeof value === "string" && CATEGORY_KEYS.has(value));
}

export function categoryLabel(category: PadCategory): string {
  return PAD_CATEGORIES.find((c) => c.key === category)?.label ?? UNASSIGNED_LABEL;
}

export function categoryColor(category: PadCategory): string {
  return PAD_CATEGORIES.find((c) => c.key === category)?.color ?? UNASSIGNED_COLOR;
}

/**
 * Colours a pad can be given by hand, beyond its category's own: the eight
 * category colours first, then extra hues from PushFlow's Sound palette
 * (chosen there to stay apart for common colour-vision deficiencies) for
 * telling two pads of one category apart.
 */
export const PAD_COLOR_SWATCHES: readonly { name: string; color: string }[] = [
  ...PAD_CATEGORIES.map((c) => ({ name: c.colorName, color: c.color })),
  { name: "Dark gray", color: UNASSIGNED_COLOR },
  { name: "Red", color: "#ff5a5f" },
  { name: "Pink", color: "#ff8fc7" },
  { name: "Aqua", color: "#48f4ed" },
  { name: "Mint", color: "#6ff885" },
  { name: "Lavender", color: "#c3c1f9" },
  { name: "Sky", color: "#56b4e9" },
  { name: "Olive", color: "#a7b780" },
];

export type PadAssignment = {
  name: string;
  category: PadCategory;
  /** A colour chosen by hand; null means "the category's colour". */
  color: string | null;
};

export type PadLayoutDoc = {
  version: number;
  /** The note on Push's bottom-left pad. View state that travels with the layout. */
  baseNote: number;
  /** Assignments by MIDI note number. A note with no entry is unassigned. */
  pads: Record<number, PadAssignment>;
};

export type SavedPadLayout = {
  id: string;
  name: string;
  layout: PadLayoutDoc;
  updatedAt: string;
};

export function emptyPadLayout(mapping: PadMapping = PUSH_64_PADS): PadLayoutDoc {
  return { version: PAD_LAYOUT_VERSION, baseNote: mapping.defaultBaseNote, pads: {} };
}

/* ------------------------------------------------------------------ */
/* Colour                                                              */
/* ------------------------------------------------------------------ */

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

export function isHexColor(value: unknown): value is string {
  return typeof value === "string" && HEX_COLOR.test(value);
}

/** The colour a cell is drawn in: its own, else its category's, else dark gray. */
export function padColor(assignment: PadAssignment | null | undefined): string {
  if (!assignment) return UNASSIGNED_COLOR;
  return assignment.color ?? categoryColor(assignment.category);
}

/** Dark text on a light pad, light text on a dark one. */
export function padTextColor(background: string): string {
  if (!isHexColor(background)) return "#f4f4f2";
  const n = parseInt(background.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.3 ? "#141414" : "#f4f4f2";
}

/* ------------------------------------------------------------------ */
/* Reading stored or imported documents                                */
/* ------------------------------------------------------------------ */

export function cleanPadName(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, MAX_PAD_NAME_LENGTH);
}

/** An entry that says nothing is not an entry. */
function isBlank(a: PadAssignment): boolean {
  return a.name === "" && a.category === "none" && a.color === null;
}

function readAssignment(raw: unknown): PadAssignment | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const assignment: PadAssignment = {
    name: cleanPadName(r.name),
    category: isPadCategory(r.category) ? r.category : "none",
    color: isHexColor(r.color) ? r.color.toLowerCase() : null,
  };
  return isBlank(assignment) ? null : assignment;
}

/**
 * The only way a stored or imported layout enters the app, and it never
 * throws — the same contract as the dashboard's `readLayout`. Notes outside
 * 0–127 are dropped, unknown categories read as unassigned, a base note the
 * hardware could not be at is snapped to one it could. Something that is not
 * a layout at all comes back as an empty one with `fallback` set, so a caller
 * can tell "empty" from "unreadable".
 */
export function readPadLayout(
  raw: unknown,
  mapping: PadMapping = PUSH_64_PADS,
): { layout: PadLayoutDoc; fallback: boolean } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { layout: emptyPadLayout(mapping), fallback: true };
  }
  const r = raw as Record<string, unknown>;
  if (typeof r.version !== "number" || r.version > PAD_LAYOUT_VERSION || r.version < 1) {
    return { layout: emptyPadLayout(mapping), fallback: true };
  }
  const pads: Record<number, PadAssignment> = {};
  if (r.pads && typeof r.pads === "object" && !Array.isArray(r.pads)) {
    for (const [key, value] of Object.entries(r.pads as Record<string, unknown>)) {
      const note = Number(key);
      if (!/^\d+$/.test(key) || !isValidNote(note)) continue;
      const assignment = readAssignment(value);
      if (assignment) pads[note] = assignment;
    }
  }
  return {
    layout: {
      version: PAD_LAYOUT_VERSION,
      baseNote: clampBaseNote(Number(r.baseNote), mapping),
      pads,
    },
    fallback: false,
  };
}

export const padLayoutNameSchema = z
  .string()
  .trim()
  .min(1, "Give the layout a name.")
  .max(60, "Keep the layout name under 60 characters.");

/* ------------------------------------------------------------------ */
/* Edits                                                               */
/* ------------------------------------------------------------------ */

function sameAssignment(a: PadAssignment | undefined, b: PadAssignment | undefined) {
  if (!a || !b) return a === b;
  return a.name === b.name && a.category === b.category && a.color === b.color;
}

/** Write a batch of per-note results; returns `doc` itself if nothing differs. */
function withPads(
  doc: PadLayoutDoc,
  changes: Iterable<[number, PadAssignment | null]>,
): PadLayoutDoc {
  let pads: Record<number, PadAssignment> | null = null;
  for (const [note, next] of changes) {
    if (!isValidNote(note)) continue;
    const value = next && !isBlank(next) ? next : undefined;
    if (sameAssignment(doc.pads[note], value)) continue;
    pads ??= { ...doc.pads };
    if (value) pads[note] = value;
    else delete pads[note];
  }
  return pads ? { ...doc, pads } : doc;
}

function editNotes(
  doc: PadLayoutDoc,
  notes: Iterable<number>,
  edit: (current: PadAssignment) => PadAssignment | null,
): PadLayoutDoc {
  const changes: [number, PadAssignment | null][] = [];
  for (const note of new Set(notes)) {
    if (!isValidNote(note)) continue;
    changes.push([note, edit(doc.pads[note] ?? { name: "", category: "none", color: null })]);
  }
  return withPads(doc, changes);
}

/** Scroll the visible range. Assignments are untouched by construction. */
export function setBaseNote(
  doc: PadLayoutDoc,
  baseNote: number,
  mapping: PadMapping = PUSH_64_PADS,
): PadLayoutDoc {
  const next = clampBaseNote(baseNote, mapping);
  return next === doc.baseNote ? doc : { ...doc, baseNote: next };
}

/**
 * Exchange what two cells hold. Dropping a pad on an empty one is the same
 * operation — it swaps with nothing, which is a move.
 */
export function swapNotes(doc: PadLayoutDoc, a: number, b: number): PadLayoutDoc {
  if (a === b || !isValidNote(a) || !isValidNote(b)) return doc;
  return withPads(doc, [
    [a, doc.pads[b] ?? null],
    [b, doc.pads[a] ?? null],
  ]);
}

/**
 * A reasonable category for a name, used once: when a pad that has no
 * category yet is given a name. It saves a click for the obvious cases and is
 * never applied over a category someone chose.
 */
export function guessCategory(name: string): PadCategory {
  const n = name.toLowerCase();
  const has = (...words: string[]) => words.some((w) => n.includes(w));
  if (has("hat", "hh", "crash", "ride", "cymbal", "china", "splash")) return "cymbals";
  if (has("kick", "snare", "clap", "tom", "rim", "perc", "conga", "bongo", "shaker", "drum", "808 k")) return "drums";
  if (has("bass", "sub", "808", "reese")) return "bass";
  if (has("backing", "stem", "track", "loop", "click")) return "backing";
  if (has("fx", "riser", "impact", "sweep", "noise", "siren", "downlifter", "uplifter")) return "fx";
  if (has("mute", "stop", "tap", "scene", "launch", "ctrl", "control", "toggle")) return "control";
  if (has("synth", "lead", "pad", "keys", "piano", "chord", "pluck", "vox", "vocal", "guitar", "string", "arp")) return "melodic";
  return "none";
}

/** Name every given note. An empty name on an otherwise blank pad clears it. */
export function renameNotes(
  doc: PadLayoutDoc,
  notes: Iterable<number>,
  name: string,
): PadLayoutDoc {
  const clean = cleanPadName(name);
  return editNotes(doc, notes, (current) => ({
    ...current,
    name: clean,
    category:
      current.category === "none" && current.color === null
        ? guessCategory(clean)
        : current.category,
  }));
}

/** Put notes in a category. That also returns them to the category's colour. */
export function setCategory(
  doc: PadLayoutDoc,
  notes: Iterable<number>,
  category: PadCategory,
): PadLayoutDoc {
  return editNotes(doc, notes, (current) => ({ ...current, category, color: null }));
}

/** Colour notes by hand; null goes back to the category's colour. */
export function setColor(
  doc: PadLayoutDoc,
  notes: Iterable<number>,
  color: string | null,
): PadLayoutDoc {
  const next = isHexColor(color) ? color.toLowerCase() : null;
  return editNotes(doc, notes, (current) => ({ ...current, color: next }));
}

export function clearNotes(doc: PadLayoutDoc, notes: Iterable<number>): PadLayoutDoc {
  return editNotes(doc, notes, () => null);
}

/* ------------------------------------------------------------------ */
/* Copy and paste                                                      */
/* ------------------------------------------------------------------ */

export type PadClipboard = {
  /**
   * True when every copied note was on the Push grid, so the copy has a
   * shape there and can be pasted as that shape.
   */
  hasShape: boolean;
  items: {
    /** Offset from the top-left pad of the copied shape. */
    dRow: number;
    dCol: number;
    /** Offset from the lowest copied note, for pasting off the grid. */
    dNote: number;
    assignment: PadAssignment;
  }[];
};

/** Copy the assigned cells among `notes`. Null when there is nothing to copy. */
export function copyNotes(
  doc: PadLayoutDoc,
  notes: Iterable<number>,
  mapping: PadMapping = PUSH_64_PADS,
): PadClipboard | null {
  const picked = [...new Set(notes)]
    .filter((note) => isValidNote(note) && doc.pads[note])
    .sort((a, b) => a - b);
  if (picked.length === 0) return null;
  const coords = picked.map((note) => noteToPad(note, doc.baseNote, mapping));
  const hasShape = coords.every((c) => c !== null);
  const minRow = hasShape ? Math.min(...coords.map((c) => c!.row)) : 0;
  const minCol = hasShape ? Math.min(...coords.map((c) => c!.col)) : 0;
  return {
    hasShape,
    items: picked.map((note, i) => ({
      dRow: hasShape ? coords[i]!.row - minRow : 0,
      dCol: hasShape ? coords[i]!.col - minCol : 0,
      dNote: note - picked[0],
      assignment: { ...doc.pads[note] },
    })),
  };
}

/**
 * Paste at `target`. A copy made on the Push grid keeps its shape there, with
 * `target` as its top-left pad; anything else is laid out along the note
 * numbers upward from `target`. Whatever would land off the grid or outside
 * 0–127 is left out rather than wrapped somewhere surprising.
 */
export function pasteClipboard(
  doc: PadLayoutDoc,
  clipboard: PadClipboard,
  target: number,
  mapping: PadMapping = PUSH_64_PADS,
): { doc: PadLayoutDoc; pasted: number[] } {
  if (!isValidNote(target)) return { doc, pasted: [] };
  const anchor: PadCoord | null = clipboard.hasShape
    ? noteToPad(target, doc.baseNote, mapping)
    : null;
  const changes: [number, PadAssignment][] = [];
  for (const item of clipboard.items) {
    const note = anchor
      ? padToNote(anchor.row + item.dRow, anchor.col + item.dCol, doc.baseNote, mapping)
      : target + item.dNote;
    if (note === null || !isValidNote(note)) continue;
    changes.push([note, { ...item.assignment }]);
  }
  return { doc: withPads(doc, changes), pasted: changes.map(([note]) => note) };
}

/* ------------------------------------------------------------------ */
/* The two views of one document                                       */
/* ------------------------------------------------------------------ */

export type PadCell = {
  note: number;
  noteName: string;
  assignment: PadAssignment | null;
  color: string;
};

export type PushPad = (PadCell & PadCoord) | null;

/** The Push grid: `grid[row][col]`, row 0 at the top. */
export function pushView(
  doc: PadLayoutDoc,
  mapping: PadMapping = PUSH_64_PADS,
): PushPad[][] {
  return Array.from({ length: GRID_ROWS }, (_, row) =>
    Array.from({ length: GRID_COLS }, (_, col) => {
      const note = padToNote(row, col, doc.baseNote, mapping);
      if (note === null) return null;
      const assignment = doc.pads[note] ?? null;
      return {
        row,
        col,
        note,
        noteName: midiNoteName(note),
        assignment,
        color: padColor(assignment),
      };
    }),
  );
}

export type RackCell = PadCell & {
  /** Where Push shows this cell right now, or null when it is out of reach. */
  pad: PadCoord | null;
};

export type RackBlockView = {
  low: number;
  high: number;
  /** All sixteen cells are on Push right now. */
  onPush: boolean;
  /** Rows top to bottom, lowest note bottom-left, as Live draws a page. */
  rows: RackCell[][];
};

/** All 128 Drum Rack cells in 4×4 pages, lowest page first. */
export function rackView(
  doc: PadLayoutDoc,
  mapping: PadMapping = PUSH_64_PADS,
): RackBlockView[] {
  return rackBlocks(doc.baseNote, mapping).map((block) => {
    const rows = block.rows.map((row) =>
      row.map((note) => {
        const assignment = doc.pads[note] ?? null;
        return {
          note,
          noteName: midiNoteName(note),
          assignment,
          color: padColor(assignment),
          pad: noteToPad(note, doc.baseNote, mapping),
        };
      }),
    );
    return {
      low: block.low,
      high: block.high,
      onPush: rows.every((row) => row.every((cell) => cell.pad !== null)),
      rows,
    };
  });
}

/** Which quarter of the Push grid a pad is in, for labelling a rack page. */
export function quadrantLabel(pad: PadCoord): string {
  const vertical = pad.row < GRID_ROWS / 2 ? "top" : "bottom";
  const horizontal = pad.col < GRID_COLS / 2 ? "left" : "right";
  return `${vertical} ${horizontal}`;
}

/* ------------------------------------------------------------------ */
/* Exports                                                             */
/* ------------------------------------------------------------------ */

export type PadTableRow = {
  note: number;
  noteName: string;
  name: string;
  category: string;
  color: string;
  /** "Row 1, Col 1" counted from the bottom-left pad, or "" when off Push. */
  pushPad: string;
};

/** One row per assigned cell, lowest note first: the Drum Rack loading list. */
export function layoutTable(
  doc: PadLayoutDoc,
  mapping: PadMapping = PUSH_64_PADS,
): PadTableRow[] {
  return Object.keys(doc.pads)
    .map(Number)
    .filter(isValidNote)
    .sort((a, b) => a - b)
    .map((note) => {
      const assignment = doc.pads[note];
      const pad = noteToPad(note, doc.baseNote, mapping);
      return {
        note,
        noteName: midiNoteName(note),
        name: assignment.name,
        category: categoryLabel(assignment.category),
        color: padColor(assignment),
        pushPad: pad ? `Row ${GRID_ROWS - pad.row}, Col ${pad.col + 1}` : "",
      };
    });
}

function csvField(value: string | number): string {
  const text = String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function layoutTableCsv(
  doc: PadLayoutDoc,
  mapping: PadMapping = PUSH_64_PADS,
): string {
  const header = ["MIDI note", "Ableton note", "Instrument", "Category", "Color", "Push pad"];
  const rows = layoutTable(doc, mapping).map((r) =>
    [r.note, r.noteName, r.name, r.category, r.color, r.pushPad].map(csvField).join(","),
  );
  return [header.join(","), ...rows].join("\r\n") + "\r\n";
}

export const PAD_LAYOUT_FILE_KIND = "finish-five.pad-layout";

export type PadLayoutFile = {
  kind: typeof PAD_LAYOUT_FILE_KIND;
  name: string;
  layout: PadLayoutDoc;
};

export function exportPadLayoutJson(name: string, doc: PadLayoutDoc): string {
  const file: PadLayoutFile = { kind: PAD_LAYOUT_FILE_KIND, name, layout: doc };
  return JSON.stringify(file, null, 2) + "\n";
}

/**
 * Read an exported file back. Returns an error written for the person rather
 * than throwing; the layout inside goes through `readPadLayout`, so a
 * hand-edited file cannot bring in a note that does not exist.
 */
export function importPadLayoutJson(
  text: string,
): { name: string; layout: PadLayoutDoc } | { error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { error: "That file is not valid JSON." };
  }
  const file = parsed as Partial<PadLayoutFile> | null;
  if (!file || typeof file !== "object" || file.kind !== PAD_LAYOUT_FILE_KIND) {
    return { error: "That file is not a pad layout exported from this page." };
  }
  const { layout, fallback } = readPadLayout(file.layout);
  if (fallback) {
    return { error: "That pad layout was made by a newer version of this page and cannot be read." };
  }
  const name = padLayoutNameSchema.safeParse(file.name);
  return { name: name.success ? name.data : DEFAULT_PAD_LAYOUT_NAME, layout };
}

/** A name safe to use as a download's filename. */
export function fileSlug(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "pad-layout";
}

export function countAssigned(doc: PadLayoutDoc): number {
  return Object.keys(doc.pads).length;
}
