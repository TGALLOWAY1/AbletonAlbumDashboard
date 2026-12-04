import { describe, expect, it } from "vitest";
import {
  MIDI_NOTE_MAX,
  PUSH_64_PADS,
  canShiftBaseNote,
  clampBaseNote,
  gridNotes,
  maxBaseNote,
  midiNoteName,
  noteToPad,
  padToNote,
  rackBlocks,
  shiftBaseNote,
  visibleNotes,
  type PadMapping,
} from "@/lib/pad-layout/mapping";

// The reference grid from the brief, and what Ableton's own Push script
// (`drum_group.py`, `_button_coordinates_to_pad_index`) computes for a rack
// scrolled to C1. Row 0 is the top row.
const C1_GRID = [
  [64, 65, 66, 67, 96, 97, 98, 99],
  [60, 61, 62, 63, 92, 93, 94, 95],
  [56, 57, 58, 59, 88, 89, 90, 91],
  [52, 53, 54, 55, 84, 85, 86, 87],
  [48, 49, 50, 51, 80, 81, 82, 83],
  [44, 45, 46, 47, 76, 77, 78, 79],
  [40, 41, 42, 43, 72, 73, 74, 75],
  [36, 37, 38, 39, 68, 69, 70, 71],
];

describe("Push 64 Pads → MIDI note mapping", () => {
  it("matches the reference grid at C1", () => {
    expect(gridNotes(36)).toEqual(C1_GRID);
  });

  it("agrees with the formula in the brief for every pad and base", () => {
    for (const base of [0, 4, 20, 36, 52, 64]) {
      for (let row = 0; row < 8; row++) {
        for (let col = 0; col < 8; col++) {
          const expected = base + (7 - row) * 4 + (col % 4) + Math.floor(col / 4) * 32;
          expect(padToNote(row, col, base)).toBe(expected);
        }
      }
    }
  });

  it("agrees with the quadrant arithmetic in Ableton's script", () => {
    // Transcribed from drum_group.py: x from the left, y from the BOTTOM.
    const ableton = (first: number, x: number, y: number) => {
      if (x < 4 && y >= 4) first += 16;
      else if (x >= 4 && y < 4) first += 32;
      else if (x >= 4 && y >= 4) first += 48;
      return (x % 4) + (y % 4) * 4 + first;
    };
    for (let x = 0; x < 8; x++) {
      for (let y = 0; y < 8; y++) {
        expect(padToNote(7 - y, x, 36)).toBe(ableton(36, x, y));
      }
    }
  });

  it("puts the base note on the bottom-left pad", () => {
    expect(padToNote(7, 0, 36)).toBe(36);
    expect(noteToPad(36, 36)).toEqual({ row: 7, col: 0 });
  });

  it("shows 64 distinct, contiguous notes", () => {
    const notes = [...visibleNotes(36)].sort((a, b) => a - b);
    expect(notes).toHaveLength(64);
    expect(notes[0]).toBe(36);
    expect(notes[63]).toBe(99);
  });

  it("round-trips every visible note back to its pad", () => {
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const note = padToNote(row, col, 20)!;
        expect(noteToPad(note, 20)).toEqual({ row, col });
      }
    }
  });

  it("reports notes Push is not showing as off the grid", () => {
    expect(noteToPad(35, 36)).toBeNull();
    expect(noteToPad(100, 36)).toBeNull();
    expect(noteToPad(-1, 36)).toBeNull();
    expect(noteToPad(128, 36)).toBeNull();
  });

  it("refuses pads that do not exist", () => {
    expect(padToNote(-1, 0, 36)).toBeNull();
    expect(padToNote(8, 0, 36)).toBeNull();
    expect(padToNote(0, 8, 36)).toBeNull();
    expect(padToNote(1.5, 0, 36)).toBeNull();
  });

  it("is driven by its config: a different mapping gives a different grid", () => {
    // What a "plain 8 per row" layout would be — the alternative the brief's
    // mapping was checked against. Swapping the config is the whole change.
    const linear: PadMapping = { ...PUSH_64_PADS, halfWidth: 8, rowStride: 8, halfStride: 0 };
    expect(gridNotes(36, linear)[7]).toEqual([36, 37, 38, 39, 40, 41, 42, 43]);
    expect(gridNotes(36, linear)[0]).toEqual([92, 93, 94, 95, 96, 97, 98, 99]);
    expect(noteToPad(43, 36, linear)).toEqual({ row: 7, col: 7 });
  });
});

describe("navigation boundaries", () => {
  it("never produces a MIDI address outside 0–127, at any base", () => {
    for (let base = -40; base <= 200; base++) {
      for (const row of gridNotes(clampBaseNote(base))) {
        for (const note of row) {
          if (note !== null) {
            expect(note).toBeGreaterThanOrEqual(0);
            expect(note).toBeLessThanOrEqual(MIDI_NOTE_MAX);
          }
        }
      }
    }
  });

  it("clamps the base note to the rack and to whole rows of four", () => {
    expect(clampBaseNote(-12)).toBe(0);
    expect(clampBaseNote(500)).toBe(maxBaseNote());
    expect(clampBaseNote(37)).toBe(36);
    expect(clampBaseNote(38)).toBe(40);
    expect(clampBaseNote(Number.NaN)).toBe(36);
    expect(clampBaseNote(Number.POSITIVE_INFINITY)).toBe(36);
    expect(maxBaseNote()).toBe(112);
  });

  it("pages in 16-note steps and stops at both ends, like the octave buttons", () => {
    const down = [36];
    while (canShiftBaseNote(down[down.length - 1], -16)) {
      down.push(shiftBaseNote(down[down.length - 1], -16));
    }
    expect(down).toEqual([36, 20, 4, 0]);

    const up = [36];
    while (canShiftBaseNote(up[up.length - 1], 16)) {
      up.push(shiftBaseNote(up[up.length - 1], 16));
    }
    expect(up).toEqual([36, 52, 68, 84, 100, 112]);

    expect(shiftBaseNote(0, -16)).toBe(0);
    expect(shiftBaseNote(112, 16)).toBe(112);
    expect(canShiftBaseNote(0, -4)).toBe(false);
    expect(canShiftBaseNote(112, 4)).toBe(false);
  });

  it("moves by single rows of four", () => {
    expect(shiftBaseNote(36, 4)).toBe(40);
    expect(shiftBaseNote(36, -4)).toBe(32);
  });

  it("leaves pads with no cell behind them empty at the top of the rack", () => {
    // Scrolled all the way up, the bottom-left page is 112–127 and nothing
    // above or beside it exists. Those pads are dead, not wrapped.
    const grid = gridNotes(112);
    expect(grid[7].slice(0, 4)).toEqual([112, 113, 114, 115]);
    expect(grid[4].slice(0, 4)).toEqual([124, 125, 126, 127]);
    expect(grid[3].every((n) => n === null)).toBe(true);
    expect(grid[7].slice(4).every((n) => n === null)).toBe(true);
    expect(visibleNotes(112).size).toBe(16);
  });

  it("with a mapping that forbids partial windows, every pad stays valid", () => {
    const strict: PadMapping = { ...PUSH_64_PADS, maxBaseNote: 64 };
    expect(clampBaseNote(120, strict)).toBe(64);
    expect(visibleNotes(64, strict).size).toBe(64);
    expect(Math.max(...visibleNotes(64, strict))).toBe(127);
  });
});

describe("note names (Ableton's octave numbering)", () => {
  it.each([
    [0, "C-2"],
    [1, "C#-2"],
    [11, "B-2"],
    [12, "C-1"],
    [24, "C0"],
    [36, "C1"],
    [51, "D#2"],
    [60, "C3"],
    [69, "A3"],
    [99, "D#6"],
    [127, "G8"],
  ])("names MIDI %i as %s", (note, name) => {
    expect(midiNoteName(note)).toBe(name);
  });

  it("has no name for a note that does not exist", () => {
    expect(midiNoteName(-1)).toBe("");
    expect(midiNoteName(128)).toBe("");
    expect(midiNoteName(60.5)).toBe("");
  });
});

describe("the Drum Rack's 4×4 pages", () => {
  it("covers all 128 cells exactly once", () => {
    for (const base of [0, 4, 20, 36, 52, 112]) {
      const notes = rackBlocks(base).flatMap((b) => b.rows.flat());
      expect(notes.slice().sort((a, b) => a - b)).toEqual(
        Array.from({ length: 128 }, (_, i) => i),
      );
    }
  });

  it("starts a page on the base note, as Live's default C1 page does", () => {
    const page = rackBlocks(36).find((b) => b.low === 36)!;
    // Top row first; lowest note bottom-left.
    expect(page.rows).toEqual([
      [48, 49, 50, 51],
      [44, 45, 46, 47],
      [40, 41, 42, 43],
      [36, 37, 38, 39],
    ]);
  });

  it("makes the notes Push shows exactly four whole pages", () => {
    const visible = visibleNotes(36);
    const pages = rackBlocks(36).filter((b) => b.rows.flat().some((n) => visible.has(n)));
    expect(pages.map((b) => [b.low, b.high])).toEqual([
      [36, 51],
      [52, 67],
      [68, 83],
      [84, 99],
    ]);
    for (const page of pages) {
      expect(page.rows.flat().every((n) => visible.has(n))).toBe(true);
    }
  });

  it("keeps the short pages at the ends of the rack", () => {
    const blocks = rackBlocks(36);
    expect(blocks[0].rows).toEqual([[0, 1, 2, 3]]);
    expect(blocks[blocks.length - 1].low).toBe(116);
    expect(blocks[blocks.length - 1].high).toBe(127);
  });
});
