# MacroMap integration execution plan

## Repository decisions (2026-09-12)

Existing Next.js 16.2.4 / React 19 / TypeScript / Tailwind 4 / Zod / pnpm stack is retained. MacroMap is a dashboard page at `/macromap`, reachable through the shared desktop/mobile menu. Existing Supabase-backed features are unchanged. MacroMap uses its own IndexedDB database and makes no account or service connections. Original supplied specifications and images are preserved under `docs/macromap/`; their standalone assumptions are superseded by this integration.

Domain, revisioned catalog, storage, assets/transfers, and UI live under `src/features/macromap/`. Use Zod validation, native IndexedDB transactions, accessible position controls, typed endpoint values, and revision compare-and-swap. Scope a service worker to `/macromap/` with a cached feature shell; do not cache unrelated dashboard data.

## Ordered milestones

- M0: inspect repository, preserve guidance/reference package, establish baseline checks and catalog evidence.
- M1: blank library, rack lifecycle, stable 16-slot macro editor, preview/default values, swap/move, persistent undo/redo path.
- M2: truthful Utility/Auto Filter/Saturator definitions, independent serial devices, parameter selector, mapping commands, endpoints/reversal and build text.
- M3: validated local images and thumbnails, upload/paste/drop, normalized pins, image replacement review, device lifecycle.
- M4: grouped/filterable relationships, shared mapping editor, control diagram, configuration review and honest previews.
- M5: variations and comparison, instruction fingerprints/checklists, complete text and 8×2 SVG exports.
- M6: validated full ZIP and JSON import-as-copy, assets and definition snapshots, conflict recovery, offline shell and storage diagnostics.
- M7: partial evidenced EQ Eight/Roar coverage, automated regression and browser tests, required width screenshots, independent critical review.
- M8: expansion only where official evidence supports concrete fields; unresolved vendor/host details are documented, never fabricated.

## Validation

Existing commands: `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build`. Add focused domain/IndexedDB/import tests and reproducible Playwright checks for the actual browser journey, layout, asset restoration, offline behavior, and conflicts. Inspect the rendered UI at 360, 390, 430, 768, 1440 CSS pixels. Document real iPhone/Safari and assistive-technology checks as unrun if hardware is unavailable. Record baseline failures separately from new failures.

## Progress

- M0: repository initially clean; no existing AGENTS.md in repository or checked parent directories. CLAUDE.md conventions preserved and scoped MacroMap guidance added. Baseline and dependency decisions recorded below.
- Baseline: stale generated `.next/types` referred to removed routes; `pnpm exec next typegen` corrected generated output. Baseline then passed typecheck, lint (one pre-existing sample-list warning), and 48 tests.
- M1: implemented empty library and rack lifecycle; stable 16-slot macros, quick naming/details, defaults/preview, accessible swap/drag, session undo/redo (60 snapshots), atomic IndexedDB persistence and revision conflicts. Initial browser testing found root sidebar required missing Supabase credentials; a MacroMap-only request marker now renders local sidebar information without database components. Existing non-MacroMap sidebar behavior is preserved. Fixed React Strict Mode/history interaction in modal opening. Typecheck/lint pass; 52 unit tests and one real Chrome create/move/reload journey pass. Screenshot: `docs/qa/macromap/m1-library.png`.
- M2: working macro-first and device-first parameter mapping, three initial definitions, typed endpoints, inherited/unknown bounds, reversal, unit conversion, approximate/endpoint-only previews and Markdown build projection. Both real Chrome entry-path journeys pass.
- M3: local PNG/JPEG/WebP signature/dimension/decode validation, orientation-aware resizing and thumbnails, file/paste/drop inputs, independent screenshot instances, normalized pins and textual legend, replacement review, duplicate/delete/reorder. Image and atomic asset-restore unit checks pass. Full browser restoration/width suite passed.
- M4: shared by-macro/by-device/selected-set mapping projections and control diagram; declarative configuration review. No native adapters claimed. Fixed an inferred configuration/parameter ID collision using explicit configuration-to-switch metadata.
- M5: variation save/recall/rename/duplicate/delete/overwrite/compare, Modified/missing-macro indicators; completion records with canonical content fingerprints; data-derived Markdown and SVG 8×2 exports. A separate critical reviewer found checkpoint import loss and precision loss in fingerprints; fixes and regression tests added.
- M6: bounded ZIP parsing/decompression, image hashes and decode checks, staged import-as-copy with full ID remap, asset/definition preservation, explicit JSON missing-image warnings; conflict recovery copy and local storage diagnostics. Offline worker is scoped to the feature and never edits IndexedDB; updates wait for old tabs to close. Reviewer caught a scope-header issue; corrected before production verification. Initial-load failures now cannot write an empty replacement, including future/corrupt revision-zero records.
- M7 implementation: five partial Ableton definitions / 58 controls documented in `docs/CATALOG_STATUS.md`. Reviewer found editor draft loss and stale Undo form state; session draft preservation, unload warning, explicit discard and controlled forms added. 73 unit tests pass, typecheck passes, lint only has the pre-existing sample-list warning. First production build failed fetching existing Google fonts in the network sandbox; approved network retry succeeded. No deployment or account connection performed.

- Final review: fixed initial-load recovery readiness, synchronous IndexedDB write errors, multi-pointer gesture ownership, fingerprint precision, checkpoint ID remapping, shared-asset metadata consistency, transient form drafts, and service-worker scope. Review was performed by a separate agent with targeted runtime reproductions; fixes have regression coverage.
- Visual pass: inspected all nine supplied references, five viewport overviews, mobile/desktop Chain, Mappings and Build, and the mapping dialog. Backup controls now collapse during rack editing and the phone header is compact. Every overview retains 8×2 geometry. Pointer-based Arrange and chain handles have explicit non-drag alternatives.
- Validation evidence and remaining physical-device/catalog work: `docs/qa/macromap/QA_REPORT.md`. No cloud deployment, account connection, key creation, or paid service was used.

- Final results: typecheck pass; lint 0 errors / 1 pre-existing sample-list warning; 73 unit tests in 11 files pass; production build pass; all 14 production browser checks pass in 21.8 s with no skips. Required width screenshots and a complete ZIP restoration fixture are saved in `docs/qa/macromap/`.
