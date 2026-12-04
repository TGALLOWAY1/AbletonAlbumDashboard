/**
 * Where a Push pad lands in a Drum Rack — the one place that knows.
 *
 * A Drum Rack has 128 cells, one per MIDI note (0–127, C-2 to G8 in Ableton's
 * naming). Push's 64 Pads layout shows 64 of them at once. Everything else in
 * the Pad Layout Designer stores and reasons in MIDI note numbers; only this
 * file turns a note into a position on the 8×8 grid and back.
 *
 * The mapping is DATA (`PadMapping`), not arithmetic scattered through
 * components, because it is the part most likely to need correcting against
 * real hardware. To try a different arrangement, change `PUSH_64_PADS` (or
 * pass another `PadMapping`) — nothing else encodes it, and the tests in
 * `pad-layout-mapping.test.ts` say what any replacement has to satisfy.
 *
 * The arrangement modelled here: the grid is two halves, each four pads wide
 * and eight tall. Inside a half, notes climb left to right along a four-pad
 * row, then bottom to top; the right half carries on where the left stopped.
 * That is four of the Drum Rack's native 4×4 pages — two stacked on the left,
 * two on the right:
 *
 *     64 65 66 67 | 96 97 98 99
 *     60 61 62 63 | 92 93 94 95
 *     56 57 58 59 | 88 89 90 91
 *     52 53 54 55 | 84 85 86 87
 *     ------------+------------
 *     48 49 50 51 | 80 81 82 83
 *     44 45 46 47 | 76 77 78 79
 *     40 41 42 43 | 72 73 74 75
 *     36 37 38 39 | 68 69 70 71      (base note C1 = 36)
 *
 * Rows and columns are zero-indexed from the TOP-LEFT, the way the grid is
 * drawn, so row 7 is the row nearest the player.
 *
 * VERIFIED AGAINST: Ableton's own control-surface script for Push 1/2
 * (`ableton/v2/control_surface/components/drum_group.py`,
 * `_button_coordinates_to_pad_index`, in the decompiled Live 11 and 12 remote
 * scripts), which computes exactly this, and whose scrolling constants give
 * `baseStep`, `pageStep` and `maxBaseNote` below. NOT verified: a Push 3
 * script or a pad-by-pad check on hardware — hence the config.
 */

export const MIDI_NOTE_MIN = 0;
export const MIDI_NOTE_MAX = 127;
export const MIDI_NOTE_COUNT = 128;

export const GRID_ROWS = 8;
export const GRID_COLS = 8;
export const PAD_COUNT = GRID_ROWS * GRID_COLS;

/** The Drum Rack's own page: 4 cells wide, 4 tall. */
export const RACK_COLS = 4;
export const RACK_BLOCK_ROWS = 4;
export const RACK_BLOCK_SIZE = RACK_COLS * RACK_BLOCK_ROWS;

export type PadMapping = {
  /** Pads in one half's row before the note sequence moves up a row. */
  halfWidth: number;
  /** Notes between one row and the row above it, inside a half. */
  rowStride: number;
  /** Notes between a pad and the same pad in the next half to the right. */
  halfStride: number;
  /** The bottom-left pad's note when nothing has been scrolled. */
  defaultBaseNote: number;
  /**
   * The base note only ever sits on a multiple of this. A Drum Rack scrolls
   * by whole rows of four cells, so a base of 37 is not a position the
   * hardware can be in.
   */
  baseStep: number;
  /** How far one press of octave up/down moves the window. */
  pageStep: number;
  /**
   * The highest note the bottom-left pad can be scrolled to. Live lets the
   * rack scroll until its top 4×4 page (112–127) is at the bottom left, which
   * leaves pads on the grid with no cell behind them; those pads are dead on
   * the hardware and `padToNote` returns null for them.
   */
  maxBaseNote: number;
};

export const PUSH_64_PADS: PadMapping = {
  halfWidth: 4,
  rowStride: 4,
  halfStride: 32,
  defaultBaseNote: 36,
  baseStep: 4,
  pageStep: 16,
  maxBaseNote: 112,
};

export type PadCoord = { row: number; col: number };

export function isValidNote(note: number): boolean {
  return Number.isInteger(note) && note >= MIDI_NOTE_MIN && note <= MIDI_NOTE_MAX;
}

export function isValidPad(row: number, col: number): boolean {
  return (
    Number.isInteger(row) &&
    Number.isInteger(col) &&
    row >= 0 &&
    row < GRID_ROWS &&
    col >= 0 &&
    col < GRID_COLS
  );
}

/** Offset of a pad from the base note, for a pad that exists. */
function padOffset(row: number, col: number, mapping: PadMapping): number {
  return (
    (GRID_ROWS - 1 - row) * mapping.rowStride +
    (col % mapping.halfWidth) +
    Math.floor(col / mapping.halfWidth) * mapping.halfStride
  );
}

/** The highest base note the window can be scrolled to. */
export function maxBaseNote(mapping: PadMapping = PUSH_64_PADS): number {
  const limit = Math.min(mapping.maxBaseNote, MIDI_NOTE_MAX);
  return limit - (limit % mapping.baseStep);
}

/**
 * Bring any number to the nearest base note the hardware could be at: a
 * multiple of `baseStep` between 0 and `maxBaseNote`. Garbage (NaN, a
 * string that slipped through) reads as the default.
 */
export function clampBaseNote(
  base: number,
  mapping: PadMapping = PUSH_64_PADS,
): number {
  if (!Number.isFinite(base)) return mapping.defaultBaseNote;
  const snapped = Math.round(base / mapping.baseStep) * mapping.baseStep;
  return Math.min(Math.max(snapped, MIDI_NOTE_MIN), maxBaseNote(mapping));
}

/**
 * Move the window by `delta` notes, stopping at the ends of the rack instead
 * of running past them. From C1, pages down go 36 → 20 → 4 → 0 and pages
 * up go 52 → 68 → 84 → 100 → 112, which is what Push's octave buttons do.
 */
export function shiftBaseNote(
  base: number,
  delta: number,
  mapping: PadMapping = PUSH_64_PADS,
): number {
  return clampBaseNote(clampBaseNote(base, mapping) + delta, mapping);
}

export function canShiftBaseNote(
  base: number,
  delta: number,
  mapping: PadMapping = PUSH_64_PADS,
): boolean {
  return shiftBaseNote(base, delta, mapping) !== clampBaseNote(base, mapping);
}

/**
 * The MIDI note a pad plays, or null for a pad that is not on the grid or
 * whose note would fall outside 0–127. Never returns an invalid address.
 */
export function padToNote(
  row: number,
  col: number,
  baseNote: number,
  mapping: PadMapping = PUSH_64_PADS,
): number | null {
  if (!isValidPad(row, col)) return null;
  const note = baseNote + padOffset(row, col, mapping);
  return isValidNote(note) ? note : null;
}

/** The pad showing a note right now, or null when Push is not showing it. */
export function noteToPad(
  note: number,
  baseNote: number,
  mapping: PadMapping = PUSH_64_PADS,
): PadCoord | null {
  if (!isValidNote(note)) return null;
  // Searched rather than inverted: an inverse would have to be rewritten
  // whenever the mapping is, and 64 comparisons is nothing.
  for (let row = 0; row < GRID_ROWS; row++) {
    for (let col = 0; col < GRID_COLS; col++) {
      if (padToNote(row, col, baseNote, mapping) === note) return { row, col };
    }
  }
  return null;
}

/** The 8×8 grid as notes, `grid[row][col]`, row 0 at the top. */
export function gridNotes(
  baseNote: number,
  mapping: PadMapping = PUSH_64_PADS,
): (number | null)[][] {
  return Array.from({ length: GRID_ROWS }, (_, row) =>
    Array.from({ length: GRID_COLS }, (_, col) =>
      padToNote(row, col, baseNote, mapping),
    ),
  );
}

/** Every note Push can reach at this base note. */
export function visibleNotes(
  baseNote: number,
  mapping: PadMapping = PUSH_64_PADS,
): Set<number> {
  const notes = new Set<number>();
  for (const row of gridNotes(baseNote, mapping)) {
    for (const note of row) if (note !== null) notes.add(note);
  }
  return notes;
}

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

/**
 * A note's name the way Ableton Live prints it: middle C (60) is C3, so the
 * rack runs from C-2 (0) to G8 (127). Other software calls 60 "C4"; this is
 * a reference for Live, so it follows Live.
 */
export function midiNoteName(note: number): string {
  if (!isValidNote(note)) return "";
  const octave = Math.floor(note / 12) - 2;
  return `${NOTE_NAMES[note % 12]}${octave}`;
}

/**
 * The Drum Rack as Live draws it: four cells to a row, the lowest note at the
 * bottom left, cut into 4×4 pages.
 *
 * Page boundaries follow the base note, as Live's do (its default page is
 * C1–D#2, which starts at 36, not at a multiple of 16). So the 64 notes Push
 * shows are always exactly four whole pages, and the pages at the two ends of
 * the rack may be short. Blocks are returned lowest first; inside a block,
 * `rows` are top to bottom, ready to draw.
 */
export type RackBlock = {
  /** Lowest and highest note in the block. */
  low: number;
  high: number;
  /** Rows top to bottom; a short end block has fewer than four. */
  rows: number[][];
};

export function rackBlocks(
  baseNote: number,
  mapping: PadMapping = PUSH_64_PADS,
): RackBlock[] {
  const base = clampBaseNote(baseNote, mapping);
  const offset = base % RACK_BLOCK_SIZE;
  const blocks: RackBlock[] = [];
  let low = offset === 0 ? 0 : offset - RACK_BLOCK_SIZE;
  for (; low <= MIDI_NOTE_MAX; low += RACK_BLOCK_SIZE) {
    const rows: number[][] = [];
    for (let r = RACK_BLOCK_ROWS - 1; r >= 0; r--) {
      const row: number[] = [];
      for (let c = 0; c < RACK_COLS; c++) {
        const note = low + r * RACK_COLS + c;
        if (isValidNote(note)) row.push(note);
      }
      if (row.length > 0) rows.push(row);
    }
    if (rows.length === 0) continue;
    const notes = rows.flat();
    blocks.push({ low: Math.min(...notes), high: Math.max(...notes), rows });
  }
  return blocks;
}
