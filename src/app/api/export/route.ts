import { getAccess } from "@/lib/auth/access";
import { ExportReadError, readExport } from "@/lib/data/export";
import { exportFilename } from "@/lib/export/manifest";
import { logSupabaseError } from "@/lib/supabase/log-error";

export const dynamic = "force-dynamic";

/**
 * `GET /api/export` — everything the app stores, as one JSON download.
 *
 * Behind the sign-in gate like every other path: the proxy's matcher covers
 * it, and it is checked again here because this is the one response that
 * carries the whole database. `locked` gets a 401 before any table is read.
 * (With the gate not configured the app is open and so is this — the same
 * as every page; Settings says so.)
 *
 * Never cached, never partial: a table that cannot be read fails the whole
 * download with a message naming it (`readExport`).
 */
export async function GET() {
  if ((await getAccess()) === "locked") {
    return new Response("Sign in to export your data.", {
      status: 401,
      headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" },
    });
  }

  const now = new Date();
  try {
    const document = await readExport(now);
    const rows = Object.values(document.counts).reduce((sum, n) => sum + n, 0);
    return new Response(JSON.stringify(document, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${exportFilename(now)}"`,
        "Cache-Control": "no-store",
        // For the button's confirmation, so it need not parse the file.
        "X-Export-Rows": String(rows),
        "X-Export-Files": String(document.files.length),
      },
    });
  } catch (e) {
    logSupabaseError("export", e instanceof ExportReadError ? e.cause : e);
    const what = e instanceof ExportReadError ? ` (${e.table})` : "";
    return new Response(
      `The export could not be completed${what}, so nothing was downloaded. ` +
        "A partial file would look like a full backup. Try again in a moment.",
      { status: 500, headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" } },
    );
  }
}
