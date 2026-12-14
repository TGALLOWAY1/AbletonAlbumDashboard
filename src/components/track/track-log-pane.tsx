"use client";

import { useMemo, useOptimistic, useState, useTransition } from "react";
import { format } from "date-fns";
import { MarkdownBody } from "@/components/markdown-body";
import {
  ArrowRight,
  AudioLines,
  Check,
  RotateCcw,
  Sparkles,
  Star,
  TrendingUp,
  Trash2,
  Upload,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FilePicker } from "@/components/ui/file-picker";
import { VersionItem } from "@/components/audio/version-item";
import { uploadBounce } from "@/components/audio/upload-bounce";
import {
  SunoExperimentDialog,
  type SunoTrackMeta,
} from "@/components/suno/suno-experiment-dialog";
import {
  AUDIO_ACCEPT,
  AUDIO_FORMAT_HINT,
  BOUNCE_LABEL_MAX_LENGTH,
  bounceLabelFromFileName,
} from "@/lib/audio-upload";
import { sessionForExport } from "@/lib/exports";
import {
  deleteTrackTodo,
  toggleTrackTodo,
} from "@/app/actions/track-todos";
import { useToast } from "@/components/toast";
import { SessionActions } from "@/components/sessions/session-actions";
import { SessionGoal } from "@/components/sessions/session-goal";
import { PRODUCTION_ACTIVITIES } from "@/lib/production-activities";
import type { TrackSessionWithActivities } from "@/lib/data/sessions";
import type { ActionRow, SessionTypeRow, VersionRow } from "@/lib/types";
import { formatDuration } from "@/lib/utils";
import { cn } from "@/lib/utils";
import { StarterHistorySummary } from "@/components/session-starters/history-summary";

const ACTIVITY_LABELS = new Map(
  PRODUCTION_ACTIVITIES.map((a) => [a.key as string, a.label]),
);

const FILTERS = ["all", "bounces", "sessions"] as const;
type Filter = (typeof FILTERS)[number];

const FILTER_LABELS: Record<Filter, string> = {
  all: "All",
  bounces: "Bounces",
  sessions: "Sessions",
};

type Entry =
  | { kind: "version"; at: number; version: VersionRow }
  | { kind: "session"; at: number; session: TrackSessionWithActivities }
  | { kind: "task"; at: number; task: ActionRow };

function sessionSeconds(s: TrackSessionWithActivities): number {
  if (s.duration_seconds != null) return s.duration_seconds;
  if (s.started_at && s.ended_at) {
    const ms = new Date(s.ended_at).getTime() - new Date(s.started_at).getTime();
    return Math.max(0, Math.round(ms / 1000));
  }
  return 0;
}

/**
 * Everything that has happened to this track, on one timeline.
 *
 * Bounces, logged sessions and finished tasks used to be three separate
 * sections asking the same question ("what happened here?"), so they are one
 * pane now, ordered by when they happened. Uploading a bounce lives at the
 * bottom of the same pane because a new bounce is just the newest entry.
 */
export function TrackLogPane({
  trackId,
  versions,
  sessions,
  completedTasks,
  sessionTypes = [],
  suno,
  variant = "desktop",
}: {
  trackId: string;
  versions: VersionRow[];
  sessions: TrackSessionWithActivities[];
  completedTasks: ActionRow[];
  /** For the edit dialog on a session entry; both track pages already fetch these. */
  sessionTypes?: SessionTypeRow[];
  suno?: { meta: SunoTrackMeta; open: boolean };
  variant?: "desktop" | "mobile";
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [label, setLabel] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [sunoSourceId, setSunoSourceId] = useState<string | null>(null);
  const { toast } = useToast();

  // A finished task is still editable from here: this timeline is the only
  // place completed tasks appear, so ticking one by mistake has to be
  // undoable without a trip to the database. Both actions drop the row from
  // the log — restore sends it back to the open list, delete removes it.
  const [tasks, applyTaskAction] = useOptimistic<ActionRow[], string>(
    completedTasks,
    (state, removedId) => state.filter((t) => t.id !== removedId),
  );
  const [, startTaskTransition] = useTransition();

  const restoreTask = (task: ActionRow) => {
    startTaskTransition(async () => {
      applyTaskAction(task.id);
      try {
        await toggleTrackTodo(task.id, false, trackId);
      } catch (e) {
        toast((e as Error).message);
      }
    });
  };

  const removeTask = (task: ActionRow) => {
    if (!confirm("Permanently delete this task from the log?")) return;
    startTaskTransition(async () => {
      applyTaskAction(task.id);
      try {
        await deleteTrackTodo(task.id, trackId);
      } catch (e) {
        toast((e as Error).message);
      }
    });
  };

  const labelById = useMemo(
    () => new Map(versions.map((v) => [v.id, v.label])),
    [versions],
  );

  // Which session each bounce came out of — the one running when it was
  // uploaded, or just ended. Derived from the two timestamps every render
  // (`sessionForExport`), so there is no link to maintain and none to go
  // stale when a session is edited or deleted. A reference track is not this
  // song's output.
  const outputsBySession = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const version of versions) {
      if (version.kind === "reference") continue;
      const session = sessionForExport(version.created_at, sessions);
      if (!session) continue;
      map.set(session.id, [...(map.get(session.id) ?? []), version.label]);
    }
    return map;
  }, [versions, sessions]);

  const entries = useMemo<Entry[]>(() => {
    const all: Entry[] = [
      ...versions.map((v) => ({
        kind: "version" as const,
        at: new Date(v.created_at).getTime(),
        version: v,
      })),
      ...sessions.map((s) => ({
        kind: "session" as const,
        at: s.started_at ? new Date(s.started_at).getTime() : 0,
        session: s,
      })),
      ...tasks.map((t) => ({
        kind: "task" as const,
        at: t.completed_at ? new Date(t.completed_at).getTime() : 0,
        task: t,
      })),
    ];
    return all.sort((a, b) => b.at - a.at);
  }, [versions, sessions, tasks]);

  const visible = entries.filter((e) => {
    if (filter === "bounces") return e.kind === "version";
    if (filter === "sessions") return e.kind === "session";
    return true;
  });

  const totalSeconds = sessions.reduce((acc, s) => acc + sessionSeconds(s), 0);

  const upload = async () => {
    if (!file) return;
    setUploading(true);
    try {
      await uploadBounce({ trackId, file, label });
      setFile(null);
      setLabel("");
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setUploading(false);
    }
  };

  const requestVariations = (versionId: string) => {
    if (!suno) return;
    if (suno.open) {
      toast("Close the current Suno experiment first.");
      return;
    }
    setSunoSourceId(versionId);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-col gap-3 px-4 pt-4 md:px-5 md:pt-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Track log
          </h2>
          <div className="flex gap-0.5 rounded-lg bg-surface-2 p-0.5">
            {FILTERS.map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                aria-pressed={filter === f}
                className={cn(
                  "rounded-md px-2.5 text-[11px] font-medium transition-colors",
                  variant === "mobile" ? "h-8" : "h-[22px]",
                  filter === f
                    ? "bg-surface font-semibold text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {FILTER_LABELS[f]}
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span className="tabular-nums">
            {versions.length} {versions.length === 1 ? "bounce" : "bounces"}
          </span>
          <span aria-hidden>·</span>
          <span className="tabular-nums">
            {sessions.length} {sessions.length === 1 ? "session" : "sessions"}
          </span>
          {totalSeconds > 0 && (
            <>
              <span aria-hidden>·</span>
              <span className="font-medium tabular-nums text-foreground">
                {formatDuration(totalSeconds)} logged
              </span>
            </>
          )}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 md:px-5">
        {visible.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nothing logged yet. Upload a bounce or run a focus session and it
            will show up here.
          </p>
        ) : (
          <ol className="relative flex flex-col gap-3 border-l border-border pl-5">
            {visible.map((entry) => (
              <li key={entryKey(entry)} className="relative">
                <span
                  aria-hidden
                  className={cn(
                    "absolute -left-[26px] top-2 h-[11px] w-[11px] rounded-full border-2 border-background",
                    entry.kind === "version" ? "bg-primary" : "bg-border",
                  )}
                />
                {entry.kind === "version" ? (
                  <VersionItem
                    version={entry.version}
                    trackId={trackId}
                    parentLabel={
                      (entry.version.parent_version_id &&
                        labelById.get(entry.version.parent_version_id)) ||
                      undefined
                    }
                    sunoAction={
                      suno && entry.version.source !== "suno" ? (
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => requestVariations(entry.version.id)}
                          aria-label="Get Suno variations"
                          title="Get Suno variations"
                        >
                          <Sparkles className="h-4 w-4" />
                        </Button>
                      ) : undefined
                    }
                  />
                ) : entry.kind === "session" ? (
                  <SessionEntry
                    session={entry.session}
                    sessionTypes={sessionTypes}
                    outputs={outputsBySession.get(entry.session.id) ?? NO_OUTPUTS}
                    variant={variant}
                  />
                ) : (
                  <div className="flex items-center gap-2 text-xs">
                    <Check className="h-3.5 w-3.5 shrink-0 text-primary" />
                    <span className="min-w-0 flex-1 truncate text-muted-foreground line-through">
                      {entry.task.description}
                    </span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">
                      {entry.task.completed_at
                        ? format(new Date(entry.task.completed_at), "MMM d")
                        : ""}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className={cn(
                        "shrink-0",
                        variant === "mobile" ? "h-11 w-11" : "h-7 w-7",
                      )}
                      onClick={() => restoreTask(entry.task)}
                      aria-label={`Reopen "${entry.task.description}"`}
                      title="Reopen this task"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className={cn(
                        "shrink-0",
                        variant === "mobile" ? "h-11 w-11" : "h-7 w-7",
                      )}
                      onClick={() => removeTask(entry.task)}
                      aria-label={`Delete "${entry.task.description}"`}
                      title="Delete this task"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ol>
        )}
      </div>

      {/* One button until a file is chosen: a label field and an upload
          button for a file nobody has picked yet were three controls standing
          in the log's column on every visit. The label is the file's name,
          offered for editing once there is a file to name. */}
      <div className="shrink-0 border-t border-border px-4 py-3 md:px-5">
        {file ? (
          <div className="flex flex-col gap-2">
            <p className="truncate text-xs text-muted-foreground">
              <AudioLines className="mr-1 inline h-3 w-3" aria-hidden />
              {file.name}
            </p>
            <Input
              type="text"
              placeholder="Label — defaults to the file's name"
              aria-label="Bounce label"
              maxLength={BOUNCE_LABEL_MAX_LENGTH}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              className={variant === "mobile" ? "h-11" : undefined}
            />
            <div className="flex gap-2">
              <Button
                onClick={upload}
                disabled={uploading}
                size={variant === "mobile" ? "lg" : "sm"}
                className="min-w-0 flex-1"
              >
                <Upload className="h-4 w-4" />
                {uploading ? "Uploading…" : "Upload bounce"}
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  setFile(null);
                  setLabel("");
                }}
                disabled={uploading}
                size={variant === "mobile" ? "lg" : "sm"}
              >
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <FilePicker
              accept={AUDIO_ACCEPT}
              aria-label="Bounce audio file"
              label="Add a bounce"
              icon={<Upload className="h-4 w-4 shrink-0" aria-hidden />}
              size={variant === "mobile" ? "lg" : "md"}
              className={variant === "mobile" ? "w-full" : undefined}
              onFiles={([picked]) => {
                setFile(picked);
                // The file's name is the label, shown in the field so it can
                // still be edited.
                setLabel(bounceLabelFromFileName(picked.name));
              }}
            />
            <p className="text-xs text-muted-foreground">
              {AUDIO_FORMAT_HINT} · up to 500MB
            </p>
          </div>
        )}
      </div>

      {suno && (
        <SunoExperimentDialog
          // Remount per picked source so the default lands in dialog state.
          key={sunoSourceId ?? "none"}
          meta={suno.meta}
          versions={versions}
          defaultSourceVersionId={sunoSourceId ?? undefined}
          open={sunoSourceId !== null}
          onOpenChange={(open) => {
            if (!open) setSunoSourceId(null);
          }}
        />
      )}
    </div>
  );
}

function entryKey(entry: Entry): string {
  if (entry.kind === "version") return `v-${entry.version.id}`;
  if (entry.kind === "session") return `s-${entry.session.id}`;
  return `t-${entry.task.id}`;
}

const NO_OUTPUTS: string[] = [];

function SessionEntry({
  session,
  sessionTypes,
  outputs,
  variant,
}: {
  session: TrackSessionWithActivities;
  sessionTypes: SessionTypeRow[];
  /** Labels of the bounces uploaded during or just after this session. */
  outputs: string[];
  variant: "desktop" | "mobile";
}) {
  const whatChanged = session.improved?.trim() ?? "";
  const goal = session.goal?.trim() ?? "";
  const nextAction = session.handoff_next?.trim() ?? "";

  const hasDetail =
    !!goal ||
    !!whatChanged ||
    !!nextAction ||
    session.activities.length > 0 ||
    !!session.notes_md ||
    session.progress_impact_rating != null ||
    session.enjoyment_rating != null;

  // A row used to be a date and a duration, so the log said when the song was
  // worked on and never what happened to it — that was all behind the
  // disclosure, and "what changed" was not printed anywhere on this page.
  // The closed row now carries one line of it: what changed, or failing that
  // the goal and whether it was reached. Open, the same text is printed in
  // full below, so the line steps aside rather than saying it twice.
  const headline = whatChanged ? (
    whatChanged
  ) : goal ? (
    <>
      <span className="text-muted-foreground">Goal:</span> {goal}
      {session.goal_achieved != null && (
        <span className="text-muted-foreground">
          {session.goal_achieved ? " — reached" : " — not reached"}
        </span>
      )}
    </>
  ) : null;

  const summary = (
    <div className="min-w-0 flex-1">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        <span className="font-medium tabular-nums text-muted-foreground">
          {session.started_at
            ? format(new Date(session.started_at), "MMM d, yyyy · HH:mm")
            : "Unknown date"}
        </span>
        <span className="flex items-center gap-1 font-semibold tabular-nums">
          <AudioLines className="h-3.5 w-3.5 text-muted-foreground" />
          {formatDuration(sessionSeconds(session))}
        </span>
        {outputs.length > 0 && (
          // What the sitting left behind, said as fact: a bounce arrived while
          // it ran or right after. It says nothing about how good it is.
          <span className="flex min-w-0 items-center gap-1 text-muted-foreground">
            <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <span className="sr-only">Bounced: </span>
            <span className="min-w-0 truncate">{outputs.join(", ")}</span>
          </span>
        )}
      </div>
      {headline && (
        <p className="mt-1 line-clamp-1 wrap-anywhere text-xs text-foreground group-open:hidden">
          {headline}
        </p>
      )}
    </div>
  );

  // No track picker here: this timeline is one track's, and offering to move a
  // session off it would mean shipping the whole library down to the pane. The
  // History tab on the dashboard lists every session and does offer it.
  const actions = (
    <SessionActions
      session={{
        id: session.id,
        trackId: session.track_id,
        sessionTypeId: session.session_type_id,
        startedAt: session.started_at,
        endedAt: session.ended_at,
        notesMd: session.notes_md,
        progressImpactRating: session.progress_impact_rating,
        enjoymentRating: session.enjoyment_rating,
      }}
      durationSeconds={sessionSeconds(session)}
      sessionTypes={sessionTypes}
      variant={variant}
    />
  );

  if (!hasDetail) {
    return (
      <div className="flex items-center justify-between gap-2 py-1">
        {summary}
        {actions}
      </div>
    );
  }

  return (
    <details className="group rounded-md border border-border bg-surface-2 px-3 py-2 [&_summary]:cursor-pointer [&_summary]:list-none">
      <summary className="flex items-center justify-between gap-2">
        {summary}
        {/* Inside the summary so the row keeps one line, but a click on a
            button must not also toggle the disclosure — preventing the click's
            default action is what stops the toggle, and it runs after the
            button's own handler. */}
        <span onClick={(e) => e.preventDefault()}>{actions}</span>
      </summary>

      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        {session.progress_impact_rating != null && (
          <span className="flex items-center gap-1">
            <TrendingUp className="h-3.5 w-3.5" />
            Impact {session.progress_impact_rating}/5
          </span>
        )}
        {session.enjoyment_rating != null && (
          <span className="flex items-center gap-1">
            <Star className="h-3.5 w-3.5" />
            Enjoyed {session.enjoyment_rating}/5
          </span>
        )}
      </div>

      {session.activities.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {session.activities.map((a) => (
            <Badge key={a.id} variant="default">
              {ACTIVITY_LABELS.get(a.activity_key) ?? a.activity_key}
              {a.minutes > 0 && ` · ${a.minutes}m`}
            </Badge>
          ))}
        </div>
      )}

      {whatChanged && (
        <p className="mt-2 wrap-anywhere whitespace-pre-line text-xs text-muted-foreground">
          <span className="font-medium text-foreground">What changed:</span>{" "}
          {whatChanged}
        </p>
      )}

      <SessionGoal goal={session.goal} achieved={session.goal_achieved} className="mt-2" />

      {nextAction && (
        // The next action as it was written at the end of this sitting. The
        // live one is the top of the task list; this is the record of what
        // the hand-off said, which is why it is worded in the past.
        <p className="mt-2 wrap-anywhere text-xs text-muted-foreground">
          <span className="font-medium text-foreground">Left as next:</span>{" "}
          {nextAction}
        </p>
      )}

      {session.notes_md && (
        // The shared renderer, sized down for a log row: the `prose` classes
        // this used did nothing without the typography plugin.
        <MarkdownBody className="mt-2 text-xs text-muted-foreground [&_h1]:text-sm [&_h2]:text-sm [&_h3]:text-xs [&_li]:my-0.5 [&_p]:my-0.5 [&_strong]:text-foreground">
          {session.notes_md}
        </MarkdownBody>
      )}

      <StarterHistorySummary snapshot={session.starter_snapshot} output={session.starter_output} />

      {session.activities.some((a) => a.note) && (
        <ul className="mt-2 flex flex-col gap-1 text-xs text-muted-foreground">
          {session.activities
            .filter((a) => a.note)
            .map((a) => (
              <li key={`${a.id}-note`}>
                <span className="font-medium text-foreground">
                  {ACTIVITY_LABELS.get(a.activity_key) ?? a.activity_key}:
                </span>{" "}
                {a.note}
              </li>
            ))}
        </ul>
      )}
    </details>
  );
}
