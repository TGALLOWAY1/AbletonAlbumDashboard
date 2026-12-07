import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { ListenWorkspace, type ListenVersion } from "@/components/listen/listen-workspace";
import { getObservations, getLastListenedAt, getQuickTags } from "@/lib/data/listening";
import { getOpenActionsForTrack, getTrack } from "@/lib/data/tracks";
import { getVersionsForTrack } from "@/lib/data/versions";
import { pendingObservations } from "@/lib/observations";
import { trackPaneHref } from "@/lib/track-pane";
import { isMobileUserAgent } from "@/lib/user-agent";

export const dynamic = "force-dynamic";

/**
 * Listen & Identify — a track's review workspace.
 *
 * Its own page on purpose: the dashboard carries only a summary and a link
 * here, because listening wants the whole screen and nothing else on it. One
 * responsive route for both track surfaces, like the arrangement and palette
 * pages; only the way back is decided per user agent.
 *
 * `?version=<id>` picks a bounce other than the newest, and `?t=<seconds>`
 * opens at a moment — the link a task's timestamp carries. A reference track
 * is never offered: it is not this song.
 */
export default async function ListenPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ version?: string | string[]; t?: string | string[] }>;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const [track, mobile] = await Promise.all([getTrack(id), isMobileUserAgent()]);
  if (!track) notFound();

  const [allVersions, observations, quickTags, lastListenedAt, openTasks] = await Promise.all([
    getVersionsForTrack(track.id),
    getObservations(track.id),
    getQuickTags(),
    getLastListenedAt(track.id),
    getOpenActionsForTrack(track.id),
  ]);

  const versions: ListenVersion[] = allVersions
    .filter((v) => v.kind !== "reference" && v.storage_path)
    .map((v) => ({
      id: v.id,
      label: v.label,
      storagePath: v.storage_path,
      durationSeconds: v.duration_seconds == null ? null : Number(v.duration_seconds),
      createdAt: v.created_at,
    }));

  const wanted = Array.isArray(query.version) ? query.version[0] : query.version;
  const active = versions.find((v) => v.id === wanted) ?? versions[0] ?? null;
  const rawT = Number(Array.isArray(query.t) ? query.t[0] : query.t);
  const startAt = Number.isFinite(rawT) && rawT >= 0 ? rawT : null;

  const linked = new Set(observations.map((o) => o.actionId).filter(Boolean));
  const taskTitles = Object.fromEntries(
    openTasks.filter((t) => linked.has(t.id)).map((t) => [t.id, t.description]),
  );
  const pending = pendingObservations(observations).length;
  const backHref = mobile ? trackPaneHref(track.id, "log") : `/tracks/${track.id}`;

  return (
    <div className="@container mx-auto flex w-full max-w-4xl flex-col gap-5">
      <div>
        <BackLink fallback={backHref} label={track.name} className="-ml-2" />
      </div>

      <header className="flex flex-col gap-1.5">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Listen &amp; Identify
        </p>
        <h1 className="text-2xl font-semibold tracking-tight wrap-anywhere">{track.name}</h1>
        <p className="text-sm text-muted-foreground">
          {versions.length === 0
            ? "Upload a bounce and this is where you listen to it and mark what stands out."
            : pending > 0
              ? `${pending} ${pending === 1 ? "observation" : "observations"} waiting on a decision. Listen, capture, then sort them out underneath.`
              : "Play the latest bounce and press a tag whenever something stands out. No need to open Ableton."}
        </p>
      </header>

      <ListenWorkspace
        // A different bounce is a different player: remount rather than
        // carry one bounce's playhead and selection over to another.
        key={active?.id ?? "none"}
        trackId={track.id}
        trackName={track.name}
        bpm={track.bpm == null ? null : Number(track.bpm)}
        sections={track.sections}
        versions={versions}
        activeVersionId={active?.id ?? null}
        observations={observations}
        quickTags={quickTags}
        lastListenedAt={lastListenedAt}
        taskTitles={taskTitles}
        startAt={startAt}
      />
    </div>
  );
}
