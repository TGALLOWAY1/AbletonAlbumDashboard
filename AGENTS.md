# AbletonAlbumDashboard guidance

Preserve the existing dashboard architecture and conventions in `CLAUDE.md`, including mobile/desktop feature parity, shared navigation, pnpm, TypeScript checks, and toast errors. Do not overwrite unrelated instructions or changes.

## MacroMap feature

MacroMap is a new dashboard feature at `/macromap`, not a standalone application. The user's integration request takes precedence over the original standalone wording in `docs/macromap/IMPLEMENTATION_PLAN.md`. Read that plan, `DATA_CONTRACT.md`, `DESIGN_REFERENCE.md`, `catalog/DEVICE_CATALOG_GUIDE.md`, and `ACCEPTANCE_TESTS.md` under `docs/macromap/` before changing this feature. Maintain `docs/EXECUTION_PLAN.md` and `docs/CATALOG_STATUS.md`.

- Every macro overview is 8 columns × 2 rows, slots 1–8 above 9–16. Use neutral grays, restrained orange, and Macros / Chain / Mappings / Build navigation. Variations live inside Macros. Label visual response Preview.
- Start with an empty local library. Examples require explicit opt-in. No audio engine, Live connectivity, accounts, AI service, analytics, or paid services for MacroMap.
- Device definitions are immutable, revisioned, pinned, and evidence-backed. Unknown units, bounds, defaults, mappability, and native curves stay explicit. Screenshots establish visual direction only.
- Separate domain commands, UI, catalog, and IndexedDB storage. Use stable IDs, atomic related edits, serialized writes, revision conflict checks, at least 50 undo operations, and complete backups including images and definitions.
- Validate imports before writing. Never reset data on errors. Show Saved locally only after commit. Use normalized image pins; image replacement requires review.
- Make scoped commits after checks when permitted; never push/deploy or connect services without authorization. Record checks actually run, responsive screenshots at 360/390/430/768/1440, catalog coverage and unresolved evidence. Conduct a separate critical review; use a reviewer subagent when available.
