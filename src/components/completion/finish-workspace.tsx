"use client";

import { useId, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Circle,
  Flag,
  ParkingSquare,
  Trash2,
  Undo2,
} from "lucide-react";
import {
  deleteIdea,
  finishTrack,
  parkIdea,
  parkTask,
  restoreIdea,
  setCompletionMode,
} from "@/app/actions/finish";
import { setTaskPriority } from "@/app/actions/listening";
import { toggleTrackTodo } from "@/app/actions/track-todos";
import { setTrackPinned, setTrackStatus } from "@/app/actions/tracks";
import { LocalDate } from "@/components/local-date";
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
import { Input } from "@/components/ui/input";
import {
  COMPLETION_SHIFTS,
  MAX_PARKED_BODY_LENGTH,
  requiredText,
  scopeChangeText,
  type FinishLine,
  type FinishStepKey,
  type ParkedIdea,
  type PinCandidate,
  type Scope,
  type ScopeChange,
  type ScopeTask,
} from "@/lib/completion";
import { formatHoursRemaining } from "@/lib/estimates";
import { MILESTONE_SHORT_LABELS } from "@/lib/milestones";
import type { TaskPriority } from "@/lib/observations";
import { formatMinutes } from "@/lib/task-details";
import { listenHref, refineHref } from "@/lib/track-links";
import { cn } from "@/lib/utils";

/**
 * The finish line: the page where a song stops being explored and gets
 * finished. Three jobs, top to bottom —
 *
 *   1. the mode itself (exploring or completing — the user's switch),
 *   2. the four steps to finished, each read off the track's own data,
 *   3. the scope: what is required, what is optional, what nobody has
 *      decided, and the parking lot for everything this song does not need.
 *
 * Nothing here is ticked by hand except the finishing checklist the page
 * embeds, and nothing is a percentage. The only hard gate is the last one:
 * a song is marked finished after the user confirms the export exists.
 */
export type FinishVersion = { id: string; label: string; createdAt: string };

export function FinishWorkspace({
  trackId,
  trackName,
  completingSince,
  finished,
  finishedAt,
  line,
  scope,
  change,
  parked,
  deferredObservations,
  versions,
  candidates,
  pinnedCount,
  maxPinned,
}: {
  trackId: string;
  trackName: string;
  /** When completion mode was entered; null while exploring. */
  completingSince: string | null;
  finished: boolean;
  finishedAt: string | null;
  line: FinishLine;
  scope: Scope;
  change: ScopeChange | null;
  parked: ParkedIdea[];
  deferredObservations: number;
  /** Bounces that could be named as the final export, newest first. */
  versions: FinishVersion[];
  /** Songs that could take the freed slot. Only read once finished. */
  candidates: PinCandidate[];
  pinnedCount: number;
  maxPinned: number;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [finishing, setFinishing] = useState(false);
  const completing = completingSince != null;

  /** Run a write for one row; the row dims until the page has the result. */
  const run = (key: string, action: () => Promise<{ error: string | null } | void>) => {
    setBusy((prev) => new Set(prev).add(key));
    startTransition(async () => {
      try {
        const result = await action();
        if (result && result.error) toast(result.error);
      } catch (e) {
        toast((e as Error).message || "That did not save. Please try again.");
      } finally {
        setBusy((prev) => {
          const next = new Set(prev);
          next.delete(key);
          return next;
        });
      }
    });
  };

  const stepAction: Record<FinishStepKey, React.ReactNode> = {
    resolve: (
      <a href="#scope" className="text-xs font-medium text-primary hover:underline">
        See the scope
      </a>
    ),
    review: (
      <Link href={listenHref(trackId)} className="text-xs font-medium text-primary hover:underline">
        Listen &amp; Identify
      </Link>
    ),
    checks: (
      <a href="#checks" className="text-xs font-medium text-primary hover:underline">
        Open the checklist
      </a>
    ),
    export: null,
  };

  return (
    <div className="flex flex-col gap-5">
      {finished ? (
        <FinishedBanner
          trackName={trackName}
          finishedAt={finishedAt}
          candidates={candidates}
          pinnedCount={pinnedCount}
          maxPinned={maxPinned}
          busy={busy}
          onPin={(id) =>
            run(`pin:${id}`, async () => {
              const result = await setTrackPinned(id, true);
              if (!result.error) router.refresh();
              return result;
            })
          }
          onReopen={() =>
            run("reopen", async () => {
              await setTrackStatus(trackId, "active");
              router.refresh();
            })
          }
        />
      ) : (
        <section
          aria-label="Mode"
          className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4"
        >
          <div className="flex flex-wrap items-center gap-3">
            <div
              role="radiogroup"
              aria-label={`Mode for ${trackName}`}
              className="grid grid-cols-2 gap-1 rounded-lg border border-border bg-surface-2/60 p-1"
            >
              {(
                [
                  { on: false, label: "Exploring" },
                  { on: true, label: "Completing" },
                ] as const
              ).map((option) => {
                const current = option.on === completing;
                return (
                  <button
                    key={option.label}
                    type="button"
                    role="radio"
                    aria-checked={current}
                    disabled={busy.has("mode")}
                    onClick={() => {
                      if (current) return;
                      run("mode", () => setCompletionMode(trackId, option.on));
                    }}
                    className={cn(
                      "h-8 rounded-md px-3 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-10",
                      current
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
            <p className="min-w-[14rem] flex-1 text-sm text-muted-foreground">
              {completing ? (
                <>
                  In completion mode since <LocalDate iso={completingSince} />. Recommendations put
                  required work first and stop offering optional exploration. Switch back whenever
                  the song needs it.
                </>
              ) : (
                "This song is still being explored: new ideas are welcome. Switch to completing when you want to work out the least it still needs."
              )}
            </p>
          </div>
          <details>
            <summary className="cursor-pointer rounded text-xs font-medium text-primary outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:py-1.5">
              What changes in completion mode
            </summary>
            <ul className="mt-2 flex flex-col gap-1 text-sm">
              {COMPLETION_SHIFTS.map((shift) => (
                <li key={shift.from} className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="text-muted-foreground">{shift.from}</span>
                  <ArrowRight aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                  <span className="font-medium">{shift.to}</span>
                </li>
              ))}
            </ul>
          </details>
        </section>
      )}

      <section aria-labelledby="finish-steps" className="rounded-xl border border-border bg-surface">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 pt-4">
          <h2 id="finish-steps" className="text-sm font-semibold">
            The finish line
          </h2>
          {!finished && (
            <span className="text-xs text-muted-foreground">
              {line.doneBeforeExport} of 3 clear before the export
            </span>
          )}
        </div>
        <ol className="mt-2 flex flex-col divide-y divide-border">
          {line.steps.map((step, index) => (
            <li key={step.key} className="flex items-start gap-3 px-4 py-3">
              {step.done ? (
                <CheckCircle2 aria-hidden className="mt-0.5 size-5 shrink-0 text-primary" />
              ) : (
                <Circle aria-hidden className="mt-0.5 size-5 shrink-0 text-muted-foreground/50" />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <span className="text-sm font-medium">
                    {index + 1}. {step.label}
                  </span>
                  <span className="sr-only">{step.done ? "— done" : "— not yet"}</span>
                </div>
                <p className="wrap-anywhere text-sm text-muted-foreground">{step.detail}</p>
              </div>
              <div className="shrink-0 pt-0.5">
                {step.key === "export" ? (
                  !finished && (
                    <Button type="button" size="sm" id="mark-finished" onClick={() => setFinishing(true)}>
                      <Flag aria-hidden className="size-4" />
                      Mark as finished…
                    </Button>
                  )
                ) : (
                  !step.done && !finished && stepAction[step.key]
                )}
              </div>
            </li>
          ))}
        </ol>
      </section>

      {!finished && (
        <section
          id="scope"
          aria-labelledby="scope-heading"
          className="scroll-mt-20 rounded-xl border border-border bg-surface p-4"
        >
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h2 id="scope-heading" className="text-sm font-semibold">
              Remaining scope
            </h2>
            <span className="text-xs text-muted-foreground">{requiredText(scope)}</span>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Only required work stands between this song and finished. Mark each task, and park
            what this song does not need.
          </p>
          {change && (
            <p className="mt-1 wrap-anywhere text-sm text-foreground">{scopeChangeText(change)}</p>
          )}

          <ScopeGroup
            title="Required"
            empty="Nothing is marked required."
            tasks={scope.required}
            busy={busy}
            onPriority={(task, priority) =>
              run(task.id, () => setTaskPriority({ trackId, taskId: task.id, priority }))
            }
            onPark={(task) => run(task.id, () => parkTask({ trackId, taskId: task.id }))}
            onDone={(task) => run(task.id, () => toggleTrackTodo(task.id, true, trackId))}
          />
          <ScopeGroup
            title="Not decided"
            hint="Required, optional — or not for this song?"
            tasks={scope.undecided}
            busy={busy}
            onPriority={(task, priority) =>
              run(task.id, () => setTaskPriority({ trackId, taskId: task.id, priority }))
            }
            onPark={(task) => run(task.id, () => parkTask({ trackId, taskId: task.id }))}
            onDone={(task) => run(task.id, () => toggleTrackTodo(task.id, true, trackId))}
          />
          <ScopeGroup
            title="Optional"
            hint="Nice to have. These never block finishing."
            tasks={scope.optional}
            busy={busy}
            onPriority={(task, priority) =>
              run(task.id, () => setTaskPriority({ trackId, taskId: task.id, priority }))
            }
            onPark={(task) => run(task.id, () => parkTask({ trackId, taskId: task.id }))}
            onDone={(task) => run(task.id, () => toggleTrackTodo(task.id, true, trackId))}
          />
        </section>
      )}

      <ParkingLot
        trackId={trackId}
        parked={parked}
        deferredObservations={deferredObservations}
        finished={finished}
        busy={busy}
        run={run}
      />

      {finishing && (
        <FinishDialog
          trackId={trackId}
          trackName={trackName}
          outstanding={line.outstanding}
          versions={versions}
          pending={pending}
          onClose={() => {
            setFinishing(false);
            document.getElementById("mark-finished")?.focus();
          }}
          onDone={(warning) => {
            setFinishing(false);
            if (warning) toast(warning);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}

// ------------------------------------------------------------------ scope ----

function ScopeGroup({
  title,
  hint,
  empty,
  tasks,
  busy,
  onPriority,
  onPark,
  onDone,
}: {
  title: string;
  hint?: string;
  empty?: string;
  tasks: ScopeTask[];
  busy: Set<string>;
  onPriority: (task: ScopeTask, priority: TaskPriority | null) => void;
  onPark: (task: ScopeTask) => void;
  onDone: (task: ScopeTask) => void;
}) {
  if (tasks.length === 0 && !empty) return null;
  return (
    <div className="mt-4">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {title}
          {tasks.length > 0 && <span className="ml-1.5 tabular-nums">{tasks.length}</span>}
        </h3>
        {hint && tasks.length > 0 && <span className="text-xs text-muted-foreground">{hint}</span>}
      </div>
      {tasks.length === 0 ? (
        <p className="mt-1 text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="mt-1.5 flex flex-col divide-y divide-border rounded-lg border border-border">
          {tasks.map((task) => (
            <li
              key={task.id}
              className={cn(
                "flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2",
                busy.has(task.id) && "opacity-50",
              )}
            >
              <button
                type="button"
                aria-label={`Mark "${task.description}" done`}
                title="Mark done"
                disabled={busy.has(task.id)}
                onClick={() => onDone(task)}
                className="flex size-6 shrink-0 items-center justify-center rounded-md border border-border bg-surface text-transparent outline-none transition-colors hover:border-primary hover:text-primary focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:size-9"
              >
                <Check aria-hidden className="size-4" />
              </button>
              <div className="min-w-[10rem] flex-1">
                <p className="wrap-anywhere text-sm">{task.description}</p>
                {(task.stage || task.estimatedMinutes != null) && (
                  <p className="text-xs text-muted-foreground">
                    {[
                      task.stage ? MILESTONE_SHORT_LABELS[task.stage] : null,
                      task.estimatedMinutes != null ? formatMinutes(task.estimatedMinutes) : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                )}
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                <div
                  role="radiogroup"
                  aria-label={`Priority of "${task.description}"`}
                  className="flex rounded-md border border-border"
                >
                  {(["required", "optional"] as const).map((priority) => {
                    const on = task.priority === priority;
                    return (
                      <button
                        key={priority}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        disabled={busy.has(task.id)}
                        // Pressing the one already set clears it: back to
                        // "not decided", which is its own honest answer.
                        onClick={() => onPriority(task, on ? null : priority)}
                        className={cn(
                          "h-7 px-2 text-xs font-medium outline-none transition-colors first:rounded-l-[5px] last:rounded-r-[5px] focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-9 pointer-coarse:px-3",
                          on
                            ? "bg-primary/10 text-primary"
                            : "text-muted-foreground hover:bg-surface-2 hover:text-foreground",
                        )}
                      >
                        {priority === "required" ? "Required" : "Optional"}
                      </button>
                    );
                  })}
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs pointer-coarse:h-9"
                  disabled={busy.has(task.id)}
                  onClick={() => onPark(task)}
                >
                  <ParkingSquare aria-hidden className="size-3.5" />
                  Park
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ------------------------------------------------------------ parking lot ----

function ParkingLot({
  trackId,
  parked,
  deferredObservations,
  finished,
  busy,
  run,
}: {
  trackId: string;
  parked: ParkedIdea[];
  deferredObservations: number;
  finished: boolean;
  busy: Set<string>;
  run: (key: string, action: () => Promise<{ error: string | null } | void>) => void;
}) {
  const inputId = useId();
  const [draft, setDraft] = useState("");

  const park = () => {
    const body = draft.trim();
    if (!body) return;
    setDraft("");
    run("park-new", async () => {
      const result = await parkIdea({ trackId, body });
      // Give the words back rather than lose them to a failed save.
      if (result.error) setDraft(body);
      return result;
    });
  };

  return (
    <section
      aria-labelledby="parking-heading"
      className="rounded-xl border border-border bg-surface p-4"
    >
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 id="parking-heading" className="text-sm font-semibold">
          Parking lot
        </h2>
        <span className="text-xs text-muted-foreground">
          {parked.length === 0 ? "Empty" : `${parked.length} parked`}
        </span>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        Ideas this song does not need. Parking one keeps it without adding to what is left — it
        can come back, or seed the next song.
      </p>

      {!finished && (
        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            park();
          }}
        >
          <label htmlFor={inputId} className="sr-only">
            An idea to park
          </label>
          <Input
            id={inputId}
            value={draft}
            maxLength={MAX_PARKED_BODY_LENGTH}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="An idea for later…"
            className="min-w-0 flex-1"
          />
          <Button type="submit" variant="outline" disabled={!draft.trim() || busy.has("park-new")}>
            <ParkingSquare aria-hidden className="size-4" />
            Park
          </Button>
        </form>
      )}

      {parked.length > 0 && (
        <ul className="mt-3 flex flex-col divide-y divide-border rounded-lg border border-border">
          {parked.map((idea) => (
            <li
              key={idea.id}
              className={cn(
                "flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2",
                busy.has(idea.id) && "opacity-50",
              )}
            >
              <div className="min-w-[10rem] flex-1">
                <p className="wrap-anywhere text-sm">{idea.body}</p>
                <p className="text-xs text-muted-foreground">
                  Parked <LocalDate iso={idea.createdAt} />
                  {idea.estimatedMinutes != null && ` · ${formatMinutes(idea.estimatedMinutes)}`}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {!finished && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs pointer-coarse:h-9"
                    disabled={busy.has(idea.id)}
                    onClick={() => run(idea.id, () => restoreIdea({ trackId, ideaId: idea.id }))}
                  >
                    <Undo2 aria-hidden className="size-3.5" />
                    Bring back
                  </Button>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={`Delete "${idea.body}"`}
                  className="h-7 px-2 text-muted-foreground pointer-coarse:h-9"
                  disabled={busy.has(idea.id)}
                  onClick={() => run(idea.id, () => deleteIdea({ trackId, ideaId: idea.id }))}
                >
                  <Trash2 aria-hidden className="size-3.5" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {deferredObservations > 0 && (
        <p className="mt-3 text-sm text-muted-foreground">
          Also set aside: {deferredObservations} deferred{" "}
          {deferredObservations === 1 ? "observation" : "observations"} from listening, kept in the{" "}
          <Link href={refineHref(trackId)} className="font-medium text-primary hover:underline">
            refinement workspace
          </Link>
          .
        </p>
      )}
    </section>
  );
}

// ----------------------------------------------------------------- finish ----

function FinishDialog({
  trackId,
  trackName,
  outstanding,
  versions,
  pending,
  onClose,
  onDone,
}: {
  trackId: string;
  trackName: string;
  outstanding: string[];
  versions: FinishVersion[];
  pending: boolean;
  onClose: () => void;
  onDone: (warning: string | null) => void;
}) {
  const { toast } = useToast();
  const confirmId = useId();
  const versionId = useId();
  const [confirmed, setConfirmed] = useState(false);
  const [finalVersion, setFinalVersion] = useState("");
  const [saving, startSaving] = useTransition();
  const working = pending || saving;

  const submit = () => {
    if (!confirmed) return;
    startSaving(async () => {
      const result = await finishTrack({
        trackId,
        exportConfirmed: true,
        finalVersionId: finalVersion || null,
      });
      if (result.error) {
        toast(result.error);
        return;
      }
      onDone(result.warning);
    });
  };

  return (
    <Dialog open onOpenChange={(next) => !next && !working && onClose()}>
      <DialogContent className="max-w-md" onCloseAutoFocus={(e) => e.preventDefault()}>
        <DialogHeader className="pr-10">
          <DialogTitle>Mark {trackName} as finished</DialogTitle>
          <DialogDescription>
            A song is finished when its final audio exists. Confirm the export and it leaves the
            pipeline, freeing its slot for the next one.
          </DialogDescription>
        </DialogHeader>

        {outstanding.length > 0 && (
          <div className="rounded-lg border border-warning/35 bg-warning/10 p-3 text-sm">
            <p className="font-medium">Still open on the finish line</p>
            <ul className="mt-1 list-disc pl-5 text-muted-foreground">
              {outstanding.map((item) => (
                <li key={item} className="wrap-anywhere">
                  {item}
                </li>
              ))}
            </ul>
            <p className="mt-1.5 text-muted-foreground">
              You can finish anyway — it is your song, and your call.
            </p>
          </div>
        )}

        <label htmlFor={confirmId} className="flex cursor-pointer items-start gap-3 text-sm">
          <input
            id={confirmId}
            type="checkbox"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
            className="mt-0.5 size-4 shrink-0 accent-[var(--color-primary)] pointer-coarse:size-5"
          />
          <span>
            <span className="font-medium">The finished audio is exported.</span>{" "}
            <span className="text-muted-foreground">
              The final file exists on my machine, ready to release or share.
            </span>
          </span>
        </label>

        {versions.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <label htmlFor={versionId} className="text-sm font-medium">
              Which upload is the final version?{" "}
              <span className="font-normal text-muted-foreground">Optional</span>
            </label>
            <select
              id={versionId}
              value={finalVersion}
              onChange={(e) => setFinalVersion(e.target.value)}
              className="h-9 w-full rounded-md border border-border bg-surface px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11"
            >
              <option value="">Not uploaded here</option>
              {versions.map((version) => (
                <option key={version.id} value={version.id}>
                  {version.label}
                </option>
              ))}
            </select>
          </div>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={working}>
            Not yet
          </Button>
          <Button type="button" onClick={submit} disabled={!confirmed || working}>
            <Flag aria-hidden className="size-4" />
            {saving ? "Finishing…" : "Mark as finished"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function FinishedBanner({
  trackName,
  finishedAt,
  candidates,
  pinnedCount,
  maxPinned,
  busy,
  onPin,
  onReopen,
}: {
  trackName: string;
  finishedAt: string | null;
  candidates: PinCandidate[];
  pinnedCount: number;
  maxPinned: number;
  busy: Set<string>;
  onPin: (id: string) => void;
  onReopen: () => void;
}) {
  const free = Math.max(0, maxPinned - pinnedCount);
  return (
    <section
      aria-label="Finished"
      className="flex flex-col gap-4 rounded-xl border border-primary/30 bg-primary/5 p-4"
    >
      <div className="flex flex-wrap items-start gap-3">
        <CheckCircle2 aria-hidden className="mt-0.5 size-6 shrink-0 text-primary" />
        <div className="min-w-[12rem] flex-1">
          <h2 className="text-base font-semibold">{trackName} is finished</h2>
          <p className="text-sm text-muted-foreground">
            {finishedAt ? (
              <>
                Marked finished on <LocalDate iso={finishedAt} withYear />.
              </>
            ) : (
              "Marked finished."
            )}{" "}
            It has left the pipeline.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busy.has("reopen")}
          onClick={onReopen}
        >
          Reopen
        </Button>
      </div>

      <div>
        <h3 className="text-sm font-semibold">
          {free > 0
            ? `${free} ${free === 1 ? "slot is" : "slots are"} open in the Finish Five pipeline`
            : "The pipeline is full"}
        </h3>
        {free === 0 ? (
          <p className="mt-1 text-sm text-muted-foreground">
            All {maxPinned} slots are taken. <Link href="/" className="font-medium text-primary hover:underline">Open the dashboard</Link> to carry on.
          </p>
        ) : candidates.length === 0 ? (
          <p className="mt-1 text-sm text-muted-foreground">
            No unpinned songs in progress.{" "}
            <Link href="/tracks/new" className="font-medium text-primary hover:underline">
              Add a track
            </Link>{" "}
            or browse{" "}
            <Link href="/tracks" className="font-medium text-primary hover:underline">
              all tracks
            </Link>
            .
          </p>
        ) : (
          <>
            <p className="mt-1 text-sm text-muted-foreground">
              Bring the next song in. Least work left first; a song nobody has estimated comes
              last.
            </p>
            <ul className="mt-2 flex flex-col divide-y divide-border rounded-lg border border-border bg-surface">
              {candidates.map((candidate) => (
                <li
                  key={candidate.id}
                  className={cn(
                    "flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2",
                    busy.has(`pin:${candidate.id}`) && "opacity-50",
                  )}
                >
                  <div className="min-w-[10rem] flex-1">
                    <Link
                      href={`/tracks/${candidate.id}`}
                      className="wrap-anywhere text-sm font-medium hover:underline"
                    >
                      {candidate.name}
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      {formatHoursRemaining(candidate.hoursRemaining)}
                      {candidate.hoursRemaining != null && " remaining"}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy.has(`pin:${candidate.id}`)}
                    onClick={() => onPin(candidate.id)}
                  >
                    Pin to the pipeline
                  </Button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}
