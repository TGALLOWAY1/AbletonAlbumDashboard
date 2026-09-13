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

- M0: repository initially clean; no existing AGENTS.md in repository or checked parent directories. CLAUDE.md conventions preserved and scoped MacroMap guidance added. Baseline checks running. No dependencies installed yet.
- Baseline: stale generated `.next/types` referred to removed routes; `pnpm exec next typegen` corrected generated output. Baseline then passed typecheck, lint (one pre-existing sample-list warning), and 48 tests.
- M1: implemented empty library and rack lifecycle; stable 16-slot macros, quick naming/details, defaults/preview, accessible swap/drag, session undo/redo (60 snapshots), atomic IndexedDB persistence and revision conflicts. Initial browser testing found root sidebar required missing Supabase credentials; a MacroMap-only request marker now renders local sidebar information without database components. Existing non-MacroMap sidebar behavior is preserved. Fixed React Strict Mode/history interaction in modal opening. Typecheck/lint pass; 52 unit tests and one real Chrome create/move/reload journey pass. Screenshot: `docs/qa/macromap/m1-library.png`.
