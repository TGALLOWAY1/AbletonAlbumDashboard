# MacroMap — design-reference instructions

The PNGs in `docs/design-reference/` are the approved concept images from the conversation, copied into this package for visual reference. They are not screenshots of an implemented app, and the depicted plugin images are illustrative rather than a canonical manufacturer parameter inventory.

## Preserve

The original MacroMap identity: light neutral panels, charcoal type, subdued orange highlights, thin separators, recognizable rotary controls, and compact device/mapping editors. The central activity is arranging and understanding the sixteen macros.

Use the two-row macro overview visible in the variations reference as the spatial rule. Other screens should feel like drilldowns or companion views of that same rack.

## Correct before implementing

- Some later images incorrectly show sixteen macros in one horizontal row, or hide positions behind an ellipsis. Every implemented overview is 8×2, with 1–8 above 9–16.
- Bottom navigation varies across images. Standardize Macros / Chain / Mappings / Build; put Variations inside Macros.
- “Play” and “hear” language overstates the planning app. Use Preview and visual-response descriptions.
- Device labels, units, ranges, displayed factory settings, and some mapping relationships are illustrative. Source actual technical fields from the evidenced catalog, not these pixels.
- Omit the photographed phone bezel, operating-system chrome, fake status time, and home indicator.
- Improve cramped form controls, repeated headers, redundant selected-macro summaries, and oversized empty panels rather than treating them as pixel-perfect requirements.
- All displayed counts and values must come from user data, not the numbers printed in a reference.

## Included references

| File | What it contributes |
|---|---|
| `01-macro-editor.png` | Large focused knob, macro naming/details, and mapped-parameter editing. |
| `02-mapping-preview.png` | One macro controlling several parameter rows; correct its technical examples and playback text. |
| `03-variations-and-grid.png` | Correct two-row/eight-column macro overview and saved-state concept. |
| `04-build-sheet.png` | Checklist/build-sheet concept and export affordances; not authoritative parameter data. |
| `05-effect-chain.png` | Screenshot-backed device cards connected to the rack context. |
| `06-add-effect.png` | Screenshot association, vendor/device search, and device identity selection. |
| `07-parameter-selector.png` | Grouped parameter search/selection within the selected macro workflow. |
| `08-mapping-assignment.png` | Mapping endpoints, direction, macro choice, and screenshot pin legend. |
| `09-control-relationships.png` | Selected macro branching to multiple devices; label this control mapping, not audio flow. |

The application must use real HTML/SVG controls and responsive layouts. These PNGs are not production UI components or verified device assets.
