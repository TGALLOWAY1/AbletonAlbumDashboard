"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/toast";

/**
 * Download everything as one JSON file (`GET /api/export`).
 *
 * Fetched and then saved, rather than a plain `<a download>`: a link saves
 * whatever comes back, so a failed export would land in Downloads as a file
 * named like a backup with an error message inside it. Here a failure is a
 * toast and nothing is saved.
 */
export function ExportDataButton() {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);

  const download = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/export", { cache: "no-store" });
      if (!res.ok) {
        const message = (await res.text().catch(() => "")).trim();
        toast(message || "The export could not be completed. Nothing was downloaded.");
        return;
      }
      // From a tab that outlived its session the proxy redirects to the
      // sign-in page, and `fetch` follows: a 200, with a login form in it.
      // Only the export itself is saved.
      if (res.redirected || !(res.headers.get("Content-Type") ?? "").includes("application/json")) {
        toast("You have been signed out. Sign in again, then download.");
        return;
      }
      const blob = await res.blob();
      const name =
        /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ??
        "finish-five-export.json";
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      // Revoked a beat later: Safari cancels a download whose URL is revoked
      // in the same task as the click.
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);

      const rows = Number(res.headers.get("X-Export-Rows"));
      const files = Number(res.headers.get("X-Export-Files"));
      toast(
        Number.isFinite(rows) && rows > 0
          ? `Downloaded ${name}: ${rows.toLocaleString()} rows, ${files.toLocaleString()} files listed.`
          : `Downloaded ${name}.`,
      );
    } catch {
      toast("The export could not be reached. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button type="button" size="sm" onClick={download} disabled={busy} aria-busy={busy}>
      <Download className="h-4 w-4" />
      {busy ? "Preparing…" : "Download everything"}
    </Button>
  );
}
