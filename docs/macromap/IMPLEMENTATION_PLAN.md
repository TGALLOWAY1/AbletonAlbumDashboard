# MacroMap — Codex implementation plan

**Prepared:** September 12, 2026  
**Deliverable:** A mobile-first, local-first Ableton macro-layout and effect-chain planning app.  
**Status:** Implementation specification; not an implemented app or a certified device catalog.

## 1. Product objective

Build a fast workspace for designing a rack’s performance controls before, or while, assembling that rack in Ableton Live. The central object is always the **16-macro layout**. Effect chains, screenshots, parameter selectors, variations, and build sheets support that layout; they must not become an unrelated plugin-management application.

The principal workflow is:

> Create a rack → name macros → add effect instances → choose real device parameters → assign parameters to macros → optionally restrict or invert ranges → rearrange macro positions → save variations → use a build sheet in Ableton.

Support the reverse entry point equally well: starting from a selected macro, add a parameter from an existing or newly created effect.

A useful first end-to-end demonstration is: create “Bass Movement,” name Macro 3 “Growl,” add Auto Filter and Saturator, assign one parameter from each to Growl, set optional endpoints, move Growl to slot 6, save a variation, reload, and export/import the design without losing anything.

## 2. Non-negotiable decisions

### 2.1 Layout and identity

The macro overview is **eight columns and two rows**:

```text
1   2   3   4   5   6   7   8
9  10  11  12  13  14  15  16
```

This applies to the main editor, compact selectors, mapping screens, variations, and exports. Never replace it with sixteen controls in one row, a four-by-four overview, a carousel that hides the second row, or an ellipsis that omits slots. A separate accessible list/focused editor is welcome, but the canonical overview retains its geometry.

Slots are positions. Macros are stable identities. Moving Growl from slot 3 to slot 6 changes its position, not its mappings, notes, saved variation values, or screenshot associations.

### 2.2 Visual references versus technical truth

The supplied images establish the neutral, Ableton-inspired visual language. They do **not** establish valid parameter names, units, ranges, default settings, device routing behavior, or complete catalogs. Resolve conflicts in this order:

1. Explicit product requirements in this specification.
2. Version-specific, evidenced device definitions.
3. Mockup styling and visual hierarchy.

Several later mockups show a single row of sixteen macros, inconsistent navigation, illustrative parameter units, and text implying audio playback. Correct those inconsistencies rather than reproducing them.

### 2.3 Design preview, not an audio engine

This release plans configurations. It does not process audio, host VST/AU plugins, control Live, or automatically install mappings in Live. Replace the mockups’ “Play” label with **Preview**. Never display “hear changes,” “connected to Ableton,” or “live audio” without an implemented, tested integration.

A screenshot is static reference imagery. Its pins are interactive overlays; its photographed controls do not become working DSP.

### 2.4 Fast entry and privacy

A macro can be created with only a name. A mapping can be saved without manually entering both endpoints. No login, API key, subscription, cloud service, or AI service is required for the core product. Screenshots and designs stay in the browser unless the user explicitly exports them.

New users start with an empty library. Offer an explicit “Load example rack” action; never present seeded sample projects as the user’s own work.

## 3. Release boundaries

| Release | Deliverable |
|---|---|
| First vertical slice | Persistent rack, exact 8×2 editor, macro naming/reordering, a small truthful parameter catalog, one working parameter-to-macro workflow, and an initial build-sheet export. |
| Core release | Screenshot-backed serial effect chain, parameter selectors, ranges/inversion, pins, mapping views, variations, build checklist, complete backup/import, offline shell, and mobile QA. |
| Catalog expansion | Broader Ableton stock audio effects, then Minimal Audio, Xfer/Serum 2 FX, and Kilohearts, using the same screens and schemas. |
| Later integrations | Cloud sync, MIDI/Live bridge, native Live-file generation, screenshot recognition, and custom modulation curves. These are not prerequisites for the core release. |

The core app supports a **single serial effect chain**. Do not imply that it models parallel chains, return routing, feedback networks, or nested Ableton racks. Preserve an extension point for hosted plugin modules without building a general graph editor now.

## 4. Repository discovery and proposed stack

Before installing anything, inspect the selected repository: package manager, framework, routes, state, persistence, tests, styling, and deployment configuration. Preserve a suitable existing architecture. Do not assume this is part of another music app, LifeOS, or an existing dashboard merely because those projects exist.

For an empty repository, use this default:

| Concern | Proposed choice |
|---|---|
| App | React + TypeScript + Vite |
| Navigation | Existing router, otherwise React Router |
| Styling | CSS variables and component styles; reuse Tailwind only when already established or clearly useful |
| Durable data | IndexedDB through Dexie |
| UI state | React state/context initially; Zustand if needed for shared transient workspace state |
| Drag/reorder | A maintained, accessible drag-and-drop library; verify its current React API before installation |
| Runtime validation | Zod or the repository’s established equivalent |
| Tests | Vitest, React Testing Library, Playwright |
| Graphics | SVG knobs, range tracks, and the small relationship diagram |
| Deployment | Static build compatible with the repository’s hosting; no backend required |

Use compatible stable package versions, record them in the lockfile, and record the supported runtime. Do not guess package APIs or replace an existing working stack unnecessarily. Vite documents React/TypeScript templates and static production builds [S4]; Dexie documents IndexedDB-backed React usage [S5].

Recommended boundaries:

```text
src/
  app/                 routes, shell, workspace selection
  features/
    racks/             library and rack lifecycle
    macros/            grid, focused editor, rearranging
    chain/             device instances, screenshots, order
    mappings/          selector, editor, preview, relationships
    variations/        snapshots and comparison
    build/             derived checklist and build sheet
    transfers/         import/export and backup
  components/          shared accessible controls
  domain/              models, commands, invariants, selectors
  catalog/             immutable definitions and revisions
  storage/             repositories, migrations, transactions
  images/              validation, resizing, assets, pin geometry
  styles/              tokens and global layout
  tests/               fixtures and integration helpers
```

Do not scatter mapping logic or catalog constants through page components. The same selectors must power every displayed relationship and count.

## 5. Navigation and shared workspace

Use four consistent rack-level destinations: **Macros · Chain · Mappings · Build**. Place Variations within Macros. Open the rack library from the rack title/back affordance; keep settings in a small global menu.

Suggested URLs:

```text
/racks
/racks/:rackId/macros
/racks/:rackId/chain
/racks/:rackId/mappings
/racks/:rackId/build
```

Editors can be sheets on mobile and side panels on desktop. Keep a selected macro identity, selected device identity, and optional mapping filter in shared workspace state so switching tabs preserves context. Browser Back closes an editor or navigates meaningfully instead of discarding the entire workspace.

The Chain and Mappings screens show a compact, optionally collapsible **8×2 macro overview** and the selected macro’s name. It must not consume most of the viewport or crowd the current task.

## 6. Visual and responsive specification

Use warm/light neutral grays, charcoal text, subdued orange accents, thin borders, restrained corner radii, and compact, legible controls. Avoid neon, glowing gradients, oversized marketing headings, decorative charts, or giant empty cards.

Starting tokens, subject to contrast testing:

```css
--app-bg: #e6e5e0;
--panel: #f3f2ed;
--panel-muted: #deded7;
--text: #232522;
--text-muted: #62655f;
--border: #b8bbb3;
--accent: #c67d3e;
--accent-wash: #ead7bd;
```

Render the app itself, not the iPhone bezel, Dynamic Island, status bar, or fake home indicator shown in the reference photographs. Avoid embedding mockup screenshots as the implemented interface.

Use a compact SVG rotary control with clear name, slot number, and value. Names may truncate in the overview but must be fully available in the focused editor and accessible label. Avoid rotating text or very small multi-line metadata.

Optimize first for approximately 390-pixel-wide portrait phones; test 360, 390, 430, 768, and 1440 CSS-pixel widths. At narrow sizes, conserve outer padding rather than changing the macro arrangement. Prefer 44-pixel touch targets for primary actions; provide a large focused editor and an accessible position picker where compact macro cells cannot offer comfortable manipulation.

Mobile needs visible labels, no hover-only actions, keyboard-safe sheets, and bottom navigation that respects safe areas. Desktop should use the available width for a rack overview, chain, and inspector instead of stretching phone cards into giant empty panels.

## 7. Macro editor and rearranging

A macro supports a full name, optional short label, optional category/color, notes, intent text, low/high descriptive labels, a default normalized value, and a current preview value. Most fields belong under optional details; quick naming stays one action away.

**Edit mode:** tapping opens the editor. Rearranging requires an explicit Arrange action or a dedicated drag handle.  
**Preview mode:** changing a macro updates visual parameter previews, never audio. Opening details remains possible without initiating a drag.

A focused editor contains a large knob plus an accessible slider/direct numeric entry. Offer a percentage or 0–127 display preference; store one normalized continuous value from 0 to 1. Do not unintentionally reduce every continuous parameter to 128 steps.

Rearranging rules:

- Dropping onto an occupied slot swaps the two macro identities. Dropping into an empty slot moves the macro.
- Preview the destination before release. Support Cancel and Undo.
- Provide “Move to slot…” as a non-drag alternative, with the same 8×2 arrangement.
- Mapping labels, build instructions, and pin legends derive their displayed macro numbers from the current slot layout.
- Notes, default values, category, mappings, and variation values follow the macro identity.

Exactly sixteen slots always exist. Empty slots are permitted. Clearing a macro previews the affected mappings and removes only that macro’s records and variation entries; Undo restores them together.

Duplicate-rack copies all related data with new identities. Duplicate-macro copies descriptive settings by default; it must not silently create competing assignments to the same existing target parameter. A future “duplicate with devices” operation can explicitly create independent targets.

## 8. Effect-chain and screenshot workflow

Each device card represents a **specific instance**, not merely a product name. Two Auto Filters must remain distinguishable, for example “Auto Filter — Pre” and “Auto Filter — Post.” Display vendor, definition/version, thumbnail, planned enabled state, mapping count, and concise mapped-parameter rows.

Reorder the serial chain using drag handles and Move Up/Down controls. Reordering changes device order without changing macro assignments. A planned bypass switch is a configuration note, not audible playback control.

Offer three equivalent entry paths:

1. Select an effect from the catalog, optionally attach a screenshot.
2. Add a screenshot using file/photo selection, paste, or desktop drop, then select its device definition.
3. Create a clearly labeled custom device when the catalog does not cover the effect yet.

The screenshot is **not** the parameter database. No OCR or recognition is required. A device/version chooser associates the image with a catalog definition. An unknown screenshot must remain a usable custom reference rather than being assigned a guessed identity.

Use a simple confirmation: device identity, optional instance nickname, screenshot preview, then Add Effect. Opening this flow from a selected macro should preserve that selection and offer “Add and map parameter.”

Duplicate-device creates a new device identity and, by default, no mappings. An explicit “copy assignments” choice may assign the copied instance’s independent parameters to the same macros. Delete-device previews its mapping/pin impact and offers Undo.

## 9. Parameter catalog and selector

Keep definitions versioned and separate from user projects. Begin with Utility, Auto Filter, and Saturator for the vertical slice; expand to EQ Eight and Roar before the initial catalog milestone is considered complete. The catalog may be partial, but every listed field must be truthful about its evidence.

The selector supports search by canonical name, UI label, and aliases; grouping by functional section; mapped/unmapped filters; unit/type display; and a clear existing-assignment indicator.

Definitions need stable parameter IDs, device version scope, name/label/aliases, type, unit, legal bounds or options, optional factory default, state dependencies, host-mapping status, preview behavior, and provenance. Do not invent missing bounds, exact defaults, or macro-mappability because a manual mentions a control. Separate field-level documentary evidence from tested host behavior.

Support continuous numeric, stepped numeric, enum, boolean, and explicit special values such as negative infinity. A boolean is not automatically a 0–100% slider. A tempo division is not automatically a decimal in seconds.

State-aware behavior is required. For example, the current Auto Filter documentation describes mode-dependent Freq/Control/Pitch controls and different units for LFO time modes [S2]. Utility separately documents a Bass Mono switch and a Bass Mono Frequency control; these are not one percentage parameter [S2]. These examples are reasons to build proper metadata, not to hard-code exceptions into the UI.

The user may set planning configuration such as filter type or time mode. Changing it must re-evaluate affected mappings. Preserve incompatible mappings as “Needs review,” explain the conflict, and exclude them from validated build steps until resolved. Never silently reinterpret a Hertz range as semitones.

If a mapped setting itself changes a device’s parameter domain during preview, conservatively show dependent mappings as needing review unless that behavior has an explicitly tested adapter. Do not pretend a static filter is sufficient for dynamic configuration changes.

See `docs/catalog/DEVICE_CATALOG_GUIDE.md` for the evidence and expansion workflow.

## 10. Mapping editor and preview semantics

Allow both entry paths: Macro → Add Mapping → Device/Parameter, and Device → Map Parameter → Macro. Both invoke the same command and create the same domain object.

Show a read-only legal device range when known, then editable mapping endpoints labeled **At macro minimum** and **At macro maximum**. These labels remain understandable for reversed mappings. In Live, inverted mappings are created by exchanging the effective Min/Max values [S1].

Endpoints are optional. An omitted endpoint inherits the corresponding bound of the **pinned** device-definition revision when that bound is known. Display the resolved inherited value as “Device minimum/maximum.” When an inherited bound is unknown, preserve an unresolved endpoint; do not substitute zero or 100.

The Reverse action exchanges endpoint specifications. Do not store a separate inversion flag that can contradict the stored endpoint order. Equal endpoints are allowed for a fixed target value. Parse compatible unit input, such as 2.8 kHz into the parameter’s base Hz unit, without discarding the user’s intent.

The macro’s default is a macro-level value. A mapped parameter’s initial preview is derived from that value and its mapping. Do not allow independent per-mapping “defaults” that imply the same macro can be at several positions simultaneously. An unmapped fixed device setting can be a separate planning field.

### Preview fidelity

A correct domain and unit do not prove the device’s exact macro-to-value curve. Use three explicit states:

| State | Behavior |
|---|---|
| Tested native mapping | Use the version-scoped, tested conversion adapter. |
| Approximate planner preview | Use an explicitly selected, clearly labeled mathematical approximation. |
| Endpoints only | Show endpoints and normalized progress, not a fabricated intermediate physical value. |

For a tested parameter conversion `f` from normalized device position to physical value, convert both endpoints into device positions `a` and `b`, then evaluate `f(a + (b - a) * t)` for macro position `t`. The interpolation is in device space, not automatically in displayed physical units.

Use arithmetic interpolation only for an explicitly linear adapter. Use logarithmic interpolation only with evidence or as an explicitly approximate positive-domain preview. Handle stepped and enum controls with their defined value lists/thresholds. Do not perform arithmetic on a string sentinel representing negative infinity.

The core planner permits only one assignment per rack target address. Mapping an already assigned parameter offers **Move assignment**, **Open existing**, or **Cancel**. Multiple different parameters can belong to one macro. This is an intentional core-product invariant; verify actual target-version Live behavior separately rather than treating the invariant itself as documentary proof.

## 11. Screenshot pins

Pins link a location on an image to a parameter target address, not to a displayed text string or a macro position number. Assigning or moving a mapping automatically changes the pin’s macro label.

Store image coordinates normalized to the actual oriented image content: x/y in 0–1. Account for object-fit letterboxing and zoom. Do not store viewport pixels.

Allow select parameter → tap location → save pin; move/remove pin; tap pin → open mapping/editor; and a textual pin legend. Pin numbers are display annotations and are not parameter identities.

Replacing or recropping an image requires pin review. Preserve old coordinates only behind an explicit review state; do not imply they still identify the correct controls. The initial release can omit cropping to avoid unnecessary geometry complexity.

## 12. Mappings view and relationships

Support three focused presentations driven by the same records:

- **By macro:** selected macro, mapped devices and parameters, endpoints, current preview, and unresolved warnings.
- **By device:** each parameter’s assigned macro and mapping details.
- **Selected set:** filter to any subset of macros or devices for a manageable cross-device view.

A small SVG diagram can show one selected macro branching to its device parameters. Clearly label these as **control mappings**, not audio signal routing. The ordered Chain screen communicates the separate serial signal order.

Never rely on a sprawling node graph for ordinary editing. Use expandable rows on mobile. Clicking a diagram edge or row opens the same mapping editor. Counts, labels, and highlights are derived, not duplicated state.

## 13. Variations, defaults, and build sheet

Variations save preview values keyed by macro identity. They do not save a second copy of the rack’s structure. Support save, recall, rename, duplicate, delete, overwrite confirmation, and comparison showing changed macros. Mark the active variation “Modified” after preview edits; do not silently overwrite it.

Recalling a variation changes current preview values, not macro defaults or endpoint definitions. Moving a macro leaves the variation intact. New macros absent from an older variation keep their current values; clearly indicate that the variation does not include them.

The Build screen is a read-only projection of the design plus independent completion records. Include device instance order and configuration, macro names/positions, parameter paths, endpoint values/units, reversed assignments, unresolved issues, notes, and variation values.

Group instructions by macro and optionally by device. Let the user check off each mapping as it is recreated in Live. Completion records include a relevant content fingerprint: changing endpoints, destination macro, or target definition marks the affected step “Changed since checked.” Reordering the chain updates chain-assembly steps. Do not let obsolete instructions stay permanently marked complete.

Offer text/Markdown build-sheet export and a macro-layout image. Exported visuals must come from domain data, not a screenshot of the phone UI or a hidden scroll container. No `.adg` or `.als` compatibility claims in this release.

## 14. Data, persistence, and backups

Use the domain contract in `docs/DATA_CONTRACT.md`. At minimum, separate Rack, Macro, DeviceDefinition, DeviceInstance, ParameterDefinition, Mapping, Variation, ImageAsset, ScreenshotPin, and BuildCheckpoint.

Store sixteen slot references separately from macro objects. Use stable UUIDs for user-created entities and immutable revisioned catalog IDs for definitions. Store device-instance order separately from device identity. A nested module target needs stable module-instance identity, not a transient module index.

Persist committed designs and image Blobs in IndexedDB. Avoid base64 screenshot strings in localStorage. A repository layer is the durable boundary; transient form drafts and gesture state do not become a second independent authoritative project store.

Use transactions for related changes and a serialized write path. Display “Saved locally” only after a successful commit; surface write failures and offer export recovery. A knob gesture is one undoable operation, not hundreds. Keep session undo/redo for at least 50 structural edits, retaining assets needed for Undo until safe cleanup.

Handle existing data before seeding anything. A migration failure must not reset the library. Reject unsupported future schema versions without altering existing records. Use optimistic revisions or equivalent conflict detection so a second tab cannot silently overwrite a newer project.

Browser storage can be quota-limited or evicted [S6]. Therefore, provide both:

1. A clearly labeled **Design JSON — excludes images** export.
2. A complete `.macromap.zip` backup containing a manifest, project JSON, referenced definition snapshots/custom definitions, and screenshot assets.

Import previews project name, version, counts, and warnings; validates before any writes; and creates a new rack copy by default with a complete ID remap. A failed or canceled import leaves existing data unchanged. Missing image assets remain explicit warnings rather than broken invisible references.

## 15. Image handling and safety

Accept PNG, JPEG, and WebP initially. Validate decoded content, file size, dimensions, and image orientation; do not trust extension alone. Start with product limits of 10 MB and 25 megapixels per uploaded image, then create a legible display asset with a maximum 2560-pixel long edge plus a small thumbnail. Explain unsupported HEIC input instead of crashing or silently misreading it.

Keep processing local and lazy-load large images. Store metadata separately from Blobs; revoke temporary object URLs. Reject imported active SVG/HTML content for screenshots. Never execute strings embedded in imported project files or render user text as unsanitized HTML.

For ZIP imports, reject path traversal, duplicate manifest paths, excessive entry counts, and decompression bombs. A starting cap is 100 MB total uncompressed content and 250 entries; test the policy and explain failures. Do not fetch arbitrary external URLs from imported files.

Imported image bytes, definitions, mapping references, and special values must all pass validation before transaction commit.

## 16. Implementation milestones

Each milestone ends with a working demonstration, focused tests, and a small scoped commit when permitted. Do not build every screen as static placeholders and defer all functionality until the end.

### M0 — Inspect and establish the execution plan

Inspect the repository, run existing checks, identify baseline failures, reconcile dependencies, read all design references, and record architecture decisions. Create/update `docs/EXECUTION_PLAN.md` and `docs/CATALOG_STATUS.md`. Merge the supplied agent guidance with existing `AGENTS.md`; do not replace unrelated instructions.

**Exit:** reproducible setup, known test commands, explicit scope, and no invented assumptions about repository structure or Live version.

### M1 — Persistent macro-layout core

Implement library create/rename/duplicate/delete, blank-state onboarding, the 8×2 overview, quick naming, focused editor, defaults/preview values, swap/move, undo, and durable saving. Use shared visual tokens from the start.

**Exit:** create Growl in slot 3, move it to 6, reload, and recover the same name, identity, position, and values. The grid remains correct at all target widths.

### M2 — First truthful end-to-end mapping

Implement the definition schema, initial evidenced Utility/Auto Filter/Saturator fields, device instances, parameter selector, mappings, optional endpoints, reversal, and a basic text build sheet. Build both macro-first and device-first entry paths.

**Exit:** two parameters from separate devices map to Growl; range editing and reordering are reflected everywhere. Unknown catalog fields remain unknown rather than fabricated. Exported instructions match the stored design.

### M3 — Screenshot-backed effect chain

Implement image selection/paste/drop, device identification, optional nicknames, thumbnails, planned bypass state, reorder, duplicate/delete, and normalized screenshot pins. Add missing-file, unsupported-image, and quota-error handling.

**Exit:** create two instances of the same device, attach different screenshots, map them independently, reorder the chain, reload, and preserve every mapping and pin association.

### M4 — Relationship and preview workspace

Implement by-macro/by-device/selected-set views, the small control diagram, mode-dependent parameter availability, and fidelity-aware previews. Optimize updates around the selected macro.

**Exit:** moving a macro highlights the correct set of mappings, current displayed values have honest fidelity labels, and changing a device mode produces review warnings without data loss.

### M5 — Variations and reliable build workflow

Implement snapshot CRUD/recall/compare, modified indicators, complete build-sheet sections, checkboxes with change detection, and data-driven macro-layout image export.

**Exit:** save Default and Drop, move a macro, recall both, and see the same logical macro values. Changing a checked mapping makes only the relevant work stale.

### M6 — Portability, offline use, and resilience

Implement complete ZIP backup/import, JSON-only export/import, source-definition snapshots, schema migrations, multi-tab conflict handling, offline app shell, and storage diagnostics. A service-worker update must never wipe project data or interrupt an unsaved form.

**Exit:** back up a screenshot-rich project, import in a fresh browser profile, compare all identities after remapping and all semantic content, and use the app after an initial load without a network connection.

### M7 — Core catalog and release-quality QA

Expand the initial catalog to include EQ Eight and Roar with explicit coverage/evidence reporting. Complete responsive, keyboard, touch, screen-reader, failure, and performance testing. Conduct an independent review pass focused on silent corruption, unit mistakes, unsupported fidelity claims, and visual drift.

**Exit:** all critical cases in `docs/ACCEPTANCE_TESTS.md` pass or are explicitly blocked with a truthful reason; no unsupported manual assumptions are represented as verified compatibility.

### M8 — Catalog expansion without redesign

Broaden Ableton coverage, then introduce Minimal Audio, Xfer/Serum 2 FX, and Kilohearts definitions and hosted-module addressing where verified. Expand only through catalog/adapters, not vendor-specific versions of every screen.

**Exit:** an evidenced effect from each requested vendor uses the same upload, selector, mapping, variation, and build workflow. Publish precise coverage; never equate a vendor tab with a complete supported catalog.

## 17. QA, performance, and completion

Unit-test domain commands before relying on UI tests: slot uniqueness, mapping referential integrity, endpoint resolution, units, inversions, enum/boolean behavior, variation identity, and import remapping. Use integration tests for database transactions, migrations, image assets, and derived build state.

Use Playwright browser/device emulation for automated responsive and touch-capable tests [S7], then separately test on an actual iPhone/Safari session. Emulation is not a substitute for checking real keyboard behavior, file selection, clipboard permissions, scrolling, and safe-area handling.

Suggested stress fixture: 16 macros, 20 device instances, and 150 mappings, with screenshots loaded lazily. Aim for visibly smooth macro interaction and no avoidable long-task stalls; record the tested hardware/browser rather than claiming universal frame rates. Do not rerender every image card for every knob movement.

Final completion requires real interactions, persistence, undo, complete backup restoration, source-aware catalog data, the approved visual language, and reproducible test evidence. No dead buttons, unconditional “success” toasts, or hard-coded fake counts.

At handoff, report implemented milestones, exact commands and outcomes, screenshots at target widths, catalog coverage and blocked fields, known limitations, and commit references. Do not claim a browser/device/manual verification that was not actually performed.

## 18. Codex working agreement

Read the project guidance and this plan before implementation. Keep a living execution plan with completed steps, decisions, surprises, tests, and the next actionable item. Official Codex guidance supports repository instructions through `AGENTS.md` and multi-step work through living execution plans [S8, S9].

Make small, independently testable changes. Run relevant tests as features land and lint/typecheck/build before declaring milestones complete. Reuse existing controls and architecture; do not conduct unrelated refactors or alter other user projects.

Continue through unblocked core milestones instead of stopping at a visual scaffold. When a catalog field cannot be verified, isolate that field as unknown and continue building the product. Ask for user input only when genuinely required by access, irreversible decisions, or missing target-version evidence.

Do not deploy, connect accounts, create API keys, add analytics, or enable paid services without explicit authorization. This core app requires none of them.

## 19. Source notes

Sources were consulted on September 12, 2026. They establish the documentation strategy and selected behavioral facts, **not** a complete tested catalog. A manually documented parameter is not automatically host-mappable or precisely calibrated.

See `docs/SOURCES.md` for primary-source URLs and source-specific limits. The Xfer product page was accessible, but its direct online manual endpoint was not retrieved successfully during preparation; treat exact Serum 2 FX parameter coverage and host exposure as an implementation verification task.
