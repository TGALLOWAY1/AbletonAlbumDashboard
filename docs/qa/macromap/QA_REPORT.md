# MacroMap implementation and QA — 2026-09-12

MacroMap is implemented at `/macromap` inside AbletonAlbumDashboard. The existing Next.js/React/TypeScript/pnpm stack and dashboard navigation are retained. The supplied standalone handoff is preserved under `docs/macromap/`; root `AGENTS.md` adds scoped guidance and preserves `CLAUDE.md`. Work progressed through M0–M7; broader vendor catalog expansion is deferred for evidence.

## Implemented behavior

- Empty local rack library, explicit example loader, create/rename/duplicate/delete racks. Every overview uses eight columns and two rows, 1–8 above 9–16. Stable macro IDs survive position changes and occupied-slot swaps.
- Name-first macro creation, metadata/details/defaults, focused Preview slider and continuous normalized values with percentage or 0–127 display. Pointer-based Arrange with destination feedback, cancellation and Undo; accessible position picker. Preview controls update the selected mapping responses during interaction.
- Independent serial effect instances, nicknames/configuration/notes/planned enable state, pointer handles and Up/Down controls, duplication with explicit mapping-copy choice, deletion and Undo. Macro-first and device-first mapping entry share target identities and duplicate-target handling.
- Versioned definition snapshots; typed continuous/stepped/boolean/enum endpoints, inherited limits, unresolved values, reversal, special negative infinity, conditional configuration warnings and user-selected approximate previews. There are no native-preview or host-mappability certifications.
- Local PNG/JPEG/WebP upload, file/drop/paste pipeline, encoded size/dimension checks, orientation-aware decode, resized images/thumbnails, normalized screenshot pins, keyboard coordinate entry, legends and replacement review. Screenshot controls remain static references.
- By-macro/by-device/selected-set mapping views and a control relationship diagram. Variations save, recall, rename, duplicate, overwrite, compare and follow macro identities. Active/Modified UI context survives switching feature tabs.
- Source-derived Build checklist and canonical instruction fingerprints, stale-step detection, Markdown build sheet and complete 8×2 SVG export.
- Atomic IndexedDB library/assets writes, serialized commands, revision conflicts, 60 session undo snapshots, retained failed drafts, recovery export/retry/copy/reload and storage diagnostics. Unsaved form drafts survive feature navigation and warn before browser unload.
- Full ZIP export/import with image bytes and hashes, definition snapshots, pins, variations and checked/stale build records. Import stages validation before writing and restores as new identities. JSON export explicitly excludes image bytes. The feature-scoped production worker provides offline shell access after an online load and waits to activate updates.

## Exact checks and outcomes

Environment: Node **24.12.0**, pnpm **9.12.3**, Next **16.2.4**, React **19.2.4**, Playwright **1.63.0**, Chrome **153.0.8010.36**, macOS arm64 on Apple M1 Max (10 CPU cores, 64 GB RAM).

| Command / check | Outcome |
|---|---|
| Baseline `pnpm exec next typegen` | Regenerated stale `.next/types` references to previously removed routes; no source workaround. |
| `pnpm typecheck` | Pass. |
| `pnpm lint` | Pass, 0 errors; one pre-existing `react-hooks/incompatible-library` warning at `src/components/samples/sample-list.tsx:49`. No MacroMap warnings. |
| `pnpm test` | **73 tests in 11 files pass** (48 baseline tests plus 25 new MacroMap domain/storage/transfer tests). |
| `pnpm build` | Pass; `/macromap` included. Final compilation 2.9 s, build TypeScript phase 4.3 s. Initial sandboxed Google-font fetch failed; approved network build succeeded. |
| `MACROMAP_TEST_URL=http://127.0.0.1:3013 pnpm test:macromap:e2e` | **14 tests pass, 21.8 s; none skipped.** |
| Agent-browser production inspection | Actual local page, accessible controls and initial empty library verified; final browser error list empty. |
| Separate critical review | Completed by another agent; reproduced findings fixed and rechecked. Final pointer-ownership regression confirmed closed. |

The production browser suite exercises:

1. Create Growl, move it and reload the actual saved design.
2. Add Auto Filter and Saturator through both mapping entry paths and inspect the shared build projection.
3. Attach two distinct synthetic screenshot references, place pins, reorder effects, save Default/Drop variations, change Preview to 73.1%, move Growl to slot 6, export ZIP, import into a **fresh browser context on the same production origin**, and compare IDs, values, pinned definitions, pin coordinates, variations and restored visible images.
4. Preserve form drafts across feature navigation, apply Undo to visible fields and explicitly discard mounted notes.
5. Detect a two-tab revision conflict, preserve the winner and recover the other draft as a new rack.
6. Activate the production service worker, take the browser offline, reload and reopen a saved rack.
7. Inject a synchronous `QuotaExceededError` into IndexedDB writes; verify the saved record remains intact and Retry persists the retained draft.
8. Preserve an invalid future-schema record at revision zero; after external repair, Reload restores editing readiness.
9. Perform 50 completed macro edits, Undo all 50 and Redo the next command.
10. Check keyboard focus containment/restoration and browser Back in the mapping dialog.
11. Dispatch Chrome touch events to swap occupied macro slots in Arrange and Undo the swap.
12. Capture the opt-in sixteen-name reference overview at all required widths.
13. Reject a secondary pointer's release while a primary drag is still active, then finish the primary drag once.
14. Open and edit a stress rack with 16 macros, 20 devices, 20 screenshot assets and 150 mappings.

Unit checks additionally cover typed/inherited/reversed endpoints, Hz/kHz conversion using an explicitly synthetic fixture, linear/log math, known/unknown domains, duplicate targets/IDs, invalid references and values, image limits and replacement review, atomic missing-asset rollback, malformed/oversized/path-traversal ZIPs, unsupported schemas, shared-asset metadata conflicts, special-value round trips, remapped/stale build checkpoints, precision-sensitive fingerprints and safe SVG escaping. These tests do not certify a Live plugin.

## Visual and interaction evidence

The original nine design references were inspected for visual direction. The final UI uses neutral grays and restrained orange; the existing dashboard sidebar retains its established identity. Backup/import controls collapse during rack editing to conserve phone space. No screen uses audio playback language.

The browser suite checks **16 cells, eight cells in each row, correct row order, and no horizontal page overflow** in all four tabs at **360, 390, 430, 768 and 1440 CSS pixels**. These are Chrome viewports, not physical phones. Visual inspection covered all five overview widths plus mobile/desktop Chain, Mappings, Build and the mapping dialog. Long labels truncate in compact cells; full button names and focused editors retain the complete name.

| Width | Macros | Chain | Mappings | Build | 16-name viewport |
|---:|---|---|---|---|---|
| 360 | [image](macros-360.png) | [image](chain-360.png) | [image](mappings-360.png) | [image](build-360.png) | [image](example-360.png) |
| 390 | [image](macros-390.png) | [image](chain-390.png) | [image](mappings-390.png) | [image](build-390.png) | [image](example-390.png) |
| 430 | [image](macros-430.png) | [image](chain-430.png) | [image](mappings-430.png) | [image](build-430.png) | [image](example-430.png) |
| 768 | [image](macros-768.png) | [image](chain-768.png) | [image](mappings-768.png) | [image](build-768.png) | [image](example-768.png) |
| 1440 | [image](macros-1440.png) | [image](chain-1440.png) | [image](mappings-1440.png) | [image](build-1440.png) | [image](example-1440.png) |

Additional evidence: [mapping dialog](mapping-dialog-390.png), [stress rack](stress-390.png), [complete restoration fixture](test-rack.macromap.zip). Full-page mobile captures include the fixed navigation at the current viewport's lower edge; the separate example images are viewport captures. Synthetic screenshot fixtures are labelled in their pixels and are not vendor parameter evidence.

Keyboard and accessibility-tree inspection verified meaningful macro names, explicit Preview labels, labelled inputs and trapped/restored dialog focus. Actual VoiceOver/Safari interaction, iPhone keyboard behavior, OS photo/clipboard/sharing pickers, safe-area hardware and assistive-technology speech output were **not run**.

## Stress result

The reproducible fixture uses 16 macros, 20 EQ Eight instances, 150 assignments and 20 small synthetic PNG references. The 150 assignments remain evidence-limited according to the pinned catalog; no test invents device ranges.

[performance.json](performance.json) records the exact final run's timings and hardware. Measurements include browser automation round trips and are not frame-rate claims. Final measured elapsed times: Chain 180.5 ms, Mappings 81.3 ms, ten Preview edits 334.4 ms. Twenty thumbnail elements use lazy loading, the first image decodes successfully, all 150 mapping rows render, and ten Preview edits create **zero additional image object URLs**. This checks image churn but does not claim a React Profiler audit or sustained physical-device performance. Large photographic libraries and constrained mobile storage remain unbenchmarked.

## Separate critical review and fixes

The independent reviewer inspected data loss, catalog errors and layout/recovery behavior, with targeted executable reproductions. Findings corrected before handoff:

- Initial corrupt/future revision-zero libraries could be overwritten by a recovery path; successful Reload did not restore readiness.
- Form drafts could disappear across views; mounted uncontrolled fields could become stale after Undo/discard.
- Restored build checkpoints lost identity relationships; rounded endpoint strings could conceal changed instructions.
- Shared image IDs allowed conflicting metadata across racks.
- A parameter/configuration name collision produced a false Auto Filter Time warning.
- The offline worker initially lacked its permitted scope header.
- A secondary pointer could finish another pointer's drag.

Regression checks now cover each case. Synchronous write failure recovery and persisted-root-layout boundary navigation were also reviewed. The reviewer reported no remaining findings in the final narrow verification; this is not a claim that every possible failure or real-device interaction has been tested.

## Catalog coverage and unresolved evidence

[CATALOG_STATUS.md](../../CATALOG_STATUS.md) records **58 parameter records across five partial definitions**: Utility 4, Auto Filter 6, Saturator 4, EQ Eight 32, Roar 12. Revision: `2026-09-12.1`; Live 12 online manual, exact minor build unknown. Source URL, section, checked date and field-level coverage accompany definitions.

**Zero host-mappability certifications, zero native-preview adapters, all factory defaults unknown.** Undocumented bounds/units remain null. Native curves, mode-dependent host exposure, EQ Eight L/R and M/S banks, additional Roar routing stages and M8 vendors require further version-specific evidence. Custom user-entered definitions remain explicitly custom.

## Known limits and remaining release checks

- This is a serial-chain design tool. Audio processing, Live connectivity, native rack-file generation, parallel/nested routing and hosted module paths are outside the core implementation. Nonempty module paths are rejected safely.
- Schema version 1 is the first repository release. There is no historical supported-schema migration fixture yet; future/invalid formats are rejected without resetting data. A future schema revision must add and test its migration before changing the version.
- Saved designs persist in IndexedDB. Undo history and unsubmitted form drafts are session state; save or export before closing. Reload returns to the rack library. Browser Back closes dialogs; feature tabs are local workspace state, not separate deep links.
- Immutable unreferenced image bytes are retained for Undo/recovery; automatic asset garbage collection is not implemented. Storage estimates, export and failure recovery are available. Backups cap expanded size at 100 MB / 250 entries; images at 10 MB / 25 megapixels before resize. JSON-only imports show missing-image warnings.
- Actual iPhone/Safari, VoiceOver, rotated-camera/OS picker end-to-end tests, physical touch-versus-scroll behavior, and interrupted-browser/worker-update lifecycle tests remain release checks. Chrome touch and offline tests cover narrower behavior. No alternate dark palette is claimed; MacroMap deliberately keeps the supplied neutral light-gray identity.
- Screenshot pins use the image's full normalized content coordinates. There is no custom image crop/zoom editor. Existing catalog snapshots are pinned; automatic catalog upgrade UI is deferred until evidence supports a new revision.
- The other dashboard pages continue to use their existing backend configuration. Navigation across the local-feature boundary performs a full page navigation to refresh the server-rendered sidebar.

## Changed areas

- Guidance and planning: `AGENTS.md`, `README.md`, `docs/EXECUTION_PLAN.md`, `docs/CATALOG_STATUS.md`, preserved `docs/macromap/`.
- Route and integration: `src/app/macromap/page.tsx`, `src/proxy.ts`, `next.config.ts`, shared navigation/sidebar/mobile components and `src/components/feature-link.tsx`.
- Feature implementation and unit regressions: `src/features/macromap/`; offline worker: `public/macromap/sw.js`.
- Reproducible browser evidence: `tests/macromap/`, `playwright.macromap.config.ts`, `docs/qa/macromap/`; scripts/dependencies in `package.json` and `pnpm-lock.yaml`.

Commits were made locally in scoped milestones. Nothing was pushed or deployed; no account, API key, paid service or Live connection was created.
