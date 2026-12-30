# Pad Layout Designer

> Moved here from CLAUDE.md, which now holds the rules and points to this file for the reasoning.
> Read it before changing this area; when the code changes, change this with it.

`/pad-layouts` plans a Push 64 Pads performance layout and shows where each
instrument goes in a Drum Rack. It is a planning tool: no MIDI, no Live
connection. One responsive route (not a track surface, so the parity rule's
two routes do not apply), drawn dark by `.pad-studio` in `globals.css`, which
redefines the theme's colour variables on its own root so the shared
`Button`/`Input` turn dark inside it with no class changes.

- **Assignments are keyed by MIDI note number (0–127), never by pad
  position.** `PadLayoutDoc.pads[36]` is the cell at C1 whatever Push is
  showing; `baseNote` is view state that travels with the layout. Scrolling
  the range therefore cannot move, drop or duplicate anything.
- **The Push grid and the Drum Rack are two drawings of one document**
  (`pushView`, `rackView` in `src/lib/pad-layout/layout.ts`). There is no
  syncing code to keep them in step, and selection, hover and the clipboard
  are in note numbers too — selecting a rack cell *is* selecting its pad.
  Do not give either view state of its own about what a cell holds.
- **Only `src/lib/pad-layout/mapping.ts` knows where a pad lands.** The
  arrangement is data (`PUSH_64_PADS`: two 4-wide halves, rows of four,
  halves 32 apart, base C1, 16-note pages, base up to 112), checked against
  Ableton's own Push 1/2 control script but **not** against a Push 3 script
  or hardware. Correct it there and nowhere else; `noteToPad` searches rather
  than inverts so a new mapping needs no second formula. `padToNote` returns
  null rather than an address outside 0–127, which is how the dead pads at
  the top of the rack are drawn.
- Note names follow Live (60 = C3, so 0 = C-2 and 127 = G8).
- Rack pages are cut relative to the base note, as Live's are (its default
  page starts at 36, not at a multiple of 16), so what Push shows is always
  exactly four whole pages and the short pages sit at the ends of the rack.
- Every edit in `layout.ts` is pure and **returns the same object when it
  changed nothing**; `history.ts` (whole-document undo/redo) relies on that
  to skip no-op steps.
- A pad's colour is its category's unless one was chosen by hand
  (`color: null` means "the category's"); picking a category clears the
  override. Categories are a list in code with no check constraint.
- Persistence copies the dashboard's: one row per named layout in
  `pad_layouts` (migration 0039), the document stored whole, sanitized by
  `readPadLayout` on the way in and out (never throws), and a save
  conditional on the revision it was based on. The page edits a draft —
  nothing is written until Save — and a layout with no row yet has
  `id: null`; New, Duplicate and Import all make one. Without the table the
  designer still opens and exports; saving names the file to run.
- Drag is Pointer Events through `usePadDrag`; the drop target is whatever
  element under the pointer carries `data-pad-note`, in either view. **A
  mouse drags on travel; a finger drags only after holding still** (350ms,
  the home-screen gesture), because a finger that travels is a scroll and the
  grid is most of a phone's screen. Once a hold completes, a non-passive
  `touchmove` listener holds the page still. Do not put `touch-action: none`
  on the pads for touch.
- **Presses are handled on `click`, not `pointerup`,** and a double press is
  detected there (two clicks on one cell within 400ms), not by `dblclick`. A
  touch is followed by a compatibility `mousedown` that focuses the cell, so
  anything focused from `pointerup` loses focus at once; `click` is after it
  and still a user gesture, which iOS needs to raise the keyboard.
- **Nothing on this page may depend on hover, a modifier key or a double
  click alone.** Each has a touch path: hover linkage is also selection;
  Shift/⌘ is the "Select several" toggle (shown for a coarse pointer); drag
  is also "Move to another pad" in the inspector, then a tap on the
  destination; rename by double press focuses the inspector's field on touch
  instead of a field on the pad (a 16px field does not fit a 40px pad).
- Narrow (under `@3xl` of the designer's own width) the order is Push grid,
  inspector, rack — a tap on a pad is followed by the inspector, so it sits
  directly under the grid with its actions above the pickers. The rack there
  is as tall as its pages with no inner scroll box (the dashboard's "no
  scroll box inside a scrolling page" rule) and shows only the pages on Push
  until asked for all 128.
- Cells show the note name only. MIDI numbers are the storage key and stay in
  the CSV export, but are not printed on pads, rack cells or the image.
- The PNG export is drawn on a canvas from the same two view models
  (`export-image.ts`), not captured from the DOM.
