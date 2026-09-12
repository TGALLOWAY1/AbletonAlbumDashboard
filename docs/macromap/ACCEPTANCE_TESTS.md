# MacroMap — acceptance and regression tests

These are required test cases, **not tests already run**. Implement automated tests where appropriate and record manual checks explicitly. Catalog cases may use clearly labeled synthetic fixtures for mathematical/domain tests; passing a synthetic fixture does not certify a real plugin.

## A. Core journey

| ID | Scenario | Required outcome |
|---|---|---|
| A01 | First launch | Empty library; no fake user projects; explicit example-loader action. |
| A02 | Create rack and name slot 3 Growl | Saved rack, named macro, all sixteen positions present. |
| A03 | Select two parameters from different devices for Growl | One macro with two independent target assignments; consistent views/counts. |
| A04 | Set endpoints and reverse one assignment | Correct endpoint semantics, resolved units, and build instructions. |
| A05 | Move Growl from slot 3 to occupied slot 6 | Macro identities swap; mappings/notes/defaults/variation values follow identities. |
| A06 | Reload | Same semantic design, screenshots, pins, and last committed values. |
| A07 | Export full backup and import in fresh profile | Equivalent semantic design after complete ID remapping, including assets and pinned definitions. |

## B. Layout and interaction

| ID | Scenario | Required outcome |
|---|---|---|
| B01 | Main, compact, variation, selector, and export overviews | Always eight columns by two rows with correct slot numbers. |
| B02 | 360/390/430/768/1440-pixel widths | No unintended page overflow, clipped actions, or changed macro geometry. |
| B03 | Long labels and empty slots | Predictable truncation, full accessible name, no broken layout. |
| B04 | Tap, knob gesture, page scroll, Arrange drag | Actions are distinguishable; scrolling does not randomly reorder or change knobs. |
| B05 | Non-drag move-to-slot and keyboard controls | Same result as dragging, visible focus, understandable labels. |
| B06 | Open/close sheet; browser Back; soft keyboard | Focus restored; inputs and Save reachable; draft not silently discarded. |
| B07 | Select macro, move between tabs | Current rack/macro/device context persists appropriately. |
| B08 | Preview mode | Visual response only; no false audio/Live-connection wording. |

## C. Catalog, types, and preview

| ID | Scenario | Required outcome |
|---|---|---|
| C01 | Known bounds with omitted mapping endpoints | Pinned definition bounds inherited and visibly identified. |
| C02 | Unknown default or bound | Remains unknown/unresolved; no invented zero, 100, or midpoint. |
| C03 | Input 2.8 kHz for a Hz parameter | Correct canonical conversion and formatting; no unit mismatch. |
| C04 | Reversed and equal endpoints | Reversed response and fixed-value response work without extra contradictory flags. |
| C05 | Explicitly linear synthetic 0→10 mapping at t=0, .5, 1 | 0, 5, 10. |
| C06 | Explicitly approximate log-positive 100→10000 mapping at t=.5 | Approximately 1000; marked approximate, not native-certified. |
| C07 | Enum, boolean, and stepped fixtures | Valid typed values/options only; documented adapter or explicit preview limitation. |
| C08 | Negative-infinity special value export/import | Preserved as a typed special token, never NaN or null; no invalid interpolation. |
| C09 | Auto Filter planning mode changes parameter domain | Affected mappings need review; no silent Hz-to-pitch reinterpretation. |
| C10 | Parameter visible but disabled, or mapping capability unknown | Distinct statuses and actionable explanations. |
| C11 | Attempt assignment to an already assigned target | Move/Open existing/Cancel; no unnoticed duplicate assignment. |
| C12 | Update bundled catalog | Existing pinned designs do not silently change. |
| C13 | Unknown imported adapter | Safe endpoints-only downgrade; no executable imported code. |
| C14 | Default/current/variation values | Distinct semantics; recall does not overwrite macro defaults. |

## D. Devices, assets, and relationships

| ID | Scenario | Required outcome |
|---|---|---|
| D01 | Two Auto Filters with identical parameter names | Independent instance IDs, mappings, nicknames, and screenshots. |
| D02 | Reorder serial devices | Order updates; macro assignments remain attached to the same instances. |
| D03 | Duplicate device with and without assignments | New target identities; mapping-copy behavior matches explicit choice. |
| D04 | Delete mapped device, then Undo | Device, mappings, pins, and required asset references restored together. |
| D05 | Photo/file input, desktop drop, supported paste | All feed the same local image pipeline; unsupported clipboard path has a file-input fallback. |
| D06 | Oversized, malformed, unsupported, rotated image | Clear error or correctly oriented valid asset; no crash or partial write. |
| D07 | Place pin, resize screen, letterbox/zoom image | Pin remains attached to the same image-content location. |
| D08 | Replace screenshot | Pins become explicit review items, not falsely verified locations. |
| D09 | Move macro that has screenshot-linked parameters | Pin legend resolves the new slot number automatically. |
| D10 | Duplicate macro | Metadata copied; no silent competing target mappings. |
| D11 | Hosted modules with repeated names | Stable module-instance addresses; reordering does not retarget assignments. |

## E. Variations and build workflow

| ID | Scenario | Required outcome |
|---|---|---|
| E01 | Save Default/Drop, edit preview, recall | Correct stored values and Modified state; no silent snapshot overwrite. |
| E02 | Reorder macros after saving variations | Values follow logical macro identities, not old slot positions. |
| E03 | Add macro after an older variation | Existing macro’s value remains; absence from older variation is visible. |
| E04 | Check build step, change endpoints/target/slot | Relevant instruction marked changed; unrelated steps preserved where appropriate. |
| E05 | Edit planning device order/configuration | Build projection updates from source data; no stale copied instruction content. |
| E06 | Export image/text from a long rack | Complete content independent of viewport scrolling; exact 8×2 macro image. |
| E07 | By-macro/by-device/selected-set/diagram | Same relationships, IDs, labels, and counts; diagram explicitly denotes control mappings. |

## F. Persistence and failure handling

| ID | Scenario | Required outcome |
|---|---|---|
| F01 | Database quota/write failure | No false Saved state; draft retained and recovery export offered. |
| F02 | Two tabs edit same rack revision | Conflict detected; no silent last-writer data loss. |
| F03 | Old supported schema | Tested migration preserves designs and assets. |
| F04 | Unsupported future schema or corrupt JSON | Import rejected before mutation; existing library intact. |
| F05 | Missing backup image | Clear missing-asset warning; no unrelated corruption. |
| F06 | Duplicate IDs, dangling target, invalid bounds, invalid normalized values | Rejected or explicitly quarantined before commit. |
| F07 | ZIP traversal, huge expansion, invalid MIME | Rejected safely; no arbitrary network fetch or code execution. |
| F08 | Offline after initial app load | Existing racks and bundled definitions work without network calls. |
| F09 | App/service-worker update during editing | No forced draft loss or database reset. |
| F10 | Last 50 structural edits and Undo/Redo | Relationships and required assets remain recoverable. |

## G. Manual release checks

Test on an actual iPhone/Safari session: file/photo selection, clipboard fallback, soft keyboard, bottom safe area, touch drag versus page scroll, direct entry into a knob, editor dismissal, and backup sharing/restoration. Report device/browser versions and any unavailable checks honestly.

Automated Playwright emulation is useful but must not be reported as a real-device test. Run a screen-reader/keyboard pass and a separate visual pass against the reference images after correcting their known inconsistencies.

Use a stress fixture of 16 macros, 20 devices, and 150 mappings. Record interaction responsiveness, unnecessary re-renders, image-loading behavior, and hardware/browser context. Do not invent frame-rate measurements.

## Exit evidence

Attach test command results, representative application screenshots, catalog coverage status, and a completed core-journey demonstration to the implementation handoff. Unimplemented features and unverified fields must remain visible in the report.
