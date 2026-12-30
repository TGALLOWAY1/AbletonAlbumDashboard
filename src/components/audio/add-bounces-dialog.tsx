"use client";

import { useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Upload, X } from "lucide-react";
import { uploadBounce } from "@/components/audio/upload-bounce";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { actionErrorMessage, isStalePageError } from "@/lib/action-errors";
import { AUDIO_ACCEPT, AUDIO_FORMAT_HINT } from "@/lib/audio-upload";
import { matchExportToTrack } from "@/lib/exports";
import { cn } from "@/lib/utils";

type Row = {
  key: string;
  file: File;
  label: string;
  /** The song it will be filed under; "" until one is known or chosen. */
  trackId: string;
  /** True when the song was read off the filename rather than picked. */
  matched: boolean;
  state: "waiting" | "uploading" | "done" | "failed";
};

/**
 * Hand over a session's exports in one go: pick several audio files and each
 * is filed under the song its filename names (`matchExportToTrack`).
 *
 * This is the app's answer to "detect newly exported audio": a browser cannot
 * watch the export folder, so it cannot notice a file — but it can take the
 * filing out of handing one over. A file whose name matches no song, or two,
 * is **not** guessed at: it waits with "Choose a song" and is skipped until
 * one is picked, because a bounce under the wrong song is worse than a
 * question.
 *
 * Uploads run one after another through the same `uploadBounce` the track
 * log uses. A file that fails stays in the list with its song, so Upload can
 * simply be pressed again.
 */
export function AddBouncesDialog({
  open,
  onOpenChange,
  tracks,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Songs a bounce can be filed under. */
  tracks: { id: string; name: string }[];
}) {
  const router = useRouter();
  const { toast, toastError } = useToast();
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [working, setWorking] = useState(false);

  const add = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const next: Row[] = Array.from(files).map((file) => {
      const match = matchExportToTrack(file.name, tracks);
      return {
        key: crypto.randomUUID(),
        file,
        label: match.label,
        trackId: match.trackId ?? "",
        matched: match.trackId != null,
        state: "waiting",
      };
    });
    setRows((prev) => [...prev, ...next]);
  };

  const patch = (key: string, change: Partial<Row>) =>
    setRows((prev) => prev.map((row) => (row.key === key ? { ...row, ...change } : row)));

  const ready = rows.filter((r) => r.trackId && (r.state === "waiting" || r.state === "failed"));
  const unfiled = rows.filter((r) => !r.trackId && r.state !== "done").length;
  const done = rows.filter((r) => r.state === "done").length;

  const upload = async () => {
    setWorking(true);
    let failures = 0;
    for (const row of ready) {
      patch(row.key, { state: "uploading" });
      try {
        await uploadBounce({ trackId: row.trackId, file: row.file, label: row.label });
        patch(row.key, { state: "done" });
      } catch (e) {
        failures += 1;
        patch(row.key, { state: "failed" });
        // One out-of-date page fails every file the same way; say that once,
        // not once per file with a file name in front.
        if (isStalePageError(e)) toastError(e);
        else toast(`${row.file.name}: ${actionErrorMessage(e, "the upload failed.")}`);
      }
    }
    setWorking(false);
    router.refresh();
    // Nothing left to decide or retry: the dialog has done its job.
    if (failures === 0 && unfiled === 0) close();
  };

  const close = () => {
    setRows([]);
    onOpenChange(false);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (working) return;
        if (next) onOpenChange(true);
        else close();
      }}
    >
      <DialogContent className="max-w-lg">
        <DialogHeader className="pr-10">
          <DialogTitle>Add bounces</DialogTitle>
          <DialogDescription>
            Pick the files you just exported. Each is filed under the song its name mentions —
            check the match before uploading.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3">
          <input
            id={inputId}
            ref={input}
            type="file"
            multiple
            accept={AUDIO_ACCEPT}
            className="sr-only"
            tabIndex={-1}
            onChange={(e) => {
              add(e.target.files);
              // So the same file can be picked again after being removed.
              e.target.value = "";
            }}
          />
          <Button
            type="button"
            variant="outline"
            disabled={working}
            onClick={() => input.current?.click()}
          >
            <Upload aria-hidden className="size-4" />
            {rows.length === 0 ? "Choose audio files…" : "Add more files…"}
          </Button>

          {rows.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              {AUDIO_FORMAT_HINT} · up to 500MB each. Name your exports after the song (“Glass
              Harbor v3.wav”) and they file themselves.
            </p>
          ) : (
            <ul className="flex max-h-[45vh] flex-col divide-y divide-border overflow-y-auto rounded-lg border border-border">
              {rows.map((row) => (
                <li
                  key={row.key}
                  className={cn(
                    "flex flex-col gap-1.5 px-3 py-2",
                    row.state === "done" && "opacity-60",
                  )}
                >
                  <div className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate text-sm font-medium" title={row.file.name}>
                      {row.label}
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground" aria-live="polite">
                      {row.state === "uploading" && "Uploading…"}
                      {row.state === "failed" && "Failed — try again"}
                      {row.state === "done" && (
                        <span className="flex items-center gap-1 text-primary">
                          <Check aria-hidden className="size-3.5" />
                          Added
                        </span>
                      )}
                    </span>
                    {row.state !== "done" && row.state !== "uploading" && (
                      <button
                        type="button"
                        aria-label={`Remove ${row.file.name}`}
                        disabled={working}
                        onClick={() => setRows((prev) => prev.filter((r) => r.key !== row.key))}
                        className="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-9"
                      >
                        <X aria-hidden className="size-4" />
                      </button>
                    )}
                  </div>
                  {row.state !== "done" && (
                    <label className="flex items-center gap-2 text-xs text-muted-foreground">
                      <span className="shrink-0">Song</span>
                      <select
                        value={row.trackId}
                        disabled={working}
                        onChange={(e) => patch(row.key, { trackId: e.target.value, matched: false })}
                        className={cn(
                          "h-8 min-w-0 flex-1 rounded-md border bg-surface px-2 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-10",
                          row.trackId ? "border-border" : "border-amber-300",
                        )}
                      >
                        <option value="">Choose a song…</option>
                        {tracks.map((track) => (
                          <option key={track.id} value={track.id}>
                            {track.name}
                          </option>
                        ))}
                      </select>
                      {row.matched && <span className="shrink-0">from the filename</span>}
                    </label>
                  )}
                </li>
              ))}
            </ul>
          )}

          {unfiled > 0 && (
            <p className="text-xs text-muted-foreground">
              {unfiled} {unfiled === 1 ? "file names" : "files name"} no song clearly, so{" "}
              {unfiled === 1 ? "it is" : "they are"} not guessed at — choose one, or{" "}
              {unfiled === 1 ? "it stays" : "they stay"} here.
            </p>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" disabled={working} onClick={close}>
            {done > 0 ? "Done" : "Cancel"}
          </Button>
          <Button type="button" disabled={working || ready.length === 0} onClick={upload}>
            {working
              ? "Uploading…"
              : ready.length === 0
                ? "Upload"
                : `Upload ${ready.length} ${ready.length === 1 ? "bounce" : "bounces"}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
