"use client";

import { useMemo, useOptimistic, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, ChevronDown, Headphones, MoreHorizontal, Play } from "lucide-react";
import {
  setObservationsStatus,
  setTaskPriority,
  type ListeningResult,
} from "@/app/actions/listening";
import { toggleTrackTodo } from "@/app/actions/track-todos";
import { useFocusSession } from "@/components/focus-session-provider";
import { ConvertDialog } from "@/components/listen/convert-dialog";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { minutesToTargetMs } from "@/lib/focus-timer";
import {
  buildImprovements,
  categoryOptions,
  filterImprovements,
  groupImprovements,
  IMPROVEMENT_GROUPING_LABELS,
  IMPROVEMENT_GROUPINGS,
  NO_FILTER,
  sectionOptions,
  selectionText,
  sessionGoalFor,
  sessionMinutesFor,
  summarizeSelection,
  type Improvement,
  type ImprovementFilter,
  type ImprovementGrouping,
  type PriorityFilter,
} from "@/lib/improvements";
import {
  formatTimestamp,
  OBSERVATION_CATEGORY_INFO,
  OBSERVATION_STATUS_LABELS,
  sortByTime,
  TASK_PRIORITY_LABELS,
  type Observation,
  type ObservationCategory,
  type ObservationStatus,
  type TaskPriority,
} from "@/lib/observations";
import { SESSION_KIND_INFO } from "@/lib/session-kinds";
import { formatMinutes } from "@/lib/task-details";
import { listenHref, refineHref } from "@/lib/track-links";
import type { ActionRow } from "@/lib/types";
import { cn } from "@/lib/utils";

type State = { tasks: ActionRow[]; observations: Observation[] };

type Change =
  | { kind: "complete"; taskId: string }
  | { kind: "priority"; taskId: string; priority: TaskPriority | null }
  | { kind: "status"; ids: string[]; status: ObservationStatus };

function apply(state: State, change: Change): State {
  switch (change.kind) {
    case "complete":
      return { ...state, tasks: state.tasks.filter((t) => t.id !== change.taskId) };
    case "priority":
      return {
        ...state,
        tasks: state.tasks.map((t) =>
          t.id === change.taskId ? { ...t, priority: change.priority } : t,
        ),
      };
    case "status":
      return {
        ...state,
        observations: state.observations.map((o) =>
          change.ids.includes(o.id) ? { ...o, status: change.status } : o,
        ),
      };
  }
}

const SELECT_CLASS =
  "h-9 max-w-full rounded-md border border-border bg-surface-2 px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-10";

const PRIORITY_CYCLE: (TaskPriority | null)[] = [null, "required", "optional"];

/**
 * The refinement workspace: what listening left to act on, and the way to
 * act on a handful of it at once.
 *
 * The list holds two kinds of row on purpose (`buildImprovements`): tasks
 * that were made from observations, and observations nobody has decided
 * about yet. Grouping and filtering cut that list by type, section, priority
 * or effort so related work sits together; ticking rows and pressing Start
 * opens a refinement session whose goal and brief are exactly that
 * selection.
 *
 * It is equally a place to *not* do things. Every observation row can be
 * kept, deferred or dismissed here, and those leave the list — the point is
 * a short list of what will actually be done, not a growing one of
 * everything ever noticed. Nothing is lost by it: decided observations sit
 * under "Set aside" and can be reopened.
 */
export function RefineWorkspace({
  trackId,
  trackName,
  tasks,
  observations,
}: {
  trackId: string;
  trackName: string;
  /** The track's open tasks, in list order. */
  tasks: ActionRow[];
  observations: Observation[];
}) {
  const router = useRouter();
  const ctx = useFocusSession();
  const { toast } = useToast();
  const [, startTransition] = useTransition();
  const [state, change] = useOptimistic({ tasks, observations }, apply);

  const [grouping, setGrouping] = useState<ImprovementGrouping>("type");
  const [filter, setFilter] = useState<ImprovementFilter>(NO_FILTER);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [converting, setConverting] = useState<Observation[] | null>(null);

  const all = useMemo(() => buildImprovements(state), [state]);
  const visible = useMemo(() => filterImprovements(all, filter), [all, filter]);
  const groups = useMemo(() => groupImprovements(visible, grouping), [visible, grouping]);
  const categories = categoryOptions(all);
  const sectionChoices = sectionOptions(all);
  const filtered = filter.category != null || filter.section != null || filter.priority != null;

  const chosen = all.filter((item) => selected.has(item.key));
  const summary = summarizeSelection(chosen);
  const byId = useMemo(() => new Map(state.observations.map((o) => [o.id, o])), [state.observations]);
  const setAside = sortByTime(
    state.observations.filter((o) => o.actionId == null && o.status !== "open"),
  );

  const toggle = (keys: string[], on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      for (const key of keys) {
        if (on) next.add(key);
        else next.delete(key);
      }
      return next;
    });

  const run = (changeToMake: Change, action: () => Promise<ListeningResult>) => {
    startTransition(async () => {
      change(changeToMake);
      const { error } = await action();
      if (error) toast(error);
    });
  };

  const setStatus = (item: Improvement | null, ids: string[], status: ObservationStatus) => {
    if (item) toggle([item.key], false);
    run({ kind: "status", ids, status }, () =>
      setObservationsStatus({ trackId, observationIds: ids, status }),
    );
  };

  const complete = (item: Improvement) => {
    if (!item.taskId) return;
    const taskId = item.taskId;
    toggle([item.key], false);
    startTransition(async () => {
      change({ kind: "complete", taskId });
      try {
        await toggleTrackTodo(taskId, true, trackId);
      } catch {
        toast("Could not tick that task off. Please try again.");
      }
    });
  };

  const cyclePriority = (item: Improvement) => {
    if (!item.taskId) return;
    const taskId = item.taskId;
    const next = PRIORITY_CYCLE[(PRIORITY_CYCLE.indexOf(item.priority) + 1) % PRIORITY_CYCLE.length];
    run({ kind: "priority", taskId, priority: next }, () =>
      setTaskPriority({ trackId, taskId, priority: next }),
    );
  };

  const startSession = () => {
    if (chosen.length === 0) return;
    if (ctx.phase !== "idle") {
      toast("A session is already running. Stop it before starting another.");
      return;
    }
    const minutes = sessionMinutesFor(summary);
    ctx.start({
      sessionTypeId: null,
      trackId,
      trackName,
      goal: sessionGoalFor(chosen),
      targetMs: minutes == null ? null : minutesToTargetMs(minutes),
      kind: "refinement",
      brief: {
        definitionOfDone:
          chosen.length === 1
            ? `"${chosen[0].title}" is dealt with.`
            : `All ${chosen.length} are dealt with — ticked off, or marked done here.`,
        startingAction: `Open the project and go straight to: ${chosen[0].title}.`,
        resources: [
          { label: "Refinement workspace", href: refineHref(trackId) },
          { label: "Listen back", href: listenHref(trackId) },
        ],
        items: chosen.map((item) => {
          const times = item.moments
            .map((m) => m.seconds)
            .filter((s): s is number => s != null)
            .map(formatTimestamp)
            .join(", ");
          return times && !item.title.includes(times) && item.kind === "observation"
            ? `${item.title} (${times})`
            : item.title;
        }),
      },
    });
    router.push(`/focus/${trackId}`);
  };

  if (all.length === 0 && setAside.length === 0) {
    return (
      <div className="flex flex-col items-start gap-3 rounded-xl border border-dashed border-border p-5">
        <Headphones className="h-6 w-6 text-muted-foreground" aria-hidden />
        <div>
          <p className="text-sm font-medium">Nothing from listening yet</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Improvements arrive here from Listen &amp; Identify: play the bounce, mark what stands
            out, and whatever you decide is worth doing shows up in this list.
          </p>
        </div>
        <Button asChild size="sm">
          <Link href={listenHref(trackId)}>Listen to {trackName}</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
          <span>Group by</span>
          <select
            aria-label="Group by"
            className={SELECT_CLASS}
            value={grouping}
            onChange={(e) => setGrouping(e.target.value as ImprovementGrouping)}
          >
            {IMPROVEMENT_GROUPINGS.map((g) => (
              <option key={g} value={g}>
                {IMPROVEMENT_GROUPING_LABELS[g]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
          <span>Type</span>
          <select
            aria-label="Type"
            className={SELECT_CLASS}
            value={filter.category ?? ""}
            onChange={(e) =>
              setFilter({ ...filter, category: (e.target.value || null) as ObservationCategory | null })
            }
          >
            <option value="">All types</option>
            {categories.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label} ({c.count})
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
          <span>Section</span>
          <select
            aria-label="Section"
            className={SELECT_CLASS}
            value={filter.section ?? "__all"}
            onChange={(e) =>
              setFilter({ ...filter, section: e.target.value === "__all" ? null : e.target.value })
            }
          >
            <option value="__all">All sections</option>
            {sectionChoices.map((s) => (
              <option key={s.value || "none"} value={s.value}>
                {s.label} ({s.count})
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
          <span>Priority</span>
          <select
            aria-label="Priority"
            className={SELECT_CLASS}
            value={filter.priority ?? ""}
            onChange={(e) =>
              setFilter({ ...filter, priority: (e.target.value || null) as PriorityFilter | null })
            }
          >
            <option value="">Any priority</option>
            <option value="required">Required</option>
            <option value="optional">Optional</option>
            <option value="unset">Not decided</option>
          </select>
        </label>
        {filtered && (
          <Button type="button" variant="ghost" size="sm" onClick={() => setFilter(NO_FILTER)}>
            Clear filters
          </Button>
        )}
      </div>

      {visible.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">
          {all.length === 0
            ? "Nothing left to work through. Everything from listening is done or set aside."
            : "Nothing matches those filters."}
        </p>
      ) : (
        groups.map((group) => {
          const keys = group.items.map((item) => item.key);
          const allOn = keys.every((key) => selected.has(key));
          return (
            <section key={group.key} aria-label={group.label} className="flex flex-col gap-1.5">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {group.label} · {group.items.length}
                  {group.minutes > 0 && (
                    <span className="font-normal normal-case"> · {formatMinutes(group.minutes)}</span>
                  )}
                </h2>
                <button
                  type="button"
                  onClick={() => toggle(keys, !allOn)}
                  className="text-xs font-medium text-primary outline-none hover:underline focus-visible:underline"
                >
                  {allOn ? "Deselect" : "Select all"}
                </button>
              </div>
              <ul className="flex flex-col divide-y divide-border rounded-lg border border-border bg-surface">
                {group.items.map((item) => (
                  <ImprovementRow
                    key={item.key}
                    item={item}
                    trackId={trackId}
                    selected={selected.has(item.key)}
                    onSelect={(on) => toggle([item.key], on)}
                    onComplete={() => complete(item)}
                    onPriority={() => cyclePriority(item)}
                    onTask={() =>
                      setConverting(
                        item.observationIds.map((id) => byId.get(id)).filter((o): o is Observation => !!o),
                      )
                    }
                    onStatus={(status) => setStatus(item, item.observationIds, status)}
                  />
                ))}
              </ul>
            </section>
          );
        })
      )}

      {setAside.length > 0 && (
        <details className="group rounded-lg border border-border bg-surface">
          <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" />
            Set aside · {setAside.length}
            <span className="font-normal text-muted-foreground">kept, deferred, dismissed, done</span>
          </summary>
          <ul className="flex flex-col divide-y divide-border border-t border-border">
            {setAside.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2 text-sm">
                <Link
                  href={listenHref(trackId, { versionId: o.versionId, t: o.timeSeconds })}
                  className="w-10 shrink-0 text-xs tabular-nums text-primary hover:underline"
                >
                  {formatTimestamp(o.timeSeconds)}
                </Link>
                <span className={cn("h-2 w-2 shrink-0 rounded-full", OBSERVATION_CATEGORY_INFO[o.category].dot)} />
                <span className="min-w-0 flex-1 wrap-anywhere">
                  {o.label}
                  {o.note ? <span className="text-muted-foreground"> — {o.note}</span> : null}
                </span>
                <span className="rounded border border-border bg-surface-2 px-1.5 py-0.5 text-[11px] text-muted-foreground">
                  {OBSERVATION_STATUS_LABELS[o.status]}
                </span>
                <button
                  type="button"
                  onClick={() => setStatus(null, [o.id], "open")}
                  className="text-xs font-medium text-primary outline-none hover:underline focus-visible:underline"
                >
                  Reopen
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}

      {/* In the page's flow, not pinned: a bar fixed over a phone's bottom
          nav would sit on top of it. `sticky` here is against the page
          scroll and only ever a convenience. */}
      <div
        className={cn(
          "sticky bottom-20 z-10 flex flex-wrap items-center gap-2 rounded-xl border p-3 shadow-sm md:bottom-4",
          chosen.length > 0 ? "border-primary/40 bg-surface" : "border-border bg-surface",
        )}
      >
        <p className="min-w-0 flex-1 text-sm">
          {chosen.length > 0 ? (
            <>
              <span className="font-medium">{selectionText(summary)}</span>
              <span className="text-muted-foreground"> — {SESSION_KIND_INFO.refinement.doneWhen}</span>
            </>
          ) : (
            <span className="text-muted-foreground">
              Tick related improvements to start a refinement session on just those.
            </span>
          )}
        </p>
        {chosen.length > 0 && (
          <Button type="button" variant="ghost" size="sm" onClick={() => setSelected(new Set())}>
            Clear
          </Button>
        )}
        <Button type="button" disabled={chosen.length === 0} onClick={startSession}>
          <Play className="h-4 w-4" />
          {sessionMinutesFor(summary) != null
            ? `Start ${sessionMinutesFor(summary)}-minute session`
            : "Start refinement session"}
        </Button>
      </div>

      {converting && converting.length > 0 && (
        <ConvertDialog trackId={trackId} observations={converting} onClose={() => setConverting(null)} />
      )}
    </div>
  );
}

function ImprovementRow({
  item,
  trackId,
  selected,
  onSelect,
  onComplete,
  onPriority,
  onTask,
  onStatus,
}: {
  item: Improvement;
  trackId: string;
  selected: boolean;
  onSelect: (on: boolean) => void;
  onComplete: () => void;
  onPriority: () => void;
  onTask: () => void;
  onStatus: (status: ObservationStatus) => void;
}) {
  const isTask = item.kind === "task";
  return (
    <li className="flex flex-col gap-2 p-2.5 @2xl:flex-row @2xl:items-center">
      <div className="flex min-w-0 flex-1 items-start gap-2.5">
        <Checkbox
          checked={selected}
          onCheckedChange={(v) => onSelect(v === true)}
          aria-label={`Select ${item.title}`}
          className="mt-0.5 pointer-coarse:h-5 pointer-coarse:w-5"
        />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium wrap-anywhere">
            {item.title}
            {item.note && <span className="font-normal text-muted-foreground"> — {item.note}</span>}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
            {!isTask && (
              <span className="rounded border border-dashed border-border px-1.5 py-0.5 text-muted-foreground">
                Not a task yet
              </span>
            )}
            {item.categories.map((category) => (
              <span
                key={category}
                className={cn(
                  "inline-flex items-center gap-1 rounded border px-1.5 py-0.5",
                  OBSERVATION_CATEGORY_INFO[category].chip,
                )}
              >
                <span className={cn("h-1.5 w-1.5 rounded-full", OBSERVATION_CATEGORY_INFO[category].dot)} />
                {OBSERVATION_CATEGORY_INFO[category].label}
              </span>
            ))}
            {item.sectionName && (
              <span className="rounded border border-border bg-surface-2 px-1.5 py-0.5">{item.sectionName}</span>
            )}
            {item.estimatedMinutes != null && (
              <span className="rounded border border-border bg-surface-2 px-1.5 py-0.5 tabular-nums">
                {formatMinutes(item.estimatedMinutes)}
              </span>
            )}
            {item.moments
              .filter((m) => m.seconds != null)
              .map((m) => (
                <Link
                  key={m.observationId}
                  href={listenHref(trackId, { versionId: m.versionId, t: m.seconds })}
                  title={m.versionLabel ? `Heard in ${m.versionLabel}` : "Go to this moment"}
                  className="rounded px-1 py-0.5 font-medium tabular-nums text-primary hover:bg-primary/10"
                >
                  {formatTimestamp(m.seconds)}
                </Link>
              ))}
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1.5 pl-6 @2xl:pl-0">
        {isTask ? (
          <>
            <button
              type="button"
              onClick={onPriority}
              title="Change priority"
              aria-label={`Priority: ${item.priority ? TASK_PRIORITY_LABELS[item.priority] : "not decided"}. Change`}
              className={cn(
                "h-8 rounded-md border px-2 text-xs font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-10 pointer-coarse:px-3",
                item.priority === "required"
                  ? "border-danger/30 bg-danger/10 text-foreground"
                  : item.priority === "optional"
                    ? "border-border bg-surface-2 text-foreground"
                    : "border-dashed border-border text-muted-foreground hover:text-foreground",
              )}
            >
              {item.priority ? TASK_PRIORITY_LABELS[item.priority] : "Priority"}
            </button>
            <Button type="button" size="sm" variant="outline" onClick={onComplete}>
              <Check className="h-4 w-4" />
              Done
            </Button>
          </>
        ) : (
          <>
            <Button type="button" size="sm" variant="outline" onClick={onTask}>
              Make task
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label={`More for ${item.title}`}
                  className="h-8 w-8 pointer-coarse:h-10 pointer-coarse:w-10"
                >
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => onStatus("done")}>Mark done</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onStatus("kept")}>Keep — nothing to do</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onStatus("deferred")}>Defer — not for now</DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onStatus("dismissed")}>Dismiss</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        )}
      </div>
    </li>
  );
}
