"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useOptimistic,
  useRef,
  useState,
  useTransition,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Check,
  ChevronDown,
  MoreHorizontal,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Settings2,
  Undo2,
} from "lucide-react";
import {
  captureObservation,
  deleteObservation,
  recordListen,
  setObservationsStatus,
  updateObservation,
  type ListeningResult,
} from "@/app/actions/listening";
import {
  AUDIO_PLAYBACK_FAILED_MESSAGE,
  formatDuration,
  useWaveform,
} from "@/components/audio/use-waveform";
import { daysAgoText } from "@/components/dashboard/widgets/recent-sessions-when";
import { ConvertDialog } from "@/components/listen/convert-dialog";
import { QuickTagsDialog } from "@/components/listen/quick-tags-dialog";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { SECTION_STATUS_CLASSES, type TrackSection } from "@/lib/arrangement";
import { LISTEN_AFTER_SECONDS } from "@/lib/listening";
import {
  formatTimestamp,
  groupObservations,
  isPending,
  MAX_OBSERVATION_NOTE_LENGTH,
  OBSERVATION_CATEGORY_INFO,
  OBSERVATION_STATUS_LABELS,
  sectionAt,
  sectionTimeline,
  sortByTime,
  TAG_CATEGORIES,
  type Observation,
  type ObservationStatus,
  type QuickTag,
} from "@/lib/observations";
import { arrangementHref, listenHref, refineHref, trackBouncesHref } from "@/lib/track-links";
import { useIsClient } from "@/lib/use-is-client";
import { cn } from "@/lib/utils";

export type ListenVersion = {
  id: string;
  label: string;
  storagePath: string;
  durationSeconds: number | null;
  createdAt: string;
};

type Change =
  | { kind: "add"; observation: Observation }
  | { kind: "patch"; ids: string[]; patch: Partial<Observation> }
  | { kind: "remove"; id: string };

function apply(state: Observation[], change: Change): Observation[] {
  switch (change.kind) {
    case "add":
      return [...state, change.observation];
    case "patch":
      return state.map((o) => (change.ids.includes(o.id) ? { ...o, ...change.patch } : o));
    case "remove":
      return state.filter((o) => o.id !== change.id);
  }
}

const SELECT_CLASS =
  "h-8 max-w-full rounded-md border border-border bg-surface-2 px-1.5 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-10";

const GROUPINGS = [
  { value: "time", label: "By time" },
  { value: "category", label: "By type" },
  { value: "section", label: "By section" },
] as const;
type Grouping = (typeof GROUPINGS)[number]["value"];

function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || typeof el.closest !== "function") return false;
  return Boolean(el.closest("input, textarea, select, [contenteditable='true'], [role='dialog'], [role='menu']"));
}

/**
 * Listen & Identify: play the bounce, press a button when something stands
 * out, and sort it out afterwards.
 *
 * The design constraint is the first of those. While the song is playing the
 * only thing that may be asked of the listener is one press — so a capture
 * never pauses, never opens anything, and never waits on the server (the pin
 * appears optimistically and the write follows). A note is optional and can
 * be typed before the press or added to the row afterwards. Everything that
 * takes thought — grouping, deciding what is a task, what is merely worth
 * keeping, what to drop — lives in the list underneath, for after the pass.
 *
 * The player is `useWaveform`, the same one the track log's bounces use, so
 * a file plays here exactly when it plays there. This component adds what
 * that hook leaves to its caller: the playhead as state, the pins, and the
 * sections laid along the waveform.
 */
export function ListenWorkspace({
  trackId,
  trackName,
  bpm,
  sections,
  versions,
  activeVersionId,
  observations: initial,
  quickTags,
  lastListenedAt,
  taskTitles,
  startAt,
}: {
  trackId: string;
  trackName: string;
  bpm: number | null;
  sections: TrackSection[];
  /** Playable versions, newest first. */
  versions: ListenVersion[];
  activeVersionId: string | null;
  observations: Observation[];
  quickTags: QuickTag[];
  lastListenedAt: string | null;
  /** Open tasks that observations were folded into, by id. */
  taskTitles: Record<string, string>;
  /** Seconds to open at, from a task's timestamp link. */
  startAt: number | null;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [, startTransition] = useTransition();
  const [observations, change] = useOptimistic(initial, apply);

  const version = versions.find((v) => v.id === activeVersionId) ?? null;
  const { containerRef, failed, ready, playing, duration, mediaRef, getTime, seek, toggle } =
    useWaveform(version?.storagePath ?? "", version?.durationSeconds ?? null);

  // ------------------------------------------------------------ playhead ----
  const [time, setTime] = useState(0);
  const heardRef = useRef({ played: 0, last: 0, sent: false });
  const versionId = version?.id ?? null;

  useEffect(() => {
    if (!ready) return;
    const media = mediaRef.current;
    if (!media) return;
    const heard = heardRef.current;
    heard.played = 0;
    heard.last = media.currentTime;
    heard.sent = false;

    const markHeard = () => {
      if (heard.sent) return;
      heard.sent = true;
      void recordListen(trackId, versionId).then((res) => {
        // A listen that fails to save is not worth interrupting the song for.
        if (res.error) console.warn("[listen] could not record the listen:", res.error);
      });
    };
    const onTime = () => {
      const now = media.currentTime;
      const delta = now - heard.last;
      // Only continuous playback counts: a seek is a jump, not listening.
      if (!media.paused && delta > 0 && delta < 1.5) heard.played += delta;
      heard.last = now;
      setTime(now);
      if (heard.played >= LISTEN_AFTER_SECONDS) markHeard();
    };
    const onEnded = () => {
      // A bounce shorter than the threshold still counts once played through.
      if (heard.played > 0) markHeard();
    };
    media.addEventListener("timeupdate", onTime);
    media.addEventListener("seeked", onTime);
    media.addEventListener("ended", onEnded);
    return () => {
      media.removeEventListener("timeupdate", onTime);
      media.removeEventListener("seeked", onTime);
      media.removeEventListener("ended", onEnded);
    };
  }, [ready, mediaRef, trackId, versionId]);

  // Open at the moment a link named, once the file can seek.
  const openedAtRef = useRef<string | null>(null);
  useEffect(() => {
    if (!ready || startAt == null) return;
    const key = `${versionId}:${startAt}`;
    if (openedAtRef.current === key) return;
    openedAtRef.current = key;
    const media = mediaRef.current;
    if (media) media.currentTime = Math.min(startAt, Number.isFinite(media.duration) ? media.duration : startAt);
  }, [ready, startAt, versionId, mediaRef]);

  const timeline = useMemo(() => sectionTimeline(sections, duration, bpm), [sections, duration, bpm]);
  const playingSection = sectionAt(timeline, ready ? time : null);

  // ------------------------------------------------------------- capture ----
  const [note, setNote] = useState("");
  /** The playhead when the note was started — typing takes a few seconds. */
  const noteStartedAtRef = useRef<number | null>(null);
  const [last, setLast] = useState<{ id: string; text: string } | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const tempId = useRef(0);

  const capture = useCallback(
    (tag: QuickTag, withNote: string) => {
      const noteText = withNote.trim();
      const at = ready ? (noteText && noteStartedAtRef.current != null ? noteStartedAtRef.current : getTime()) : null;
      const span = sectionAt(timeline, at);
      const optimisticId = `temp-${++tempId.current}`;
      noteStartedAtRef.current = null;
      setNote("");
      startTransition(async () => {
        change({
          kind: "add",
          observation: {
            id: optimisticId,
            trackId,
            versionId,
            versionLabel: version?.label ?? "",
            timeSeconds: at,
            sectionId: span?.sectionId ?? null,
            sectionName: span?.name ?? "",
            category: tag.category,
            label: tag.label,
            note: noteText,
            status: "open",
            actionId: null,
            createdAt: new Date().toISOString(),
          },
        });
        const res = await captureObservation({
          trackId,
          versionId,
          timeSeconds: at,
          sectionId: span?.sectionId ?? null,
          category: tag.category,
          label: tag.label,
          note: noteText,
        });
        if (res.error || !res.id) {
          toast(res.error ?? "Could not save that observation.");
          return;
        }
        setLast({
          id: res.id,
          text: [
            at != null ? `${tag.label} at ${formatTimestamp(at)}` : tag.label,
            span?.name ?? null,
          ]
            .filter(Boolean)
            .join(" · "),
        });
      });
    },
    [ready, getTime, timeline, trackId, versionId, version?.label, change, toast],
  );

  const captureNote = () => {
    if (!note.trim()) return;
    capture({ category: "note", label: "Note" }, note);
  };

  // Keys: space plays, digits capture, arrows nudge. Never while typing, and
  // never while a dialog or a menu has the keyboard.
  const keysRef = useRef({ capture, quickTags, note, toggle, seek, getTime });
  useEffect(() => {
    keysRef.current = { capture, quickTags, note, toggle, seek, getTime };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target)) return;
      const k = keysRef.current;
      if (e.key === " ") {
        // On a button, space is that button's own press.
        if ((e.target as HTMLElement | null)?.closest?.("button, a, summary")) return;
        e.preventDefault();
        k.toggle();
        return;
      }
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        const now = k.getTime();
        if (now == null) return;
        e.preventDefault();
        k.seek(now + (e.key === "ArrowLeft" ? -5 : 5));
        return;
      }
      const index = Number(e.key) - 1;
      if (Number.isInteger(index) && index >= 0 && index < k.quickTags.length) {
        e.preventDefault();
        k.capture(k.quickTags[index], k.note);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // --------------------------------------------------------------- review ----
  const [scope, setScope] = useState<"version" | "all">(version ? "version" : "all");
  const [grouping, setGrouping] = useState<Grouping>("time");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [converting, setConverting] = useState<Observation[] | null>(null);
  const [customizing, setCustomizing] = useState(false);

  const inScope = useMemo(
    () => (scope === "version" && version ? observations.filter((o) => o.versionId === version.id) : observations),
    [observations, scope, version],
  );
  const pending = useMemo(() => sortByTime(inScope.filter(isPending)), [inScope]);
  const decided = useMemo(() => sortByTime(inScope.filter((o) => !isPending(o))), [inScope]);
  const otherPending = observations.filter(isPending).length - pending.length;
  const pins = version ? observations.filter((o) => o.versionId === version.id && o.timeSeconds != null) : [];

  const groups =
    grouping === "time"
      ? [{ key: "all", label: "", observations: pending }]
      : groupObservations(pending, grouping);

  const selectedList = pending.filter((o) => selected.has(o.id));
  const toggleSelected = (id: string, on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const run = (changeToMake: Change, action: () => Promise<ListeningResult>) => {
    startTransition(async () => {
      change(changeToMake);
      const { error } = await action();
      if (error) toast(error);
    });
  };

  const setStatus = (ids: string[], status: ObservationStatus) => {
    if (ids.length === 0) return;
    setSelected((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => next.delete(id));
      return next;
    });
    run({ kind: "patch", ids, patch: { status } }, () =>
      setObservationsStatus({ trackId, observationIds: ids, status }),
    );
  };

  const remove = (id: string) => {
    if (last?.id === id) setLast(null);
    run({ kind: "remove", id }, () => deleteObservation(trackId, id));
  };

  const saveNote = (o: Observation, value: string) => {
    const next = value.trim();
    if (next === o.note) return;
    run({ kind: "patch", ids: [o.id], patch: { note: next } }, () =>
      updateObservation({ trackId, observationId: o.id, note: next }),
    );
  };

  const saveSection = (o: Observation, sectionId: string | null) => {
    const section = sections.find((s) => s.id === sectionId) ?? null;
    run(
      { kind: "patch", ids: [o.id], patch: { sectionId, sectionName: section?.name ?? "" } },
      () => updateObservation({ trackId, observationId: o.id, sectionId }),
    );
  };

  const seekTo = (seconds: number | null, fromVersionId: string | null) => {
    if (seconds == null) return;
    if (fromVersionId && fromVersionId !== versionId) {
      router.push(listenHref(trackId, { versionId: fromVersionId, t: seconds }));
      return;
    }
    seek(seconds);
  };

  const markHeardNow = () => {
    startTransition(async () => {
      const { error } = await recordListen(trackId, versionId);
      if (error) toast(error);
      else toast("Marked as heard.");
    });
  };

  const total = duration ?? version?.durationSeconds ?? null;
  const pct = (seconds: number) => (total && total > 0 ? Math.min(100, Math.max(0, (seconds / total) * 100)) : 0);
  const inTasks = observations.filter((o) => o.actionId != null && taskTitles[o.actionId]).length;

  return (
    <div className="flex flex-col gap-5">
      {/* ------------------------------------------------------- player ---- */}
      <section aria-label="Player" className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-3 @md:p-4">
        {version ? (
          <>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <Button
                type="button"
                size="icon"
                onClick={toggle}
                disabled={!ready}
                aria-label={playing ? "Pause" : "Play"}
                className="h-11 w-11 shrink-0 rounded-full"
              >
                {playing ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5 translate-x-px" />}
              </Button>
              <div className="flex shrink-0 items-center gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={!ready}
                  aria-label="Back 5 seconds"
                  onClick={() => seek((getTime() ?? 0) - 5)}
                >
                  <RotateCcw className="h-4 w-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={!ready}
                  aria-label="Forward 5 seconds"
                  onClick={() => seek((getTime() ?? 0) + 5)}
                >
                  <RotateCw className="h-4 w-4" />
                </Button>
              </div>
              <p className="text-lg font-semibold tabular-nums" aria-live="off">
                {formatTimestamp(ready ? time : 0)}
                <span className="font-normal text-muted-foreground"> / {formatDuration(total)}</span>
              </p>
              {playingSection && (
                <span className="rounded-md border border-border bg-surface-2 px-2 py-0.5 text-xs font-medium">
                  {playingSection.name}
                </span>
              )}
              <div className="ml-auto flex min-w-0 items-center gap-2">
                {versions.length > 1 ? (
                  <select
                    aria-label="Bounce"
                    className={cn(SELECT_CLASS, "h-9 max-w-[14rem] text-sm")}
                    value={version.id}
                    onChange={(e) => router.push(listenHref(trackId, { versionId: e.target.value }))}
                  >
                    {versions.map((v, i) => (
                      <option key={v.id} value={v.id}>
                        {v.label}
                        {i === 0 ? " (latest)" : ""}
                      </option>
                    ))}
                  </select>
                ) : (
                  <span className="min-w-0 truncate text-sm text-muted-foreground">{version.label}</span>
                )}
              </div>
            </div>

            <div className="relative">
              <div ref={containerRef} className={cn("min-h-14", failed && "hidden")} />
              {failed && (
                <p className="rounded-md bg-surface-2 px-3 py-4 text-sm text-muted-foreground">
                  {AUDIO_PLAYBACK_FAILED_MESSAGE} Observations can still be written without a timestamp.
                </p>
              )}
              {/* Pins sit over the waveform; only the pins take the pointer. */}
              {!failed && total != null && (
                <div className="pointer-events-none absolute inset-0 z-10">
                  {pins.map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      title={`${formatTimestamp(o.timeSeconds)} · ${o.label}`}
                      aria-label={`${o.label} at ${formatTimestamp(o.timeSeconds)} — go there`}
                      onClick={() => seek(o.timeSeconds ?? 0)}
                      style={{ left: `${pct(o.timeSeconds ?? 0)}%` }}
                      className={cn(
                        "pointer-events-auto absolute top-0 flex h-full w-4 -translate-x-1/2 flex-col items-center outline-none",
                        !isPending(o) && "opacity-40",
                      )}
                    >
                      <span
                        className={cn(
                          "h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-surface",
                          OBSERVATION_CATEGORY_INFO[o.category].dot,
                        )}
                      />
                      <span className={cn("w-px flex-1 opacity-60", OBSERVATION_CATEGORY_INFO[o.category].dot)} />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {timeline ? (
              <div>
                <div className="relative h-7" role="group" aria-label="Sections">
                  {timeline.spans.map((span) => (
                    <button
                      key={span.sectionId}
                      type="button"
                      onClick={() => seek(span.start)}
                      title={`${span.name} — ${formatTimestamp(span.start)}`}
                      style={{ left: `${pct(span.start)}%`, width: `${pct(span.end) - pct(span.start)}%` }}
                      className={cn(
                        "absolute top-0 h-7 truncate border px-1 text-left text-[11px] font-medium outline-none first:rounded-l-md last:rounded-r-md focus-visible:ring-2 focus-visible:ring-ring",
                        SECTION_STATUS_CLASSES[span.status],
                        playingSection?.sectionId === span.sectionId && "ring-1 ring-foreground/40",
                      )}
                    >
                      {span.name}
                    </button>
                  ))}
                </div>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {timeline.basis === "tempo"
                    ? `Sections placed from their bar counts at ${bpm} BPM, four beats to the bar.`
                    : "Sections placed by sharing the bounce's length out by bar count — an estimate. Set the track's BPM for exact positions."}
                </p>
              </div>
            ) : sections.length > 0 ? (
              <p className="text-[11px] text-muted-foreground">
                Give every section a length in bars on the{" "}
                <Link href={arrangementHref(trackId)} className="font-medium text-primary hover:underline">
                  arrangement page
                </Link>{" "}
                and the sections appear along the bounce.
              </p>
            ) : null}

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <ListenedLine iso={lastListenedAt} />
              <button
                type="button"
                onClick={markHeardNow}
                className="font-medium text-primary outline-none hover:underline focus-visible:underline"
              >
                Mark as heard
              </button>
              <span className="hidden pointer-fine:inline">Space plays · 1–{quickTags.length} capture · ←/→ 5s</span>
            </div>
          </>
        ) : (
          <div className="flex flex-col items-start gap-2 py-2">
            <p className="text-sm font-medium">No bounce to listen to yet</p>
            <p className="text-sm text-muted-foreground">
              Export {trackName} as it stands and upload it to the track&apos;s log. Until then you can still
              write observations down — they just will not have a timestamp.
            </p>
            <Button asChild variant="outline" size="sm">
              <Link href={trackBouncesHref(trackId)}>Upload a bounce</Link>
            </Button>
          </div>
        )}
      </section>

      {/* ------------------------------------------------------ capture ---- */}
      <section aria-label="Quick capture" className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-3 @md:p-4">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold">Quick capture</h2>
          <p className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
            {version && ready ? "Stamped at the playhead. Playback keeps going." : "Saved without a timestamp."}
          </p>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setCustomizing(true)}
            aria-label="Customize capture buttons"
            id="quick-tags-customize"
          >
            <Settings2 className="h-4 w-4" />
            <span className="hidden @md:inline">Customize</span>
          </Button>
        </div>

        <div className="grid grid-cols-2 gap-2 @md:grid-cols-3 @2xl:grid-cols-4">
          {quickTags.map((tag, index) => (
            <button
              key={`${tag.category}:${tag.label}`}
              type="button"
              onClick={() => capture(tag, note)}
              className={cn(
                "flex h-12 items-center gap-2 rounded-lg border px-3 text-left text-sm font-medium outline-none transition-colors hover:brightness-95 focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.98]",
                OBSERVATION_CATEGORY_INFO[tag.category].chip,
              )}
            >
              <span className={cn("h-2 w-2 shrink-0 rounded-full", OBSERVATION_CATEGORY_INFO[tag.category].dot)} />
              <span className="min-w-0 flex-1 truncate">{tag.label}</span>
              <kbd aria-hidden className="hidden text-[10px] font-normal text-muted-foreground pointer-fine:inline">{index + 1}</kbd>
            </button>
          ))}
        </div>

        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            captureNote();
          }}
        >
          <Input
            aria-label="Optional note"
            placeholder="Optional note — press a tag, or Enter to save it on its own"
            value={note}
            maxLength={MAX_OBSERVATION_NOTE_LENGTH}
            onChange={(e) => {
              if (!note && e.target.value) noteStartedAtRef.current = ready ? getTime() : null;
              if (!e.target.value) noteStartedAtRef.current = null;
              setNote(e.target.value);
            }}
          />
          <Button type="submit" variant="outline" disabled={!note.trim()}>
            Save note
          </Button>
        </form>

        <div>
          <button
            type="button"
            aria-expanded={moreOpen}
            onClick={() => setMoreOpen((open) => !open)}
            className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:underline"
          >
            <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", moreOpen && "rotate-180")} />
            More tags
          </button>
          {moreOpen && (
            <div className="mt-2 grid gap-x-4 gap-y-3 @md:grid-cols-2">
              {TAG_CATEGORIES.map((category) => (
                <div key={category} className="flex flex-col gap-1.5">
                  <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    <span className={cn("h-1.5 w-1.5 rounded-full", OBSERVATION_CATEGORY_INFO[category].dot)} />
                    {OBSERVATION_CATEGORY_INFO[category].label}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {OBSERVATION_CATEGORY_INFO[category].tags.map((label) => (
                      <button
                        key={label}
                        type="button"
                        onClick={() => capture({ category, label }, note)}
                        className={cn(
                          "h-8 rounded-md border px-2 text-xs font-medium outline-none hover:brightness-95 focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-10 pointer-coarse:px-3",
                          OBSERVATION_CATEGORY_INFO[category].chip,
                        )}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <p aria-live="polite" className="flex min-h-5 items-center gap-2 text-xs text-muted-foreground">
          {last && (
            <>
              <Check className="h-3.5 w-3.5 text-primary" aria-hidden />
              <span className="min-w-0 truncate">Captured {last.text}</span>
              <button
                type="button"
                onClick={() => remove(last.id)}
                className="inline-flex shrink-0 items-center gap-1 font-medium text-foreground outline-none hover:underline focus-visible:underline"
              >
                <Undo2 className="h-3 w-3" aria-hidden />
                Undo
              </button>
            </>
          )}
        </p>
      </section>

      {/* ------------------------------------------------------- review ---- */}
      <section aria-label="Observations" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-sm font-semibold">
            Observations
            <span className="ml-1.5 font-normal text-muted-foreground">{pending.length} to decide</span>
          </h2>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {version && (
              <select
                aria-label="Which observations"
                className={SELECT_CLASS}
                value={scope}
                onChange={(e) => {
                  setScope(e.target.value as "version" | "all");
                  setSelected(new Set());
                }}
              >
                <option value="version">This bounce</option>
                <option value="all">Every bounce</option>
              </select>
            )}
            <select
              aria-label="Group observations"
              className={SELECT_CLASS}
              value={grouping}
              onChange={(e) => setGrouping(e.target.value as Grouping)}
            >
              {GROUPINGS.map((g) => (
                <option key={g.value} value={g.value}>
                  {g.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {selectedList.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-primary/30 bg-primary/5 p-2">
            <p className="px-1 text-sm font-medium">{selectedList.length} selected</p>
            <Button type="button" size="sm" onClick={() => setConverting(selectedList)}>
              {selectedList.length === 1 ? "Make a task" : "Make one task"}
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setStatus(selectedList.map((o) => o.id), "kept")}>
              Keep
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setStatus(selectedList.map((o) => o.id), "deferred")}>
              Defer
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setStatus(selectedList.map((o) => o.id), "dismissed")}>
              Dismiss
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
              Clear
            </Button>
          </div>
        )}

        {pending.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">
            {observations.length === 0
              ? "Nothing captured yet. Play the song and press a tag the moment something stands out — good or bad."
              : otherPending > 0
                ? `Nothing left to decide for this bounce. ${otherPending} from other bounces — switch to "Every bounce" to see them.`
                : "Nothing left to decide. Everything you captured has been turned into a task, kept, deferred or dismissed."}
          </p>
        ) : (
          groups.map((group) => (
            <div key={group.key} className="flex flex-col gap-1.5">
              {group.label && (
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {group.label} · {group.observations.length}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setConverting(group.observations)}
                    className="text-xs font-medium text-primary outline-none hover:underline focus-visible:underline"
                  >
                    {group.observations.length === 1 ? "Make a task" : "Make one task from these"}
                  </button>
                </div>
              )}
              <ul className="flex flex-col divide-y divide-border rounded-lg border border-border bg-surface">
                {group.observations.map((o) => (
                  <ObservationRow
                    key={o.id}
                    observation={o}
                    sections={sections}
                    currentVersionId={versionId}
                    selected={selected.has(o.id)}
                    onSelect={(on) => toggleSelected(o.id, on)}
                    onSeek={() => seekTo(o.timeSeconds, o.versionId)}
                    onNote={(value) => saveNote(o, value)}
                    onSection={(sectionId) => saveSection(o, sectionId)}
                    onTask={() => setConverting([o])}
                    onStatus={(status) => setStatus([o.id], status)}
                    onDelete={() => remove(o.id)}
                  />
                ))}
              </ul>
            </div>
          ))
        )}

        {decided.length > 0 && (
          <details className="group rounded-lg border border-border bg-surface">
            <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" />
              Decided · {decided.length}
              <span className="font-normal text-muted-foreground">tasks, kept, deferred, dismissed</span>
            </summary>
            <ul className="flex flex-col divide-y divide-border border-t border-border">
              {decided.map((o) => (
                <li key={o.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2 text-sm">
                  <button
                    type="button"
                    onClick={() => seekTo(o.timeSeconds, o.versionId)}
                    disabled={o.timeSeconds == null}
                    className="w-10 shrink-0 text-left text-xs tabular-nums text-primary outline-none hover:underline disabled:text-muted-foreground disabled:no-underline"
                  >
                    {formatTimestamp(o.timeSeconds)}
                  </button>
                  <span className={cn("h-2 w-2 shrink-0 rounded-full", OBSERVATION_CATEGORY_INFO[o.category].dot)} />
                  <span className="min-w-0 flex-1 wrap-anywhere">
                    {o.label}
                    {o.note && o.category !== "note" ? <span className="text-muted-foreground"> — {o.note}</span> : null}
                    {o.category === "note" && o.note ? <span className="text-muted-foreground"> — {o.note}</span> : null}
                  </span>
                  <span className="rounded border border-border bg-surface-2 px-1.5 py-0.5 text-[11px] text-muted-foreground">
                    {o.actionId
                      ? taskTitles[o.actionId]
                        ? "In a task"
                        : "Task finished"
                      : OBSERVATION_STATUS_LABELS[o.status]}
                  </span>
                  {!o.actionId && (
                    <button
                      type="button"
                      onClick={() => setStatus([o.id], "open")}
                      className="text-xs font-medium text-primary outline-none hover:underline focus-visible:underline"
                    >
                      Reopen
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </details>
        )}

        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-surface p-3">
          <p className="min-w-[14rem] flex-1 text-sm text-muted-foreground">
            {inTasks > 0
              ? `${inTasks} ${inTasks === 1 ? "observation is" : "observations are"} in open tasks. Group, filter and start a session on them in the refinement workspace.`
              : "Once observations are tasks, the refinement workspace is where they get worked through."}
          </p>
          <Button asChild variant="outline" size="sm">
            <Link href={refineHref(trackId)}>
              Refinement workspace
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        </div>
      </section>

      {converting && (
        <ConvertDialog
          trackId={trackId}
          observations={converting}
          onClose={() => setConverting(null)}
          onDone={() => setSelected(new Set())}
        />
      )}
      {customizing && <QuickTagsDialog tags={quickTags} onClose={() => setCustomizing(false)} />}
    </div>
  );
}

function ObservationRow({
  observation: o,
  sections,
  currentVersionId,
  selected,
  onSelect,
  onSeek,
  onNote,
  onSection,
  onTask,
  onStatus,
  onDelete,
}: {
  observation: Observation;
  sections: TrackSection[];
  currentVersionId: string | null;
  selected: boolean;
  onSelect: (on: boolean) => void;
  onSeek: () => void;
  onNote: (value: string) => void;
  onSection: (sectionId: string | null) => void;
  onTask: () => void;
  onStatus: (status: ObservationStatus) => void;
  onDelete: () => void;
}) {
  const info = OBSERVATION_CATEGORY_INFO[o.category];
  const saving = o.id.startsWith("temp-");
  const elsewhere = o.versionId != null && o.versionId !== currentVersionId;
  // A section that has since been deleted keeps its name on the row.
  const orphaned = o.sectionId == null && o.sectionName !== "";

  return (
    <li className={cn("flex flex-col gap-2 p-2.5 @2xl:flex-row @2xl:items-center", saving && "opacity-70")}>
      <div className="flex min-w-0 items-center gap-2 @2xl:w-64 @2xl:shrink-0">
        <Checkbox
          checked={selected}
          disabled={saving}
          onCheckedChange={(v) => onSelect(v === true)}
          aria-label={`Select ${o.label} at ${formatTimestamp(o.timeSeconds)}`}
          className="pointer-coarse:h-5 pointer-coarse:w-5"
        />
        <button
          type="button"
          onClick={onSeek}
          disabled={o.timeSeconds == null}
          title={elsewhere ? `In ${o.versionLabel || "another bounce"}` : "Go to this moment"}
          className="w-10 shrink-0 text-left text-sm font-medium tabular-nums text-primary outline-none hover:underline focus-visible:underline disabled:text-muted-foreground disabled:no-underline"
        >
          {formatTimestamp(o.timeSeconds)}
        </button>
        <span className={cn("h-2 w-2 shrink-0 rounded-full", info.dot)} aria-hidden />
        <span className="min-w-0 truncate text-sm font-medium">{o.label}</span>
      </div>

      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
        {sections.length > 0 ? (
          <select
            aria-label={`Section for ${o.label} at ${formatTimestamp(o.timeSeconds)}`}
            className={SELECT_CLASS}
            value={o.sectionId ?? ""}
            disabled={saving}
            onChange={(e) => onSection(e.target.value || null)}
          >
            <option value="">{orphaned ? o.sectionName : "No section"}</option>
            {sections.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        ) : o.sectionName ? (
          <span className="rounded border border-border bg-surface-2 px-1.5 py-0.5 text-xs">{o.sectionName}</span>
        ) : null}
        {elsewhere && (
          <span className="max-w-[10rem] truncate rounded border border-border bg-surface-2 px-1.5 py-0.5 text-[11px] text-muted-foreground">
            {o.versionLabel || "Earlier bounce"}
          </span>
        )}
        <Input
          key={`${o.id}:${o.note}`}
          aria-label={`Note for ${o.label} at ${formatTimestamp(o.timeSeconds)}`}
          defaultValue={o.note}
          placeholder="Add a note"
          maxLength={MAX_OBSERVATION_NOTE_LENGTH}
          disabled={saving}
          onBlur={(e) => onNote(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
          className="h-8 min-w-[8rem] flex-1 text-xs pointer-coarse:h-10"
        />
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <Button type="button" size="sm" variant="outline" disabled={saving} onClick={onTask}>
          Make task
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              disabled={saving}
              aria-label={`More for ${o.label} at ${formatTimestamp(o.timeSeconds)}`}
              className="h-8 w-8 pointer-coarse:h-10 pointer-coarse:w-10"
            >
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => onStatus("kept")}>Keep — nothing to do</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onStatus("deferred")}>Defer — not for now</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onStatus("done")}>Already dealt with</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onStatus("dismissed")}>Dismiss</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onDelete} className="text-danger">
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </li>
  );
}

/** "Last listened today" — the reader's calendar, so only once in the browser. */
function ListenedLine({ iso }: { iso: string | null }) {
  const isClient = useIsClient();
  if (!iso) return <span>Not listened to yet</span>;
  if (!isClient) return <span>Listened</span>;
  return <span>Last listened {daysAgoText(new Date(iso), new Date())}</span>;
}
