import { describe, expect, it } from "vitest";
import {
  PAD_CATEGORIES,
  UNASSIGNED_COLOR,
  clearNotes,
  copyNotes,
  emptyPadLayout,
  exportPadLayoutJson,
  guessCategory,
  importPadLayoutJson,
  layoutTable,
  layoutTableCsv,
  padColor,
  pasteClipboard,
  pushView,
  rackView,
  readPadLayout,
  renameNotes,
  setBaseNote,
  setCategory,
  setColor,
  swapNotes,
  type PadLayoutDoc,
} from "@/lib/pad-layout/layout";
import {
  canRedo,
  canUndo,
  createHistory,
  pushHistory,
  redo,
  undo,
} from "@/lib/pad-layout/history";
import { noteToPad, padToNote } from "@/lib/pad-layout/mapping";

const ORANGE = PAD_CATEGORIES.find((c) => c.key === "drums")!.color;
const PURPLE = PAD_CATEGORIES.find((c) => c.key === "bass")!.color;

function kit(): PadLayoutDoc {
  let doc = emptyPadLayout();
  doc = renameNotes(doc, [36], "Kick");
  doc = renameNotes(doc, [38], "Snare");
  doc = renameNotes(doc, [68], "Sub Bass");
  return doc;
}

/** Every Push pad as `note → name`, read off the Push view. */
function pushNames(doc: PadLayoutDoc) {
  const out = new Map<number, string>();
  for (const pad of pushView(doc).flat()) {
    if (pad?.assignment) out.set(pad.note, pad.assignment.name);
  }
  return out;
}

/** Every Drum Rack cell as `note → name`, read off the rack view. */
function rackNames(doc: PadLayoutDoc) {
  const out = new Map<number, string>();
  for (const cell of rackView(doc).flatMap((b) => b.rows.flat())) {
    if (cell.assignment) out.set(cell.note, cell.assignment.name);
  }
  return out;
}

describe("the default colour palette", () => {
  it("is the eight colours in the brief", () => {
    expect(PAD_CATEGORIES.map((c) => [c.label, c.colorName])).toEqual([
      ["Drums", "Orange"],
      ["Cymbals", "Peach"],
      ["Bass", "Purple"],
      ["Melodic", "Green"],
      ["Backing tracks", "Blue"],
      ["FX", "Yellow"],
      ["Performance controls", "White"],
    ]);
    expect(padColor(null)).toBe(UNASSIGNED_COLOR);
  });

  it("colours a cell by its category unless a colour was chosen by hand", () => {
    let doc = setCategory(emptyPadLayout(), [36], "drums");
    expect(padColor(doc.pads[36])).toBe(ORANGE);
    doc = setColor(doc, [36], "#112233");
    expect(padColor(doc.pads[36])).toBe("#112233");
    doc = setColor(doc, [36], null);
    expect(padColor(doc.pads[36])).toBe(ORANGE);
    // Choosing a category again drops a hand-picked colour.
    doc = setCategory(setColor(doc, [36], "#112233"), [36], "bass");
    expect(padColor(doc.pads[36])).toBe(PURPLE);
  });

  it("rejects a colour that is not a colour", () => {
    const doc = setColor(setCategory(emptyPadLayout(), [36], "drums"), [36], "javascript:x");
    expect(doc.pads[36].color).toBeNull();
  });
});

describe("swapping pads", () => {
  it("exchanges two assignments, whole", () => {
    const before = setColor(kit(), [36], "#112233");
    const after = swapNotes(before, 36, 38);
    expect(after.pads[36]).toEqual(before.pads[38]);
    expect(after.pads[38]).toEqual(before.pads[36]);
    expect(after.pads[68]).toEqual(before.pads[68]);
  });

  it("moves an assignment onto an empty pad and leaves the old pad empty", () => {
    const after = swapNotes(kit(), 36, 40);
    expect(after.pads[40].name).toBe("Kick");
    expect(after.pads[36]).toBeUndefined();
    expect(Object.keys(after.pads)).toHaveLength(3);
  });

  it("swaps with a cell Push is not showing", () => {
    const after = swapNotes(kit(), 36, 120);
    expect(noteToPad(120, after.baseNote)).toBeNull();
    expect(after.pads[120].name).toBe("Kick");
  });

  it("is its own inverse and never loses or duplicates an assignment", () => {
    const before = kit();
    expect(swapNotes(swapNotes(before, 36, 68), 36, 68)).toEqual(before);
    const names = Object.values(swapNotes(before, 36, 68).pads).map((p) => p.name).sort();
    expect(names).toEqual(["Kick", "Snare", "Sub Bass"]);
  });

  it("is a no-op for the same pad, two empty pads or an invalid note", () => {
    const doc = kit();
    expect(swapNotes(doc, 36, 36)).toBe(doc);
    expect(swapNotes(doc, 10, 11)).toBe(doc);
    expect(swapNotes(doc, 36, 128)).toBe(doc);
    expect(swapNotes(doc, -1, 36)).toBe(doc);
  });

  it("does not mutate the document it was given", () => {
    const before = kit();
    const copy = structuredClone(before);
    swapNotes(before, 36, 38);
    expect(before).toEqual(copy);
  });
});

describe("assignments are stored by MIDI note, not by position", () => {
  it("changing the visible range does not change any assignment", () => {
    const before = kit();
    for (const base of [0, 4, 20, 52, 68, 112]) {
      const after = setBaseNote(before, base);
      expect(after.pads).toBe(before.pads);
      expect(after.baseNote).toBe(base);
    }
  });

  it("the same instrument shows on a different pad after scrolling", () => {
    const at36 = kit();
    const at20 = setBaseNote(at36, 20);
    expect(noteToPad(36, at36.baseNote)).toEqual({ row: 7, col: 0 });
    expect(noteToPad(36, at20.baseNote)).toEqual({ row: 3, col: 0 });
    expect(pushView(at20)[3][0]?.assignment?.name).toBe("Kick");
  });

  it("refuses a base note the hardware cannot be at", () => {
    expect(setBaseNote(kit(), 999).baseNote).toBe(112);
    expect(setBaseNote(kit(), -5).baseNote).toBe(0);
    expect(setBaseNote(kit(), 37).baseNote).toBe(36);
  });
});

describe("the Push grid and the Drum Rack stay in step", () => {
  it("a named pad shows under the same note in both views", () => {
    const doc = kit();
    expect(pushNames(doc)).toEqual(rackNames(doc));
    expect(pushView(doc)[7][0]).toMatchObject({ note: 36, noteName: "C1" });
  });

  it("each rack cell points at the pad that plays it, and back", () => {
    const doc = kit();
    for (const cell of rackView(doc).flatMap((b) => b.rows.flat())) {
      if (cell.pad) {
        expect(padToNote(cell.pad.row, cell.pad.col, doc.baseNote)).toBe(cell.note);
        expect(pushView(doc)[cell.pad.row][cell.pad.col]?.note).toBe(cell.note);
      } else {
        expect(noteToPad(cell.note, doc.baseNote)).toBeNull();
      }
    }
  });

  it("lights exactly the 64 cells Push can reach, in four whole pages", () => {
    const blocks = rackView(kit());
    const lit = blocks.flatMap((b) => b.rows.flat()).filter((c) => c.pad);
    expect(lit).toHaveLength(64);
    expect(blocks.filter((b) => b.onPush).map((b) => b.low)).toEqual([36, 52, 68, 84]);
  });

  it("moving, renaming and recolouring update both views at once", () => {
    let doc = kit();
    doc = swapNotes(doc, 36, 99);
    doc = renameNotes(doc, [38], "Rimshot");
    doc = setColor(doc, [68], "#abcdef");

    for (const view of [pushNames(doc), rackNames(doc)]) {
      expect(view.get(99)).toBe("Kick");
      expect(view.has(36)).toBe(false);
      expect(view.get(38)).toBe("Rimshot");
    }
    const pad = pushView(doc).flat().find((p) => p?.note === 68)!;
    const cell = rackView(doc).flatMap((b) => b.rows.flat()).find((c) => c.note === 68)!;
    expect(pad.color).toBe("#abcdef");
    expect(cell.color).toBe("#abcdef");
  });

  it("keeps an assignment on the rack when it scrolls off Push", () => {
    const doc = setBaseNote(kit(), 68);
    expect(pushNames(doc).has(36)).toBe(false);
    expect(rackNames(doc).get(36)).toBe("Kick");
    const cell = rackView(doc).flatMap((b) => b.rows.flat()).find((c) => c.note === 36)!;
    expect(cell.pad).toBeNull();
  });

  it("follows the highlighted window when the range changes", () => {
    const blocks = rackView(setBaseNote(kit(), 20));
    expect(blocks.filter((b) => b.onPush).map((b) => b.low)).toEqual([20, 36, 52, 68]);
  });
});

describe("renaming and clearing", () => {
  it("names several pads at once and trims the name", () => {
    const doc = renameNotes(emptyPadLayout(), [40, 41], "  Tom   Hi ");
    expect(doc.pads[40].name).toBe("Tom Hi");
    expect(doc.pads[41].name).toBe("Tom Hi");
  });

  it("guesses a category for a new name but never overrides a chosen one", () => {
    expect(renameNotes(emptyPadLayout(), [36], "Kick").pads[36].category).toBe("drums");
    expect(guessCategory("Open Hat")).toBe("cymbals");
    expect(guessCategory("Sub Bass")).toBe("bass");
    expect(guessCategory("Riser FX")).toBe("fx");
    expect(guessCategory("Zzz")).toBe("none");
    const chosen = setCategory(emptyPadLayout(), [36], "fx");
    expect(renameNotes(chosen, [36], "Kick").pads[36].category).toBe("fx");
  });

  it("clears pads, and an emptied pad is no longer in the document", () => {
    const doc = clearNotes(kit(), [36, 38]);
    expect(Object.keys(doc.pads)).toEqual(["68"]);
    expect(renameNotes(emptyPadLayout(), [36], "   ")).toEqual(emptyPadLayout());
  });

  it("returns the same document when nothing changed, so undo skips it", () => {
    const doc = kit();
    expect(renameNotes(doc, [36], "Kick")).toBe(doc);
    expect(clearNotes(doc, [1, 2, 3])).toBe(doc);
    expect(setBaseNote(doc, 36)).toBe(doc);
  });
});

describe("copy and paste", () => {
  it("pastes a block of pads in the same shape somewhere else on the grid", () => {
    // 36 and 41: one row up, one pad right.
    let doc = renameNotes(emptyPadLayout(), [36], "Kick");
    doc = renameNotes(doc, [41], "Snare");
    const clip = copyNotes(doc, [36, 41])!;
    expect(clip.hasShape).toBe(true);
    // Top-left of the copied shape is the pad above 36 (note 40); paste it at 76.
    const { doc: pasted, pasted: notes } = pasteClipboard(doc, clip, 76);
    expect(pasted.pads[72].name).toBe("Kick");
    expect(pasted.pads[77].name).toBe("Snare");
    expect(notes.sort()).toEqual([72, 77]);
    expect(pasted.pads[36].name).toBe("Kick");
  });

  it("drops what would fall off the grid instead of wrapping it", () => {
    let doc = renameNotes(emptyPadLayout(), [36], "A");
    doc = renameNotes(doc, [37], "B");
    const clip = copyNotes(doc, [36, 37])!;
    // Rightmost column: there is no pad to the right for "B".
    const edge = padToNote(7, 7, doc.baseNote)!;
    const { doc: pasted, pasted: notes } = pasteClipboard(doc, clip, edge);
    expect(notes).toEqual([edge]);
    expect(pasted.pads[edge].name).toBe("A");
  });

  it("pastes along the note numbers when the target is off the Push grid", () => {
    const doc = kit();
    const clip = copyNotes(doc, [36, 38])!;
    const { doc: pasted } = pasteClipboard(doc, clip, 110);
    expect(pasted.pads[110].name).toBe("Kick");
    expect(pasted.pads[112].name).toBe("Snare");
  });

  it("copies nothing from empty pads", () => {
    expect(copyNotes(kit(), [1, 2, 3])).toBeNull();
  });
});

describe("undo and redo", () => {
  it("steps back and forward through edits", () => {
    const a = emptyPadLayout();
    const b = renameNotes(a, [36], "Kick");
    const c = swapNotes(b, 36, 40);
    let h = pushHistory(pushHistory(createHistory(a), b), c);
    expect(canUndo(h)).toBe(true);
    h = undo(h);
    expect(h.present).toBe(b);
    h = undo(h);
    expect(h.present).toBe(a);
    expect(canUndo(h)).toBe(false);
    expect(undo(h)).toBe(h);
    h = redo(redo(h));
    expect(h.present).toBe(c);
    expect(canRedo(h)).toBe(false);
  });

  it("drops the redo stack when a new edit is made", () => {
    const a = emptyPadLayout();
    const b = renameNotes(a, [36], "Kick");
    let h = undo(pushHistory(createHistory(a), b));
    h = pushHistory(h, renameNotes(a, [36], "Snare"));
    expect(canRedo(h)).toBe(false);
    expect(h.present.pads[36].name).toBe("Snare");
  });

  it("does not record an edit that changed nothing", () => {
    const h = createHistory(kit());
    expect(pushHistory(h, swapNotes(h.present, 36, 36))).toBe(h);
  });
});

describe("reading stored and imported layouts", () => {
  it("round-trips through JSON export and import", () => {
    const doc = setBaseNote(setColor(kit(), [38], "#abcdef"), 20);
    const result = importPadLayoutJson(exportPadLayoutJson("Live set", doc));
    expect(result).toEqual({ name: "Live set", layout: doc });
  });

  it("drops invalid notes, categories and colours instead of failing", () => {
    const { layout, fallback } = readPadLayout({
      version: 1,
      baseNote: 37,
      pads: {
        "36": { name: "Kick", category: "drums", color: "#FF0000" },
        "128": { name: "Nope", category: "drums" },
        "-1": { name: "Nope" },
        "3.5": { name: "Nope" },
        "40": { name: "Odd", category: "banjo", color: "red" },
        "41": { name: "", category: "none" },
        "42": "not an object",
      },
    });
    expect(fallback).toBe(false);
    expect(layout.baseNote).toBe(36);
    expect(Object.keys(layout.pads)).toEqual(["36", "40"]);
    expect(layout.pads[36]).toEqual({ name: "Kick", category: "drums", color: "#ff0000" });
    expect(layout.pads[40]).toEqual({ name: "Odd", category: "none", color: null });
  });

  it("flags something that is not a layout, and never throws", () => {
    for (const raw of [null, undefined, 7, "x", [], {}, { version: 99, pads: {} }]) {
      const { layout, fallback } = readPadLayout(raw);
      expect(fallback).toBe(true);
      expect(layout).toEqual(emptyPadLayout());
    }
  });

  it("explains a file it cannot import", () => {
    expect(importPadLayoutJson("{nope")).toHaveProperty("error");
    expect(importPadLayoutJson('{"kind":"something-else"}')).toHaveProperty("error");
  });
});

describe("the placement table", () => {
  it("lists every assigned cell, lowest note first", () => {
    expect(layoutTable(kit())).toEqual([
      { note: 36, noteName: "C1", name: "Kick", category: "Drums", color: ORANGE, pushPad: "Row 1, Col 1" },
      { note: 38, noteName: "D1", name: "Snare", category: "Drums", color: ORANGE, pushPad: "Row 1, Col 3" },
      { note: 68, noteName: "G#3", name: "Sub Bass", category: "Bass", color: PURPLE, pushPad: "Row 1, Col 5" },
    ]);
  });

  it("includes cells Push is not showing, with no pad", () => {
    const rows = layoutTable(renameNotes(kit(), [120], "Stop All"));
    expect(rows[rows.length - 1]).toMatchObject({ note: 120, noteName: "C8", pushPad: "" });
  });

  it("writes CSV that survives commas and quotes in a name", () => {
    const csv = layoutTableCsv(renameNotes(emptyPadLayout(), [36], 'Kick, "big"'));
    const [header, row] = csv.trim().split("\r\n");
    expect(header).toBe("MIDI note,Ableton note,Instrument,Category,Color,Push pad");
    expect(row).toBe(`36,C1,"Kick, ""big""",Drums,${ORANGE},"Row 1, Col 1"`);
  });
});
