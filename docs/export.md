# Export

> Moved here from CLAUDE.md, which now holds the rules and points to this file for the reasoning.
> Read it before changing this area; when the code changes, change this with it.

Settings → Your data downloads everything as one JSON file
(`GET /api/export`).

- **The manifest is data, and a test keeps it whole.**
  `src/lib/export/manifest.ts` lists every table with its primary key (rows
  are read a page at a time, and paging is only stable over a total order)
  and whether it has an `owner_id` to filter on. `export.test.ts` reads
  `database.types.ts` and fails when a table exists that the list does not
  name — **a new table goes in `EXPORT_TABLES` in the same PR**, and a new
  column that points at a stored file goes in `FILE_COLUMNS`.
- **A failed read fails the export.** A backup that looks complete and is
  not is worse than none, so a table that errors aborts the download
  (`ExportReadError`, a 500 naming the table). The one exception is a table
  the database does not have yet, which cannot hold data and is listed under
  `missing_tables`.
- **Rows, not media.** Audio, images and PDFs stay in Storage; `files` lists
  where each one is (bucket and path, or the stored address), derived from
  the rows in the same document.
- **It is behind the gate twice**: the proxy's matcher covers `/api/export`,
  and the route answers a `locked` request with 401 before reading a table,
  because it is the one response that carries the whole database. It is not
  a public path and must never become one.
- The button fetches and then saves (`ExportDataButton`), rather than being
  an `<a download>`: a link would save a failed export as a file named like
  a backup with an error inside.
